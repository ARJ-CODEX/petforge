/* PetForge application. Copyright (c) A.R.J. All rights reserved.
   Installable Android and Windows app; fully offline, on-device data.
   PetForge is a record-keeping tool and does not provide veterinary
   diagnosis or treatment advice. */
"use strict";
(function () {
  const C = window.PetForgeCore;
  const esc = C.escapeHtml;
  const STORE_KEY = "petforge-v1";
  const AUTO_BACKUP_KEY = "petforge-v1-auto-backup";
  const CORRUPT_KEY = "petforge-v1-unreadable-backup";
  const $ = (sel, root) => (root || document).querySelector(sel);

  /* ---------- state ---------- */
  let loadWarning = "";
  let preservedRaw = ""; // unreadable saved bytes, downloadable for recovery
  let preservedStored = false; // preservedRaw also safely kept under CORRUPT_KEY
  let unsavedChanges = false; // in-memory state is newer than stored bytes
  let lastKnownRaw = null; // exact stored bytes this tab last read or wrote
  let pendingExternalRaw; // newer data from another tab, held while a form is open
  let mutationEpoch = 0; // bumped on every mutation attempt (Undo guard)
  let lastSaveFailure = null; // "conflict"|"quota"|"toobig"|"preserved"|null
  let state = load();
  let route = { view: "today", petId: null, tab: "overview" };
  let searchQuery = "";
  let deferredInstall = null;
  const timers = new Set();
  function later(fn, ms) {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t); return t;
  }
  window.addEventListener("beforeunload", (e) => {
    for (const t of timers) clearTimeout(t);
    timers.clear();
    // Unsaved in-memory changes or a dirty form must not vanish
    // silently when the tab/window closes.
    const dirtyForm = typeof modalStack !== "undefined" &&
      modalStack.some((m) => m.isDirty && m.isDirty());
    if (unsavedChanges || dirtyForm) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  function parseStored(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
        !Array.isArray(parsed.pets)) throw new Error("bad shape");
    // Data written by a newer PetForge must not be stripped down by
    // this build and overwritten on the next save; treat it like
    // unreadable data so the raw bytes are preserved for recovery.
    if (Number(parsed.version) > C.VERSION) throw new Error("newer version");
    const clean = C.sanitizeState(parsed);
    const droppedPhotos = C.droppedPhotoCount(parsed, clean);
    if (droppedPhotos > 0) {
      // Sanitizing dropped old photo(s) (over today's size cap or an
      // unsupported format). Preserve the exact stored bytes first so
      // the next routine save cannot silently destroy the only copy;
      // save() stays blocked until that copy is stored separately,
      // downloaded, or explicitly discarded.
      preserveRaw(raw);
      loadWarning = droppedPhotos + " saved photo(s) could not be kept " +
        "(too large or unsupported) and were preserved unchanged on " +
        "this device. Download the preserved copy to keep them.";
    }
    return clean;
  }
  /* Keep unreadable bytes under CORRUPT_KEY without destroying an
     earlier, different preserved copy. Returns true only when this
     exact raw copy is safely stored separately, so a later save may
     replace STORE_KEY without destroying the only version. */
  function preserveRaw(raw) {
    preservedRaw = raw;
    preservedStored = false;
    try {
      const existing = localStorage.getItem(CORRUPT_KEY);
      if (existing === raw) { preservedStored = true; return true; }
      if (existing) return false; // never overwrite an older preserved copy
      localStorage.setItem(CORRUPT_KEY, raw);
      preservedStored = localStorage.getItem(CORRUPT_KEY) === raw;
    } catch (ignored) { preservedStored = false; }
    return preservedStored;
  }
  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORE_KEY);
      lastKnownRaw = raw;
      if (!raw) return C.emptyState();
      return parseStored(raw);
    } catch (e) {
      // Never silently discard unreadable data: preserve the raw copy so a
      // later save cannot destroy the only version of the records.
      if (raw) {
        preserveRaw(raw);
        loadWarning = "Saved data could not be read and was preserved " +
          "unchanged on this device. Download the preserved copy, then " +
          "re-import a known-good backup if you have one.";
      } else {
        loadWarning = "Saved data could not be accessed on this device. " +
          "Changes may not be saved; export a backup after adding records.";
      }
      return C.emptyState();
    }
  }
  function showStorageAlert(message, extraAction) {
    const el = $("#storageAlert");
    if (!el) return;
    if (!message) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = "";
    const span = document.createElement("span");
    span.textContent = message;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "ghost-btn";
    if (preservedRaw) {
      btn.textContent = "Download preserved copy";
      btn.addEventListener("click", () =>
        download("petforge-preserved-unreadable-data.json", preservedRaw,
          "application/json", "Preserved copy saved.", () => {
            // Only a confirmed completion may clear the preserved copy;
            // a started download or a cancelled share must not.
            preservedRaw = ""; preservedStored = false; loadWarning = "";
            showStorageAlert("");
          }));
      el.append(span, btn);
      if (!preservedStored) {
        // Escape hatch when the preserved copy could not be stored
        // separately: discarding it is an explicit user decision,
        // never a side effect of an ordinary save.
        const discard = document.createElement("button");
        discard.type = "button"; discard.className = "ghost-btn";
        discard.textContent = "Discard preserved copy";
        discard.addEventListener("click", () =>
          openConfirm("Discard preserved copy?",
            "The unreadable saved data could not be kept separately on " +
            "this device. Discarding it lets PetForge save new data, " +
            "but the unreadable copy will be gone. Download it first " +
            "if you may need it.",
            "Discard it", () => {
              preservedRaw = ""; preservedStored = false; loadWarning = "";
              showStorageAlert("");
              toast("Preserved copy discarded. New changes can be saved now.");
            }));
        el.appendChild(discard);
      }
    } else {
      btn.textContent = "Export backup now";
      btn.addEventListener("click", () => exportBackupFile());
      el.append(span, btn);
    }
    if (extraAction) {
      const extra = document.createElement("button");
      extra.type = "button"; extra.className = "ghost-btn";
      extra.textContent = extraAction.label;
      extra.addEventListener("click", extraAction.onClick);
      el.appendChild(extra);
    }
  }
  /* Export with an honest size check: a backup over the import limit
     could never be restored, so say so instead of claiming success. */
  function exportBackupFile() {
    const text = C.exportBackup(state);
    const tooLarge = C.byteLength(text) > C.LIMITS.importBytes;
    download("petforge-backup-" + C.todayStr() + ".json", text,
      "application/json", tooLarge
        ? "Backup file created, but it is too large to re-import. " +
          "Remove large photos or old records, then export again."
        : "Backup exported.");
  }
  /* Growth guard: refuse additions that would push the backup past
     the import limit, before the data becomes impossible to restore. */
  function exportBudgetError(extraBytes) {
    // Reuse the exact stored bytes when nothing is unsaved instead of
    // re-serializing the whole photo state for every form save, and
    // avoid encoding it just to measure it (see exceedsByteLimit).
    const base = (!unsavedChanges && lastKnownRaw)
      ? lastKnownRaw : JSON.stringify(state);
    const over = C.exceedsByteLimit(base,
      C.LIMITS.importBytes - (extraBytes || 0) - 1024); // wrapper margin
    return over
      ? "PetForge data is at the backup size limit, so this was not " +
        "added. Export a backup, then remove large photos or old records."
      : "";
  }
  /* Multi-tab safety: another tab's newer data must never be silently
     overwritten by this tab's stale copy. The storage event syncs this tab
     (deferred while a form is open so typed input is not yanked away), and
     save() re-checks the stored bytes as a backstop. */
  function applyExternal(raw, force) {
    if (raw === lastKnownRaw) { pendingExternalRaw = undefined; return true; }
    if (unsavedChanges && !force) {
      // Reloading now would silently discard this tab's unsaved
      // (storage-full) changes. Hold the newer data and let the user
      // export first or explicitly discard the unsaved changes.
      pendingExternalRaw = raw;
      showStorageAlert("PetForge data changed in another tab, but this " +
        "tab has changes that could not be saved yet. Export a backup " +
        "of this tab first, or discard the unsaved changes and reload.",
        { label: "Discard unsaved and reload", onClick: () => {
            const held = pendingExternalRaw;
            unsavedChanges = false;
            applyExternal(held, true);
          } });
      toast("Not reloaded: this tab has unsaved changes that would be lost.");
      return false;
    }
    pendingExternalRaw = undefined;
    if (!raw) {
      state = C.emptyState(); lastKnownRaw = null; route.petId = null;
    } else {
      try { state = parseStored(raw); }
      catch (e) {
        preserveRaw(raw);
        loadWarning = "Data saved by another tab could not be read and was " +
          "preserved unchanged. Download the preserved copy before editing.";
        showStorageAlert(loadWarning);
        // Adopt the unreadable bytes as the known baseline; save()
        // still refuses to overwrite them unless the preserved copy
        // is safely stored separately or explicitly discarded.
        lastKnownRaw = raw;
        return false;
      }
      lastKnownRaw = raw;
      if (!petById(route.petId))
        route.petId = state.pets[0] ? state.pets[0].id : null;
    }
    unsavedChanges = false;
    mutationEpoch++;
    scheduleNativeReminders(false);
    render();
    if (loadWarning) showStorageAlert(loadWarning);
    toast("PetForge data was updated in another tab and has been reloaded here.");
    return true;
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== STORE_KEY || e.newValue === lastKnownRaw) return;
    if (typeof modalStack !== "undefined" && modalStack.length) {
      pendingExternalRaw = e.newValue;
      toast("PetForge data changed in another tab. Finish or close this " +
        "form; the newer data will then be reloaded here.");
      return;
    }
    applyExternal(e.newValue);
  });
  function save() {
    mutationEpoch++;
    lastSaveFailure = null;
    const serialized = JSON.stringify(state);
    let current;
    try { current = localStorage.getItem(STORE_KEY); }
    catch (e) { current = lastKnownRaw; }
    if (current !== lastKnownRaw && current !== serialized) {
      // Refuse to clobber the other tab; reload its data instead. The
      // caller's change is not saved and the toast says so plainly.
      lastSaveFailure = "conflict";
      // Only pre-existing unsaved changes block the reload; this
      // call's own change is refused either way and said plainly.
      if (applyExternal(current)) {
        toast("Not saved: PetForge data changed in another tab, so the " +
          "newer data was reloaded here. Please repeat your change.");
      } else unsavedChanges = true;
      return false;
    }
    if (preservedRaw && !preservedStored && current === preservedRaw) {
      // The unreadable bytes are the only copy and could not be kept
      // separately; an ordinary save must not destroy them silently.
      // Retry preserving first (space may have been freed since).
      if (!preserveRaw(preservedRaw)) {
        lastSaveFailure = "preserved";
        unsavedChanges = true;
        showStorageAlert(loadWarning ||
          "Saved data could not be read. Download the preserved copy, " +
          "or discard it explicitly, before saving new data.");
        toast("Not saved: download or discard the preserved copy first.");
        return false;
      }
    }
    if (C.exceedsByteLimit(serialized, C.LIMITS.importBytes - 1024)) {
      // Backstop for growth paths without their own budget check
      // (dose/feeding logs): never persist a state whose backup
      // could not be re-imported.
      lastSaveFailure = "toobig";
      unsavedChanges = true;
      showStorageAlert("PetForge data is at the backup size limit, so " +
        "the latest change is NOT saved yet. Export a backup now, " +
        "then remove large photos or old records.");
      toast("Not saved: data is at the backup size limit. Export a backup now.");
      return false;
    }
    try {
      localStorage.setItem(STORE_KEY, serialized);
      lastKnownRaw = serialized;
      unsavedChanges = false;
      if (!loadWarning) showStorageAlert("");
      scheduleNativeReminders(false);
      return true;
    } catch (e) {
      lastSaveFailure = "quota";
      unsavedChanges = true;
      // Persistent banner: a success toast must never hide a failed save.
      showStorageAlert("Storage is full, so the latest change is NOT saved " +
        "yet. Export a backup now, then remove large photos or old records.");
      toast("Not saved: storage is full. Export a backup now.");
      return false;
    }
  }
  function snapshotState() { return JSON.parse(JSON.stringify(state)); }
  function readAutoBackup() {
    try {
      const raw = localStorage.getItem(AUTO_BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // A damaged automatic backup must read as "none", never as an
      // empty state whose restore would wipe current data.
      if (!parsed || !parsed.state || !Array.isArray(parsed.state.pets) ||
          Number(parsed.state.version) > C.VERSION) return null;
      return { savedAt: String(parsed.savedAt || ""),
        label: String(parsed.label || "previous data"),
        state: C.sanitizeState(parsed.state) };
    } catch (e) { return null; }
  }
  function writeAutoBackup(label) {
    try {
      // A stale tab must not overwrite the automatic backup another
      // tab just made; the destructive save that follows will be
      // refused as a conflict anyway.
      if (localStorage.getItem(STORE_KEY) !== lastKnownRaw) return false;
      localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify(
        { savedAt: new Date().toISOString(), label, state }));
      return true;
    } catch (e) { return false; }
  }
  function restoreSnapshot(snapshot, message) {
    state = C.sanitizeState(snapshot);
    route.petId = state.pets[0] ? state.pets[0].id : null;
    const saved = save();
    go("today");
    if (saved) toast(message);
    else if (lastSaveFailure === "conflict")
      toast("Not saved: PetForge data changed in another tab, so the " +
        "newer data was kept. Please repeat your change.");
    else toast("Not saved: " + (lastSaveFailure === "toobig"
        ? "data is at the backup size limit."
        : lastSaveFailure === "preserved"
          ? "download or discard the preserved copy first."
          : "storage is full.") +
      " Export a backup now, then use Undo again to retry restoring " +
      "the previous data.",
      { actionLabel: "Retry undo",
        onAction: () => restoreSnapshot(snapshot, message) });
    return saved;
  }
  /* Replacing record data (import, sample, delete-all, auto-restore)
     must not silently drop a Pro license already on this device;
     backups deliberately do not carry the key (see core export). */
  function keepDeviceLicense(nextState) {
    if (!nextState.settings.licenseKey && state.settings.licenseKey) {
      nextState.settings.licenseKey = state.settings.licenseKey;
      nextState.settings.proUnlocked = state.settings.proUnlocked;
    }
    return nextState;
  }
  function petById(id) { return state.pets.find((p) => p.id === id) || null; }
  function currentPet() {
    return petById(route.petId) || state.pets[0] || null;
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(message, options) {
    const el = $("#toast");
    el.textContent = "";
    const span = document.createElement("span");
    span.textContent = message;
    el.appendChild(span);
    if (options && options.onAction) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "toast-action";
      btn.textContent = options.actionLabel || "Undo";
      btn.addEventListener("click", () => {
        el.classList.remove("show"); options.onAction();
      });
      el.appendChild(btn);
    }
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = later(() => el.classList.remove("show"),
      options && options.onAction ? 12000 : 3400);
  }
  function toastUndo(message, snapshot) {
    // Remember the epoch when Undo was offered: if the user makes another
    // change first, Undo must not silently discard that newer change.
    const offeredAt = mutationEpoch;
    toast(message, { actionLabel: "Undo",
      onAction: () => {
        if (mutationEpoch !== offeredAt)
          openConfirm("Undo and discard newer changes?",
            "You made another change after this one. Undoing now restores " +
            "the earlier data and discards that newer change too.",
            "Undo anyway",
            () => restoreSnapshot(snapshot, "Undone. Previous data restored."));
        else restoreSnapshot(snapshot, "Undone. Previous data restored.");
      } });
  }
  /* After a destructive change whose save failed, keep the storage-full
     warning as the headline and still offer Undo. */
  function toastUndoOrWarn(saved, message, snapshot) {
    if (saved) { toastUndo(message, snapshot); return; }
    if (lastSaveFailure === "conflict") {
      // The newer data from the other tab was kept; offering Undo here
      // would revert that newer data, so do not offer it.
      toast("Not saved: PetForge data changed in another tab, so the " +
        "newer data was kept. Please repeat your change.");
      return;
    }
    const offeredAt = mutationEpoch;
    toast("Not saved: " + (lastSaveFailure === "toobig"
        ? "data is at the backup size limit"
        : lastSaveFailure === "preserved"
          ? "the preserved copy must be downloaded or discarded first"
          : "storage is full") +
      ", so this change is only in memory. Export a backup now, or " +
      "undo to restore the previous data.",
      { actionLabel: "Undo",
        onAction: () => {
          if (mutationEpoch !== offeredAt)
            openConfirm("Undo and discard newer changes?",
              "You made another change after this one. Undoing now " +
              "restores the earlier data and discards that newer change too.",
              "Undo anyway",
              () => restoreSnapshot(snapshot, "Undone. Previous data restored."));
          else restoreSnapshot(snapshot, "Undone. Previous data restored.");
        } });
  }

  /* ---------- navigation ---------- */
  const NAV = [
    { view: "today", label: "Today", paw: "🐾" },
    { view: "pets", label: "Pets", paw: "🐶" },
    { view: "reminders", label: "Reminders", paw: "🔔" },
    { view: "search", label: "Search", paw: "🔎" },
    { view: "emergency", label: "Emergency", paw: "🆘" },
    { view: "guide", label: "Guide", paw: "📖" },
    { view: "settings", label: "Settings", paw: "⚙️" }
  ];
  function renderNav() {
    const reminders = C.collectReminders(state, C.todayStr());
    const urgent = reminders.filter((r) => r.state === "overdue" || r.state === "due").length;
    $("#navList").innerHTML = NAV.map((item) => {
      const active = route.view === item.view ||
        (item.view === "pets" && route.view === "pet");
      const badge = item.view === "reminders" && urgent
        ? '<span class="nav-badge" aria-label="' + urgent + ' urgent">' + urgent + "</span>" : "";
      return '<button type="button" role="listitem" class="nav-btn' +
        (active ? " active" : "") + '" data-action="nav" data-view="' + item.view +
        '" aria-current="' + (active ? "page" : "false") + '">' +
        '<span class="paw" aria-hidden="true">' + item.paw + "</span>" +
        "<span>" + item.label + "</span>" + badge + "</button>";
    }).join("");
  }
  function go(view, petId, tab) {
    route.view = view;
    if (petId !== undefined) route.petId = petId;
    if (tab !== undefined) route.tab = tab;
    render();
    $("#main").scrollTop = 0;
    window.scrollTo(0, 0);
  }

  /* ---------- shared fragments ---------- */
  function speciesEmoji(species) {
    return { Dog: "🐶", Cat: "🐱", Bird: "🐦", Rabbit: "🐰", Fish: "🐠",
      Reptile: "🦎", "Small mammal": "🐹", Horse: "🐴", Other: "🐾" }[species] || "🐾";
  }
  function petPhotoHtml(pet, cls) {
    if (pet.photo)
      return '<img loading="lazy" decoding="async" class="' + cls + '" src="' + pet.photo + '" alt="Photo of ' +
        esc(pet.name) + '">';
    return '<span class="' + cls + '" role="img" aria-label="' + esc(pet.species) +
      '">' + speciesEmoji(pet.species) + "</span>";
  }
  function switcherHtml(activeId) {
    if (state.pets.length < 2) return "";
    return '<div class="switcher" role="group" aria-label="Choose pet">' +
      state.pets.map((pet) =>
        '<button type="button" class="switch-btn' +
        (pet.id === activeId ? " active" : "") +
        '" data-action="switch-pet" data-pet="' + pet.id + '">' +
        (pet.photo ? '<img loading="lazy" decoding="async" src="' + pet.photo + '" alt="">'
          : '<span class="mini" aria-hidden="true">' + speciesEmoji(pet.species) + "</span>") +
        esc(pet.name) + "</button>").join("") + "</div>";
  }
  function statusChip(status) {
    return '<span class="chip ' + status.state + '">' + esc(status.label) + "</span>";
  }
  function emptyHtml(title, text, actionHtml) {
    return '<div class="empty"><span class="big-paw" aria-hidden="true">🐾</span>' +
      "<h2>" + esc(title) + "</h2><p class=\"muted\">" + esc(text) + "</p>" +
      (actionHtml || "") + "</div>";
  }
  function disclaimerHtml() {
    return '<p class="disclaimer"><strong>Please note:</strong> PetForge keeps ' +
      "records and reminders. It does not diagnose or treat animals and does " +
      "not replace a veterinarian. Follow your veterinarian's advice for " +
      "vaccines, medicines, doses, and diet.</p>";
  }

  /* ---------- Today ---------- */
  function cappedNote(total, shown) {
    return total > shown
      ? '<p class="small muted">Showing the first ' + shown + " of " + total +
        ". Use Search to find a specific record.</p>" : "";
  }
  function reminderRow(r) {
    return '<div class="row"><div class="grow"><div class="title">' +
      esc(r.petName) + " · " + esc(r.title) + '</div><div class="detail">' +
      esc(r.date) + (r.time ? " at " + esc(r.time) : "") + "</div></div>" +
      '<span class="chip ' + r.state + '">' + esc(r.label) + "</span>" +
      '<button type="button" class="ghost-btn" data-action="open-pet" data-pet="' +
      r.petId + '">Open</button></div>';
  }
  function viewToday() {
    const today = C.todayStr();
    if (!state.pets.length) {
      return emptyHtml("Welcome to PetForge",
        "Add your first pet to track vaccinations, medicines, weight, food, " +
        "appointments, expenses, and reminders — privately, on this device.",
        '<p><button type="button" class="primary-btn" data-action="add-pet">+ Add your first pet</button></p>' +
        '<p><button type="button" class="ghost-btn" data-action="load-sample">Explore with sample pets</button></p>') +
        "<br>" + disclaimerHtml();
    }
    const reminders = C.collectReminders(state, today);
    const urgent = reminders.filter((r) => r.state === "overdue" || r.state === "due");
    const soon = reminders.filter((r) => r.state === "soon");
    const doses = C.dosesForDay(state, today);
    const givenCount = doses.filter((d) => d.status === "given").length;
    let html = switcherHtml(route.petId || state.pets[0].id);
    html += '<div class="stats">' +
      '<div class="stat"><div class="num">' + state.pets.length + '</div><div class="lbl">Pets</div></div>' +
      '<div class="stat"><div class="num' + (urgent.length ? " red" : "") + '">' + urgent.length +
        '</div><div class="lbl">Overdue / due today</div></div>' +
      '<div class="stat"><div class="num">' + givenCount + "/" + doses.length +
        '</div><div class="lbl">Doses given today</div></div>' +
      '<div class="stat"><div class="num">' + soon.length + '</div><div class="lbl">Coming up soon</div></div>' +
      "</div>";
    if (urgent.length) {
      html += '<div class="section-title"><h2>Needs attention</h2></div>' +
        urgent.slice(0, 50).map(reminderRow).join("") +
        cappedNote(urgent.length, 50);
    }
    html += '<div class="section-title"><h2>Today\'s medicine doses</h2></div>';
    if (!doses.length) {
      html += '<p class="muted">No medicine doses scheduled today. ' +
        "Add a medicine from a pet's Medicine tab.</p>";
    } else {
      html += doses.slice(0, 100).map((d) =>
        '<div class="row"><div class="grow"><div class="title">' + esc(d.time) +
        " · " + esc(d.petName) + " · " + esc(d.name) + '</div>' +
        '<div class="detail">' + esc(d.dose || "Dose as directed") + "</div></div>" +
        '<button type="button" class="dose-btn ' + esc(d.status) +
        '" data-action="dose-cycle" data-pet="' + d.petId + '" data-med="' + d.medId +
        '" data-time="' + d.time + '" aria-label="Mark ' + esc(d.name) + " for " +
        esc(d.petName) + ' at ' + d.time + '">' +
        (d.status === "given" ? "✓ Given" : d.status === "missed" ? "✕ Missed" :
          d.status === "skipped" ? "Skipped" : "Mark given") + "</button></div>").join("") +
        cappedNote(doses.length, 100);
    }
    // Feedings today
    const feedRows = [];
    for (const pet of state.pets) {
      for (const f of pet.feedings) {
        for (const time of f.times) {
          const fed = f.log.some((e) => e.date === today && e.time === time);
          feedRows.push({ pet, f, time, fed });
        }
      }
    }
    feedRows.sort((a, b) => a.time.localeCompare(b.time));
    if (feedRows.length) {
      html += '<div class="section-title"><h2>Today\'s feedings</h2></div>' +
        feedRows.slice(0, 100).map(({ pet, f, time, fed }) =>
          '<div class="row"><div class="grow"><div class="title">' + esc(time) +
          " · " + esc(pet.name) + " · " + esc(f.food) + '</div><div class="detail">' +
          esc(f.amount || "") + "</div></div>" +
          '<button type="button" class="dose-btn ' + (fed ? "given" : "") +
          '" data-action="feed-toggle" data-pet="' + pet.id + '" data-feed="' + f.id +
          '" data-time="' + time + '">' + (fed ? "✓ Fed" : "Mark fed") +
          "</button></div>").join("");
    }
    if (soon.length) {
      html += '<div class="section-title"><h2>Coming up</h2></div>' +
        soon.slice(0, 8).map(reminderRow).join("");
    }
    if (!urgent.length && !soon.length) {
      html += '<div class="card"><h3>All caught up 🐾</h3><p class="muted">' +
        "Nothing is overdue or due soon. Keep records current and PetForge " +
        "will warn you before the next due date.</p></div>";
    }
    return html;
  }

  /* ---------- Pets list ---------- */
  function viewPets() {
    if (!state.pets.length) {
      return emptyHtml("No pets yet",
        "Add a pet profile with a photo, species, breed, birth date, and microchip number.",
        '<p><button type="button" class="primary-btn" data-action="add-pet">+ Add pet</button></p>' +
        '<p><button type="button" class="ghost-btn" data-action="load-sample">Explore with sample pets</button></p>');
    }
    const today = C.todayStr();
    return '<div class="grid">' + state.pets.map((pet) => {
      const reminders = C.collectReminders(
        { pets: [pet], settings: state.settings }, today);
      const urgent = reminders.filter((r) => r.state === "overdue" || r.state === "due").length;
      const ws = C.weightStats(pet);
      return '<button type="button" class="card pet-card" data-action="open-pet" data-pet="' +
        pet.id + '" aria-label="Open ' + esc(pet.name) + '">' +
        petPhotoHtml(pet, pet.photo ? "pet-photo" : "pet-avatar") +
        "<h3>" + esc(pet.name) + "</h3>" +
        '<p class="muted m0">' + esc(pet.species) +
        (pet.breed ? " · " + esc(pet.breed) : "") +
        (pet.birthDate ? " · " + esc(C.ageText(pet.birthDate, today)) : "") + "</p>" +
        '<p class="mt10">' +
        (urgent ? '<span class="chip overdue">' + urgent + " need attention</span> " : "") +
        (ws ? '<span class="chip">' + esc(C.formatWeight(ws.latest.kg, state.settings.weightUnit)) + "</span>" : "") +
        "</p></button>";
    }).join("") + "</div>";
  }

  /* ---------- Pet detail ---------- */
  const TABS = [
    ["overview", "Overview"], ["vaccines", "Vaccines"], ["medicines", "Medicine"],
    ["weights", "Weight"], ["feedings", "Food"], ["appointments", "Appointments"],
    ["conditions", "Health"], ["documents", "Documents"], ["expenses", "Expenses"]
  ];
  function recordRow(pet, kind, title, detail, chipHtml, recordId) {
    const rec = (pet[kind] || []).find((r) => r.id === recordId);
    const att = rec && rec.attachments ? rec.attachments.length : 0;
    return '<div class="row"><div class="grow"><div class="title">' + esc(title) +
      '</div><div class="detail">' + esc(detail) + "</div></div>" +
      (att ? '<span class="chip" aria-label="' + att + ' attachment(s)">📎 ' + att + "</span>" : "") +
      (chipHtml || "") +
      '<button type="button" class="ghost-btn" data-action="edit-record" data-kind="' +
      kind + '" data-pet="' + pet.id + '" data-record="' + recordId + '">Edit</button></div>';
  }
  function addRecordBtn(kind, label) {
    return '<div class="section-title"><h2>' + esc(label) + '</h2><span class="spacer"></span>' +
      '<button type="button" class="primary-btn" data-action="add-record" data-kind="' +
      kind + '">+ Add</button></div>';
  }
  function weightChart(pet) {
    const allWeights = C.sortedWeights(pet);
    // Sample evenly for the drawing only; statistics use every weigh-in.
    const w = allWeights.length <= 200 ? allWeights
      : allWeights.filter((_, i) =>
          i % Math.ceil(allWeights.length / 200) === 0 ||
          i === allWeights.length - 1);
    if (w.length < 2)
      return '<p class="muted">Add at least two weigh-ins to see the chart.</p>';
    const unit = state.settings.weightUnit;
    const vals = w.map((x) => unit === "lb" ? C.kgToLb(x.kg) : x.kg);
    const min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    const pad = (max - min) * 0.15 || 0.5;
    const W = 720, H = 260, L = 56, R = 16, T = 18, B = 40;
    const x = (i) => L + (i / (w.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - (v - (min - pad)) / ((max + pad) - (min - pad))) * (H - T - B);
    const points = vals.map((v, i) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ");
    const dots = vals.map((v, i) =>
      '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) +
      '" r="6" fill="#d90429" stroke="#f5d66e" stroke-width="2.5"><title>' +
      esc(w[i].date) + ": " + esc(C.formatWeight(w[i].kg, unit)) + "</title></circle>").join("");
    const fmt = (v) => (Math.round(v * 100) / 100) + " " + unit;
    return '<div class="chart-wrap"><svg viewBox="0 0 ' + W + " " + H +
      '" role="img" aria-label="Weight chart for ' + esc(pet.name) + ", from " +
      esc(C.formatWeight(w[0].kg, unit)) + " to " +
      esc(C.formatWeight(w[w.length - 1].kg, unit)) + '">' +
      '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) +
      '" stroke="#92701c" stroke-width="2"/>' +
      '<text x="6" y="' + (y(max) + 5) + '" fill="#c9b98d" font-size="15">' + esc(fmt(max)) + "</text>" +
      '<text x="6" y="' + (y(min) + 5) + '" fill="#c9b98d" font-size="15">' + esc(fmt(min)) + "</text>" +
      '<text x="' + L + '" y="' + (H - 12) + '" fill="#c9b98d" font-size="15">' + esc(w[0].date) + "</text>" +
      '<text x="' + (W - R) + '" y="' + (H - 12) + '" fill="#c9b98d" font-size="15" text-anchor="end">' +
      esc(w[w.length - 1].date) + "</text>" +
      '<polyline points="' + points + '" fill="none" stroke="#d4af37" stroke-width="4" ' +
      'stroke-linejoin="round" stroke-linecap="round"/>' + dots + "</svg></div>";
  }

  function viewPet() {
    const pet = currentPet();
    if (!pet) return viewPets();
    route.petId = pet.id;
    const today = C.todayStr();
    const unit = state.settings.weightUnit;
    let html = switcherHtml(pet.id);
    html += '<div class="card pet-head">' +
      petPhotoHtml(pet, (pet.photo ? "pet-photo" : "pet-avatar") + " detail-photo") +
      '<div class="pet-head-main"><h2 class="pet-name">' +
      esc(pet.name) + '</h2><p class="muted my6">' +
      esc(pet.species) + (pet.breed ? " · " + esc(pet.breed) : "") + " · " + esc(pet.sex) +
      (pet.birthDate ? " · " + esc(C.ageText(pet.birthDate, today)) : "") + "</p>" +
      (pet.conditions.some((c) => c.type === "allergy")
        ? '<p class="my6"><span class="chip red">Allergy: ' +
          esc(pet.conditions.filter((c) => c.type === "allergy")
            .map((c) => c.name).join(", ")) + "</span></p>" : "") +
      '<p class="btn-row mt12">' +
      '<button type="button" class="ghost-btn" data-action="edit-pet" data-pet="' + pet.id + '">Edit profile</button>' +
      '<button type="button" class="ghost-btn" data-action="nav" data-view="emergency">Emergency summary</button>' +
      '<button type="button" class="primary-btn" data-action="export-pdf" data-pet="' + pet.id + '">Vet record PDF (free)</button>' +
      '<button type="button" class="ghost-btn" data-action="export-ics" data-pet="' + pet.id + '">Calendar (.ics)</button>' +
      "</p></div></div>";
    html += '<div class="tabs" role="tablist" aria-label="' + esc(pet.name) + ' records">' +
      TABS.map(([id, label]) =>
        '<button type="button" role="tab" class="tab-btn' +
        (route.tab === id ? " active" : "") + '" data-action="tab" data-tab="' + id +
        '" aria-selected="' + (route.tab === id) + '">' + label + "</button>").join("") +
      "</div>";

    const tab = route.tab;
    if (tab === "overview") {
      const ws = C.weightStats(pet);
      const reminders = C.collectReminders({ pets: [pet], settings: state.settings }, today);
      const facts = [
        ["Born", pet.birthDate ? pet.birthDate + " (" + C.ageText(pet.birthDate, today) + ")" : "Not recorded"],
        ["Adopted", pet.adoptionDate || "Not recorded"],
        ["Color / markings", pet.color || "Not recorded"],
        ["Microchip", pet.microchip || "Not recorded"],
        ["Neutered / spayed", pet.neutered ? "Yes" : "No / not recorded"],
        ["Latest weight", ws ? C.formatWeight(ws.latest.kg, unit) + " on " + ws.latest.date : "Not recorded"],
        ["Veterinarian", [pet.vetName, pet.vetPhone].filter(Boolean).join(" · ") || "Not recorded"],
        ["Emergency contact", pet.emergencyContact || "Not recorded"]
      ];
      html += '<div class="grid">' + facts.map(([k, v]) =>
        '<div class="stat"><div class="lbl">' + esc(k) + '</div><div class="stat-val">' +
        esc(v) + "</div></div>").join("") + "</div>";
      if (pet.notes)
        html += '<div class="card mt16"><h3>Notes</h3><p class="muted pre-wrap">' +
          esc(pet.notes) + "</p></div>";
      if (reminders.length)
        html += '<div class="section-title"><h2>Reminders for ' + esc(pet.name) + "</h2></div>" +
          reminders.slice(0, 50).map(reminderRow).join("") +
          cappedNote(reminders.length, 50);
      const templates = C.careTemplates(pet, today);
      html += '<div class="section-title"><h2>Care plan templates (free)</h2></div>' +
        '<p class="muted">Species and age reminder suggestions for ' + esc(pet.name) +
        '. Adding one creates a normal appointment reminder to discuss with your ' +
        'veterinarian; it is not a medical schedule. Works fully offline.</p>' +
        templates.map((tpl) =>
          '<div class="row"><div class="grow"><div class="title">' + esc(tpl.title) +
          '</div><div class="detail">' + esc(tpl.note) + " Suggested date " +
          esc(tpl.dueDate) + ", about every " + tpl.everyDays + " days.</div></div>" +
          (tpl.planned ? '<span class="chip ok">Planned</span>'
            : '<button type="button" class="ghost-btn" data-action="template-add" data-pet="' +
              pet.id + '" data-template="' + tpl.id + '">Add reminder</button>') +
          "</div>").join("") +
        (templates.some((tpl) => !tpl.planned)
          ? '<p><button type="button" class="ghost-btn" data-action="template-add-all" data-pet="' +
            pet.id + '">Add all suggested reminders</button></p>' : "");
      html += "<br>" + disclaimerHtml();
    } else if (tab === "vaccines") {
      html += addRecordBtn("vaccines", "Vaccinations");
      const list = pet.vaccines.slice().sort((a, b) =>
        (a.nextDue || "9999") < (b.nextDue || "9999") ? -1 : 1);
      html += list.length ? list.slice(0, 200).map((v) => recordRow(pet, "vaccines", v.name,
        "Given " + (v.dateGiven || "not recorded") + " · Next due " +
        (v.nextDue || "not recorded") + (v.clinic ? " · " + v.clinic : "") +
        (v.batch ? " · Batch " + v.batch : "") + (v.notes ? " · " + v.notes : ""),
        v.nextDue ? statusChip(C.dueStatus(v.nextDue, today, state.settings.reminderSoonDays)) : "",
        v.id)).join("")
        : '<p class="muted">No vaccinations recorded yet. Add each vaccine from the vaccination card, with its next due date.</p>';
    } else if (tab === "medicines") {
      html += addRecordBtn("medicines", "Medicines");
      html += pet.medicines.length ? pet.medicines.slice(0, 200).map((m) => {
        const now = new Date();
        const adh = C.adherence(m, today, 30,
          String(now.getHours()).padStart(2, "0") + ":" +
          String(now.getMinutes()).padStart(2, "0"));
        const left = C.stockDaysLeft(m);
        const detail = (m.dose ? m.dose + " · " : "") + m.times.join(", ") +
          (m.everyDays > 1 ? " · every " + m.everyDays + " days" : " · daily") +
          " · from " + (m.startDate || "start date not recorded") + (m.endDate ? " to " + m.endDate : "") +
          (m.active ? "" : " · Paused") +
          (adh.percent !== null ? " · Adherence (30 days): " + adh.percent + "% (" +
            adh.given + "/" + adh.scheduled + ")" : "") +
          (left !== null ? " · Supply: about " + left + " days left" : "") +
          (m.notes ? " · " + m.notes : "");
        return recordRow(pet, "medicines", m.name, detail,
          m.active ? '<span class="chip ok">Active</span>' : '<span class="chip">Paused</span>', m.id);
      }).join("")
        : '<p class="muted">No medicines recorded. Add schedules with dose times; doses then appear as a checklist on Today.</p>';
      html += '<p class="small muted">Tap a dose on Today to mark it Given, Missed, or Skipped. ' +
        "Only give medicines exactly as your veterinarian directed.</p>";
    } else if (tab === "weights") {
      const ws = C.weightStats(pet);
      html += addRecordBtn("weights", "Weight history");
      if (ws) {
        html += '<div class="stats">' +
          '<div class="stat"><div class="num">' + esc(C.formatWeight(ws.latest.kg, unit)) +
          '</div><div class="lbl">Latest · ' + esc(ws.latest.date) + "</div></div>" +
          '<div class="stat"><div class="num">' +
          (ws.prev ? (ws.change > 0 ? "+" : ws.change < 0 ? "−" : "") + esc(C.formatWeight(Math.abs(ws.change), unit)) : "—") +
          '</div><div class="lbl">Change since previous</div></div>' +
          '<div class="stat"><div class="num">' + (ws.percent > 0 ? "+" : "") + ws.percent +
          '%</div><div class="lbl">Total change · ' + ws.count + " weigh-ins</div></div></div>";
      }
      html += weightChart(pet);
      const list = C.sortedWeights(pet).reverse();
      html += list.length ? list.slice(0, 200).map((w) => recordRow(pet, "weights",
        C.formatWeight(w.kg, unit), w.date + (w.notes ? " · " + w.notes : ""), "", w.id)).join("")
        : '<p class="muted">No weigh-ins yet.</p>';
    } else if (tab === "feedings") {
      html += addRecordBtn("feedings", "Food and feeding");
      html += pet.feedings.length ? pet.feedings.slice(0, 200).map((f) => {
        const fedToday = f.log.filter((e) => e.date === today).length;
        return recordRow(pet, "feedings", f.food,
          (f.amount ? f.amount + " · " : "") +
          (f.times.length ? "Meals at " + f.times.join(", ") : "No meal times") +
          " · Fed today: " + fedToday + "/" + f.times.length +
          (f.notes ? " · " + f.notes : ""), "", f.id);
      }).join("")
        : '<p class="muted">No feeding plans yet. Add the food, amount per meal, and meal times.</p>';
    } else if (tab === "appointments") {
      html += addRecordBtn("appointments", "Vet appointments");
      const list = pet.appointments.slice().sort((a, b) => a.date < b.date ? 1 : -1);
      html += list.length ? list.slice(0, 200).map((a) => recordRow(pet, "appointments", a.title,
        a.date + (a.time ? " at " + a.time : "") +
        (a.repeatDays ? " · repeats every " + a.repeatDays + " days" : "") +
        (a.clinic ? " · " + a.clinic : "") +
        (a.reason ? " · " + a.reason : "") + (a.notes ? " · " + a.notes : ""),
        a.status === "scheduled"
          ? statusChip(C.dueStatus(C.nextOccurrenceDate(a, today), today,
              state.settings.reminderSoonDays))
          : '<span class="chip">' + esc(a.status) + "</span>", a.id)).join("")
        : '<p class="muted">No appointments yet.</p>';
    } else if (tab === "conditions") {
      html += addRecordBtn("conditions", "Allergies and conditions");
      html += pet.conditions.length ? pet.conditions.slice(0, 200).map((c) => recordRow(pet, "conditions",
        c.name, (c.type === "allergy" ? "Allergy" : "Condition") + " · " + c.severity +
        (c.since ? " · since " + c.since : "") + (c.notes ? " · " + c.notes : ""),
        c.type === "allergy" ? '<span class="chip red">Allergy</span>' : "", c.id)).join("")
        : '<p class="muted">Nothing recorded. Allergies recorded here appear in the emergency summary.</p>';
    } else if (tab === "documents") {
      html += addRecordBtn("documents", "Documents and notes");
      html += pet.documents.length ? pet.documents.slice(0, 200).map((doc) =>
        '<div class="row">' + (doc.attachments && doc.attachments.length
          ? '<img loading="lazy" decoding="async" src="' + doc.attachments[0].photo + '" alt="" class="doc-thumb">'
          : '<span aria-hidden="true" class="doc-icon">🗂️</span>') +
        '<div class="grow"><div class="title">' + esc(doc.title) + '</div><div class="detail">' +
        esc(doc.type) + (doc.date ? " · " + esc(doc.date) : "") +
        (doc.attachments && doc.attachments.length ? " · 📎 " + doc.attachments.length + " attachment(s): " + esc(doc.attachments.map((a) => a.name).join(", ")) : "") +
        (doc.notes ? " · " + esc(doc.notes) : "") + "</div></div>" +
        '<button type="button" class="ghost-btn" data-action="edit-record" data-kind="documents" data-pet="' +
        pet.id + '" data-record="' + doc.id + '">Edit</button></div>').join("")
        : '<p class="muted">No documents yet. Record certificates, insurance, and lab results, with an optional photo.</p>';
    } else if (tab === "expenses") {
      const sum = C.expenseSummary(pet, today);
      const cur = state.settings.currency;
      html += addRecordBtn("expenses", "Expenses");
      html += '<div class="stats">' +
        '<div class="stat"><div class="num">' + esc(C.formatMoney(sum.monthTotal, cur)) +
        '</div><div class="lbl">This month</div></div>' +
        '<div class="stat"><div class="num">' + esc(C.formatMoney(sum.yearTotal, cur)) +
        '</div><div class="lbl">This year</div></div>' +
        '<div class="stat"><div class="num">' + esc(C.formatMoney(sum.total, cur)) +
        '</div><div class="lbl">All time · ' + sum.count + " entries</div></div></div>";
      const cats = Object.entries(sum.byCategory).sort((a, b) => b[1] - a[1]);
      if (cats.length)
        html += '<p>' + cats.map(([k, v]) =>
          '<span class="chip">' + esc(k) + ": " + esc(C.formatMoney(v, cur)) + "</span>").join(" ") + "</p>";
      const list = pet.expenses.slice().sort((a, b) => a.date < b.date ? 1 : -1);
      html += list.length ? list.slice(0, 200).map((e) => recordRow(pet, "expenses",
        C.formatMoney(e.amount, cur) + " · " + e.category,
        e.date + (e.description ? " · " + e.description : "") +
        (e.notes ? " · " + e.notes : ""), "", e.id)).join("")
        : '<p class="muted">No expenses yet.</p>';
    }
    const tabList = pet[tab];
    if (Array.isArray(tabList) && tabList.length > 200)
      html += cappedNote(tabList.length, 200);
    return html;
  }

  /* ---------- Reminders / Search / Emergency / Guide / Settings ---------- */
  function viewReminders() {
    if (!state.pets.length)
      return emptyHtml("No reminders yet", "Add a pet and records with due dates; PetForge will collect overdue and upcoming items here.",
        '<p><button type="button" class="primary-btn" data-action="add-pet">+ Add pet</button></p>');
    const reminders = C.collectReminders(state, C.todayStr());
    if (!reminders.length)
      return '<div class="card"><h3>All caught up 🐾</h3><p class="muted">Nothing is overdue, due today, or due within ' +
        state.settings.reminderSoonDays + " days. Adjust the reminder window in Settings.</p></div>";
    const groups = [["overdue", "Overdue"], ["due", "Due today"], ["soon", "Coming up"]];
    return groups.map(([stateName, label]) => {
      const items = reminders.filter((r) => r.state === stateName);
      if (!items.length) return "";
      return '<div class="section-title"><h2>' + label + " (" + items.length + ")</h2></div>" +
        items.slice(0, 100).map(reminderRow).join("") +
        cappedNote(items.length, 100);
    }).join("");
  }
  function viewSearch() {
    let html = '<div class="search-box"><input id="searchInput" type="search" ' +
      'placeholder="Search pets, vaccines, medicines, documents…" maxlength="120" aria-label="Search all records" value="' +
      esc(searchQuery) + '"></div>';
    if (!searchQuery.trim())
      return html + '<p class="muted">Search across every pet and record: names, breeds, ' +
        "microchip numbers, vaccines, medicines, appointments, allergies, documents, foods, and expenses.</p>";
    const hits = C.searchAll(state, searchQuery);
    if (!hits.length)
      return html + '<p class="muted">No matches for "' + esc(searchQuery) + '".</p>';
    return html + (hits.length > 200
      ? '<p class="small muted">Showing the first 200 matches. ' +
        "Type more to narrow the search.</p>" : "") +
      hits.slice(0, 200).map((h) =>
      '<div class="row"><div class="grow"><div class="title">' + esc(h.petName) +
      " · " + esc(h.title) + '</div><div class="detail">' + esc(h.detail) + "</div></div>" +
      '<button type="button" class="ghost-btn" data-action="open-pet" data-pet="' + h.petId +
      '">Open</button></div>').join("");
  }
  function viewEmergency() {
    const pet = currentPet();
    if (!pet)
      return emptyHtml("No pet selected", "Add a pet first; its emergency summary will appear here.",
        '<p><button type="button" class="primary-btn" data-action="add-pet">+ Add pet</button></p>');
    route.petId = pet.id;
    return switcherHtml(pet.id) +
      '<p class="muted">One-page summary for a pet sitter, boarding kennel, or emergency clinic. ' +
      "For a clinic visit, export the full vet record PDF (free): profile, allergies, " +
      "medicines, vaccinations, weight, feeding, appointments, documents with embedded " +
      "JPEG attachments, and expenses. Keep records current so both stay trustworthy.</p>" +
      '<div class="emergency-sheet" id="emergencySheet">' +
      esc(C.emergencySummary(pet, C.todayStr())) + "</div>" +
      '<p class="no-print btn-row mt16">' +
      '<button type="button" class="primary-btn" data-action="emergency-copy">Copy summary</button>' +
      '<button type="button" class="ghost-btn" data-action="emergency-download">Download text file</button>' +
      '<button type="button" class="ghost-btn" data-action="emergency-print">Print</button>' +
      '<button type="button" class="primary-btn" data-action="export-pdf" data-pet="' + pet.id + '">Download vet record PDF</button>' +
      '<button type="button" class="ghost-btn" data-action="export-ics" data-pet="' + pet.id + '">Calendar (.ics)</button></p>' +
      disclaimerHtml();
  }
  function viewGuide() {
    return '<div class="guide-body">' + window.PetForgeGuide.map((section) =>
      "<h3>" + esc(section.title) + "</h3>" +
      section.body.map((p) => "<p>" + esc(p) + "</p>").join("")).join("") + "</div>";
  }
  function arjPanelLinksHtml() {
    return '<section class="card arj-panel-links" aria-label="A.R.J links">' +
      '<nav class="arj-links" aria-label="A.R.J links">' +
      '<a href="https://github.com/ARJ-CODEX" target="_blank" rel="noopener noreferrer" aria-label="A.R.J on GitHub" title="GitHub"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg></a>' +
      '<a href="https://arj-apps.pages.dev" target="_blank" rel="noopener noreferrer" aria-label="A.R.J apps" title="A.R.J apps"><img src="arj-home.webp" alt=""></a>' +
      '<a href="https://arj-donate.pages.dev" target="_blank" rel="noopener noreferrer" aria-label="Support A.R.J" title="Support A.R.J"><img src="arj-donate.webp" alt=""></a></nav>' +
      '<p class="arj-copy">© A.R.J</p></section>';
  }
  function viewSettings() {
    const s = state.settings;
    const pro = s.proUnlocked;
    return arjPanelLinksHtml() + '<div class="grid">' +
      '<div class="card"><h3>Preferences</h3>' +
      '<div class="field"><label for="setUnit">Weight unit</label><select id="setUnit">' +
      '<option value="kg"' + (s.weightUnit === "kg" ? " selected" : "") + ">Kilograms (kg)</option>" +
      '<option value="lb"' + (s.weightUnit === "lb" ? " selected" : "") + ">Pounds (lb)</option></select></div>" +
      '<div class="field"><label for="setCurrency">Currency code (for expenses)</label>' +
      '<input id="setCurrency" maxlength="3" value="' + esc(s.currency) + '" aria-describedby="curHelp">' +
      '<p class="small faint" id="curHelp">Three-letter code such as USD, EUR, or GBP.</p></div>' +
      '<div class="field"><label for="setSoon">Remind me this many days before a due date</label>' +
      '<input id="setSoon" type="number" min="1" max="90" value="' + s.reminderSoonDays + '"></div>' +
      '<button type="button" class="primary-btn" data-action="save-settings">Save preferences</button></div>' +

      '<div class="card"><h3>Notifications</h3><p class="muted">Local reminders on this device ' +
      "for overdue and upcoming items. Nothing is sent to a server.</p>" +
      '<button type="button" class="ghost-btn" data-action="enable-notifications">Enable notifications</button>' +
      '<p class="small faint" id="notifStatus"></p></div>' +

      '<div class="card"><h3>Backup and restore</h3><p class="muted">Export one backup file with ' +
      "all pets, records, and photos. Import validates every record before replacing current data.</p>" +
      '<p class="btn-row">' +
      '<button type="button" class="primary-btn" data-action="export-backup">Export backup</button>' +
      '<button type="button" class="ghost-btn" data-action="import-backup">Import backup</button></p>' +
      '<input type="file" id="importFile" accept="application/json,.json" hidden aria-label="Choose backup file">' +
      '<p class="small faint">Export a backup before changing devices or reinstalling. ' +
      "Before an import, sample load, or delete-all, PetForge keeps one automatic " +
      "backup of the previous data on this device.</p>" +
      autoBackupHtml() + storageUsageHtml() + "</div>" +

      '<div class="card"><h3>Calendar export (free)</h3><p class="muted">Export scheduled ' +
      "appointments and vaccination due dates for every pet as one standard .ics file " +
      "for your calendar app, with reminders. Generated on this device; nothing is uploaded.</p>" +
      '<button type="button" class="primary-btn" data-action="export-ics-all">Export calendar (.ics)</button></div>' +

      '<div class="card"><h3>PetForge Pro ' + (pro ? '<span class="pro-badge">ACTIVE</span>' : "") + "</h3>" +
      '<p class="muted">The free version is complete for record keeping: up to ' + C.LIMITS.pets +
      " pets, vaccines, medicines, weight, feeding, appointments, health, documents, expenses, " +
      "reminders, search, backup, emergency summaries, vet record PDF, care plan " +
      "templates, record attachments, and calendar (.ics) export.</p>" +
      "<p class=\"muted\">Pro is planned to add multi-device sync, family sharing, " +
      "and priority support. The vet record PDF, care templates, attachments, and " +
      "calendar export are free in this version, with no paywall. " +
      "When Pro is available through official A.R.J channels, " +
      "activate it here with the license key you receive. No Pro checkout is configured; " +
      "this build contains no payment processing and never asks for card details. " +
      "To support A.R.J, use the coffee (donate) icon at the top of Settings " +
      "on phones, or in the side menu on larger screens — it opens the official " +
      "donate page. Only trust donation details there.</p>" +
      (pro ? '<p><span class="chip ok">Pro license active on this device</span></p>' +
        '<button type="button" class="ghost-btn" data-action="remove-license">Remove license from this device</button>'
        : '<div class="field"><label for="licenseKey">License key</label>' +
          '<input id="licenseKey" placeholder="PF-XXXX-XXXX-XXXX-XX" autocomplete="off" spellcheck="false"></div>' +
          '<button type="button" class="primary-btn" data-action="activate-license">Activate Pro</button>') +
      "</div>" +

      '<div class="card"><h3>Sample data</h3><p class="muted">Load two sample pets to explore. ' +
      "This replaces current data, so export a backup first if needed.</p>" +
      '<button type="button" class="ghost-btn" data-action="load-sample">Load sample pets</button></div>' +

      '<div class="card"><h3>Delete all data</h3><p class="muted">Permanently deletes every pet ' +
      "and record stored on this device. Export a backup first if you may need them.</p>" +
      '<button type="button" class="danger-btn" data-action="clear-data">Delete all data</button></div>' +
      "</div><br>" + disclaimerHtml() +
      '<p class="small faint">PetForge · FORGE · ' +
      "Proprietary A.R.J License. Works offline; data stays on this device.</p>";
  }

  function autoBackupHtml() {
    const backup = readAutoBackup();
    if (!backup) return "";
    const sum = C.stateSummary(backup.state);
    return '<p class="small muted">Automatic backup available: ' +
      esc(backup.label) + " · " + sum.petCount + " pet(s), " +
      sum.totalRecords + " record(s)" +
      (backup.savedAt ? " · " + esc(backup.savedAt.slice(0, 10)) : "") +
      '.</p><p><button type="button" class="ghost-btn" ' +
      'data-action="restore-auto-backup">Restore automatic backup</button></p>';
  }
  function storageUsageHtml() {
    let bytes = 0;
    try { bytes = (localStorage.getItem(STORE_KEY) || "").length; } catch (e) {}
    const sum = C.stateSummary(state);
    return '<p class="small faint">On-device storage in use: about ' +
      Math.max(1, Math.round(bytes / 1024)) + " KB · " + sum.photoCount +
      " photo(s) · limits: " + C.LIMITS.pets + " pets, " +
      C.LIMITS.recordsPerPet + " records per pet per type. " +
      "Export a backup before storage fills up.</p>";
  }

  /* ---------- render ---------- */
  const TITLES = {
    today: ["Today", "Doses, feedings, and what needs attention"],
    pets: ["Pets", "Every pet profile in one place"],
    reminders: ["Reminders", "Overdue, due today, and coming up"],
    search: ["Search", "Find any pet or record"],
    emergency: ["Emergency summary", "Share with a sitter or clinic"],
    guide: ["Guide", "How PetForge works"],
    settings: ["Settings", "Preferences, backup, and Pro"]
  };
  function render() {
    renderNav();
    const back = $("#backBtn");
    const add = $("#addBtn");
    let title, sub, html;
    if (route.view === "pet") {
      const pet = currentPet();
      title = pet ? pet.name : "Pets";
      sub = pet ? pet.species + (pet.breed ? " · " + pet.breed : "") : "";
      html = viewPet();
      back.hidden = false;
      add.textContent = "+ Add pet";
    } else {
      [title, sub] = TITLES[route.view] || TITLES.today;
      html = { today: viewToday, pets: viewPets, reminders: viewReminders,
        search: viewSearch, emergency: viewEmergency, guide: viewGuide,
        settings: viewSettings }[route.view]();
      back.hidden = route.view === "today";
      add.textContent = "+ Add pet";
    }
    $("#viewTitle").textContent = title;
    $("#viewSub").textContent = sub;
    const view = $("#view");
    view.innerHTML = html;
    view.classList.remove("view-enter");
    void view.offsetWidth; // restart the entrance animation
    view.classList.add("view-enter");
    const search = $("#searchInput");
    if (search) {
      search.addEventListener("input", () => {
        searchQuery = search.value;
        const pos = search.selectionStart;
        render();
        const again = $("#searchInput");
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      });
    }
  }

  /* ---------- modal forms ---------- */
  let modalStack = [];
  /* While any dialog is open the page behind it must not scroll or take
     focus/clicks; restore both when the last dialog closes. */
  function syncModalChrome() {
    const openNow = modalStack.length > 0;
    document.body.style.overflow = openNow ? "hidden" : "";
    const app = $("#app");
    if (app) {
      if (openNow) app.setAttribute("inert", "");
      else app.removeAttribute("inert");
    }
  }
  function closeModal(force) {
    const top = modalStack[modalStack.length - 1];
    if (!top) return true;
    if (!force && top.isDirty && top.isDirty()) {
      openConfirm("Discard changes?",
        "You have unsaved changes in this form. Discard them?",
        "Discard", () => { closeModal(true); closeModal(true); });
      return false;
    }
    modalStack.pop();
    syncModalChrome();
    if (!modalStack.length && pendingExternalRaw !== undefined) {
      const raw = pendingExternalRaw;
      later(() => applyExternal(raw), 0);
    }
    const reduce = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) top.el.remove();
    else {
      top.el.classList.add("closing");
      later(() => top.el.remove(), 190);
    }
    if (top.returnFocus && document.contains(top.returnFocus)) top.returnFocus.focus();
    return true;
  }
  function openModal(html, options) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="' +
      esc((options && options.label) || "Dialog") + '">' + html + "</div>";
    $("#modalRoot").appendChild(backdrop);
    const entry = { el: backdrop, isDirty: options && options.isDirty,
      returnFocus: document.activeElement };
    modalStack.push(entry);
    syncModalChrome();
    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) closeModal(false);
    });
    backdrop.addEventListener("keydown", (e) => {
      if (e.key === "Tab") { // keep focus inside the dialog
        const focusables = backdrop.querySelectorAll(
          "button,input,select,textarea,[tabindex]");
        const list = Array.from(focusables).filter((el) => !el.disabled && el.offsetParent !== null);
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    const firstField = backdrop.querySelector("input,select,textarea,button.primary-btn,button");
    if (firstField) later(() => firstField.focus(), 30);
    return backdrop;
  }
  function openConfirm(title, text, confirmLabel, onConfirm) {
    const el = openModal(
      '<div class="modal-head"><h2>' + esc(title) + "</h2>" +
      '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
      '<p class="muted confirm-text">' + esc(text) + "</p>" +
      '<div class="modal-actions"><button type="button" class="ghost-btn" data-close>Cancel</button>' +
      '<button type="button" class="primary-btn" data-confirm>' + esc(confirmLabel) +
      "</button></div>", { label: title });
    el.querySelector("[data-confirm]").addEventListener("click", () => {
      closeModal(true); onConfirm();
    });
    el.querySelectorAll("[data-close]").forEach((b) =>
      b.addEventListener("click", () => closeModal(true)));
  }

  function fieldHtml(field, value) {
    const id = "f-" + field.name;
    const label = '<label for="' + id + '">' + esc(field.label) +
      (field.required ? " *" : "") + "</label>";
    if (field.type === "checkbox") {
      return '<div class="check-field"><input type="checkbox" id="' + id +
        '" name="' + field.name + '"' + (value ? " checked" : "") + ">" +
        '<label class="m0" for="' + id + '">' + esc(field.label) + "</label></div>";
    }
    if (field.type === "select") {
      return '<div class="field">' + label + '<select id="' + id + '" name="' + field.name + '">' +
        field.options.map((o) => '<option value="' + esc(o) + '"' +
          (o === value ? " selected" : "") + ">" + esc(o) + "</option>").join("") +
        "</select></div>";
    }
    if (field.type === "textarea") {
      return '<div class="field">' + label + '<textarea id="' + id + '" name="' +
        field.name + '" maxlength="4000">' + esc(value || "") + "</textarea></div>";
    }
    if (field.type === "attachments") {
      return '<div class="field">' + label +
        '<input type="file" id="' + id + '" data-attachments-input multiple ' +
        'accept="image/png,image/jpeg,image/webp,image/gif">' +
        '<div class="attachment-list" data-attachment-list></div>' +
        '<p class="small faint">Up to ' + C.LIMITS.attachmentsPerRecord +
        ' scanned/photo attachments on this record (' +
        C.LIMITS.attachmentsPerPet + ' per pet). JPG, PNG, WebP, or GIF; ' +
        'reduced automatically to save storage and included in backups. ' +
        'JPEG attachments are embedded in the vet record PDF.</p></div>';
    }
    if (field.type === "photo") {
      return '<div class="field">' + label +
        '<input type="file" data-photo-input id="' + id + '" accept="image/png,image/jpeg,image/webp,image/gif">' +
        '<input type="hidden" name="' + field.name + '" value="">' +
        (value ? '<img class="photo-preview" data-photo-preview src="' + value + '" alt="">' : "") +
        '<p><button type="button" class="ghost-btn" data-remove-photo' +
        (value ? "" : " hidden") + '>Remove photo</button></p>' +
        '<p class="small faint">JPG, PNG, WebP, or GIF. Reduced automatically ' +
        'to save storage; animated GIFs keep the first frame.</p></div>';
    }
    const inputType = { date: "date", time: "time", number: "number",
      tel: "tel", text: "text" }[field.type] || "text";
    return '<div class="field">' + label + '<input type="' + inputType + '" id="' + id +
      '" name="' + field.name + '" value="' + esc(value == null ? "" : value) + '"' +
      (field.placeholder ? ' placeholder="' + esc(field.placeholder) + '"' : "") +
      (field.step ? ' step="' + field.step + '"' : "") +
      (field.min !== undefined ? ' min="' + field.min + '"' : "") +
      ' maxlength="' + (field.maxlength || 500) + '"></div>';
  }

  function openForm(config) {
    // config: {title, fields, values, saveLabel, onSave, onDelete}
    let dirty = false;
    let photoValue = config.values.photo || "";
    let photoPending = false; // a chosen photo is still being reduced
    let photoGeneration = 0; // stale reductions must not overwrite newer picks
    let attachmentsValue = (config.values.attachments || []).map((a) =>
      ({ id: a.id, name: a.name, photo: a.photo }));
    let attachmentPending = 0;
    const rows = [];
    for (let i = 0; i < config.fields.length; i++) {
      const f = config.fields[i];
      if (f.half && config.fields[i + 1] && config.fields[i + 1].half) {
        rows.push('<div class="field-row">' + fieldHtml(f, config.values[f.name]) +
          fieldHtml(config.fields[i + 1], config.values[config.fields[i + 1].name]) + "</div>");
        i++;
      } else rows.push(fieldHtml(f, config.values[f.name]));
    }
    const el = openModal(
      '<div class="modal-head"><h2>' + esc(config.title) + "</h2>" +
      '<button type="button" class="icon-btn" data-close aria-label="Close">✕ Close</button></div>' +
      '<div class="form-error" data-error hidden></div>' +
      "<form novalidate>" + rows.join("") +
      '<div class="modal-actions">' +
      (config.onDelete
        ? '<button type="button" class="danger-btn" data-delete>Delete</button>' : "") +
      '<button type="button" class="ghost-btn" data-close>Cancel</button>' +
      '<button type="submit" class="primary-btn">' + esc(config.saveLabel || "Save") +
      "</button></div></form>",
      { label: config.title, isDirty: () => dirty });
    const form = el.querySelector("form");
    form.addEventListener("input", () => { dirty = true; });
    el.querySelectorAll("[data-close]").forEach((b) =>
      b.addEventListener("click", () => closeModal(false)));
    const deleteBtn = el.querySelector("[data-delete]");
    if (deleteBtn) deleteBtn.addEventListener("click", () => {
      openConfirm("Delete this record?", "You can undo right after deleting.",
        "Delete", () => {
          // Close the confirm and the edit form beneath it: leaving the
          // form open would let Save write to the deleted record/pet.
          closeModal(true); closeModal(true); config.onDelete();
        });
    });
    const photoInput = form.querySelector('[data-photo-input]');
    const removePhotoBtn = form.querySelector("[data-remove-photo]");
    if (removePhotoBtn) removePhotoBtn.addEventListener("click", () => {
      photoGeneration++; photoPending = false;
      photoValue = ""; dirty = true;
      const preview = form.querySelector("[data-photo-preview]");
      if (preview) preview.remove();
      removePhotoBtn.hidden = true;
      if (photoInput) photoInput.value = "";
    });
    if (photoInput) {
      photoInput.addEventListener("change", () => {
        const file = photoInput.files && photoInput.files[0];
        if (!file) return;
        const generation = ++photoGeneration;
        photoPending = true; dirty = true;
        downscalePhoto(file, config.photoMaxDim || 640, (dataUrl, error) => {
          if (generation !== photoGeneration) return; // superseded pick
          photoPending = false;
          if (error) { showError(error); return; }
          photoValue = dataUrl; dirty = true;
          let preview = form.querySelector("[data-photo-preview]");
          if (!preview) {
            preview = document.createElement("img");
            preview.className = "photo-preview";
            preview.setAttribute("data-photo-preview", "");
            photoInput.after(preview);
          }
          preview.src = dataUrl;
          if (removePhotoBtn) removePhotoBtn.hidden = false;
        });
      });
    }
    const attachmentsInput = form.querySelector("[data-attachments-input]");
    const attachmentList = form.querySelector("[data-attachment-list]");
    function renderAttachments() {
      if (!attachmentList) return;
      attachmentList.innerHTML = attachmentsValue.map((a, i) =>
        '<div class="attachment-item">' +
        (a.photo ? '<img loading="lazy" decoding="async" src="' + a.photo +
          '" alt="" class="doc-thumb">' : '<span class="doc-icon" aria-hidden="true">⏳</span>') +
        '<span class="grow">' + esc(a.name) + (a.pending ? " (preparing…)" : "") +
        '</span><button type="button" class="ghost-btn" data-remove-attachment="' +
        i + '">Remove</button></div>').join("");
      attachmentList.querySelectorAll("[data-remove-attachment]").forEach((b) =>
        b.addEventListener("click", () => {
          const removed = attachmentsValue.splice(+b.dataset.removeAttachment, 1)[0];
          if (removed && removed.pending) attachmentPending--;
          dirty = true; renderAttachments();
        }));
    }
    renderAttachments();
    if (attachmentsInput) attachmentsInput.addEventListener("change", () => {
      const files = Array.from(attachmentsInput.files || []);
      attachmentsInput.value = "";
      if (!files.length) return;
      const room = C.LIMITS.attachmentsPerRecord - attachmentsValue.length;
      if (files.length > room) {
        showError("This record can hold at most " +
          C.LIMITS.attachmentsPerRecord + " attachments; remove one or " +
          "choose at most " + Math.max(0, room) + " more. Nothing was added.");
        return;
      }
      dirty = true;
      for (const file of files) {
        const entry = { id: C.uid("att"),
          name: String(file.name || "Attachment").slice(0, 60), photo: "",
          pending: true };
        attachmentsValue.push(entry);
        attachmentPending++;
        downscalePhoto(file, 1280, (dataUrl, error) => {
          if (!attachmentsValue.includes(entry)) return; // removed while preparing
          attachmentPending--;
          entry.pending = false;
          if (error) {
            attachmentsValue = attachmentsValue.filter((a) => a !== entry);
            showError(error + " (" + entry.name + ")");
          } else entry.photo = dataUrl;
          renderAttachments();
        });
      }
      renderAttachments();
    });
    function showError(message) {
      const box = el.querySelector("[data-error]");
      box.textContent = message; box.hidden = false;
      box.scrollIntoView({ block: "nearest" });
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (photoPending || attachmentPending > 0) {
        // Saving now would silently keep the old/no photo while the
        // chosen one is still being reduced.
        showError("A photo or attachment is still being prepared. Wait a moment, then save again.");
        return;
      }
      const values = {};
      for (const f of config.fields) {
        if (f.type === "photo") { values[f.name] = photoValue; continue; }
        if (f.type === "attachments") {
          const photos = attachmentsValue.filter((a) => a.photo).map((a) => a.photo);
          if (new Set(photos).size !== photos.length) {
            showError("The same attachment was added twice. Remove the duplicate, then save.");
            return;
          }
          values[f.name] = attachmentsValue.filter((a) => a.photo)
            .map((a) => ({ id: a.id, name: a.name, photo: a.photo }));
          continue;
        }
        const input = form.elements[f.name];
        if (!input) continue;
        values[f.name] = f.type === "checkbox" ? input.checked : input.value.trim();
        if (f.required && !values[f.name]) {
          showError(f.label + " is required."); input.focus(); return;
        }
        if (f.type === "date" && values[f.name] && !C.isDateStr(values[f.name])) {
          showError(f.label + " must be a valid date."); input.focus(); return;
        }
      }
      const error = config.onSave(values);
      if (error) { showError(error); return; }
      dirty = false;
      closeModal(true);
    });
  }
  // At most two photo decodes at once: rapid re-picks (including ones
  // already superseded) must not each hold a full-size bitmap in memory
  // at the same time.
  const photoDecodeGate = C.createConcurrencyLimiter(2);
  function downscalePhoto(file, maxDim, done) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      done("", "Choose a JPG, PNG, WebP, or GIF image."); return;
    }
    if (file.size > 20000000) { done("", "That image is too large."); return; }
    photoDecodeGate((release) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (!C.photoDimensionsOk(img.width, img.height)) {
        release();
        done("", "That image's dimensions are too large."); return;
      }
      // Shrink until the stored photo stays within a bounded budget, so a
      // few photos cannot silently exhaust on-device storage.
      let max = maxDim || 640, dataUrl = "";
      try {
      for (let attempt = 0; attempt < 6; attempt++) {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#14141d";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL("image/jpeg", attempt < 2 ? 0.82 : 0.68);
        if (dataUrl.length <= 420000) break;
        max = Math.round(max * 0.72);
      }
      } catch (e) {
        release(); done("", "That image could not be read."); return;
      }
      release();
      if (dataUrl.length > C.LIMITS.photoBytes) {
        done("", "That photo is still too large after reduction."); return;
      }
      done(dataUrl, "");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url); release();
      done("", "That image could not be read.");
    };
    img.src = url;
    });
  }
  function parseTimes(text) {
    return String(text || "").split(/[,\s]+/).filter(Boolean);
  }

  /* ---------- pet form ---------- */
  function openPetForm(pet) {
    const isNew = !pet;
    const values = pet ? Object.assign({}, pet) : {
      name: "", species: "Dog", breed: "", sex: "Unknown", birthDate: "",
      adoptionDate: "", color: "", microchip: "", neutered: false, photo: "",
      vetName: "", vetPhone: "", emergencyContact: "", notes: ""
    };
    openForm({
      title: isNew ? "Add pet" : "Edit " + pet.name,
      saveLabel: isNew ? "Add pet" : "Save profile",
      values,
      fields: [
        { name: "name", label: "Name", required: true, maxlength: 80, placeholder: "e.g. Milo" },
        { name: "photo", label: "Photo", type: "photo" },
        { name: "species", label: "Species", type: "select", options: C.SPECIES, half: true },
        { name: "breed", label: "Breed", maxlength: 120, half: true },
        { name: "sex", label: "Sex", type: "select", options: ["Female", "Male", "Unknown"], half: true },
        { name: "color", label: "Color / markings", maxlength: 60, half: true },
        { name: "birthDate", label: "Birth date", type: "date", half: true },
        { name: "adoptionDate", label: "Adoption date", type: "date", half: true },
        { name: "microchip", label: "Microchip number", maxlength: 40, half: true },
        { name: "neutered", label: "Neutered / spayed", type: "checkbox", half: true },
        { name: "vetName", label: "Veterinarian / clinic", maxlength: 120, half: true },
        { name: "vetPhone", label: "Vet phone", type: "tel", maxlength: 40, half: true },
        { name: "emergencyContact", label: "Emergency contact", maxlength: 200 },
        { name: "notes", label: "Notes", type: "textarea" }
      ],
      onSave: (v) => {
        if (v.birthDate && v.birthDate > C.todayStr())
          return "Birth date cannot be in the future.";
        if (v.birthDate && v.adoptionDate && v.adoptionDate < v.birthDate)
          return "Adoption date cannot be before the birth date.";
        if (isNew) {
          if (state.pets.length >= C.LIMITS.pets)
            return "PetForge keeps up to " + C.LIMITS.pets +
              " pets on this device. Export a backup before removing one.";
          const created = C.sanitizePet(Object.assign({}, v, { id: C.uid("pet") }));
          if (!created) return "Please enter a name.";
          const budgetError = exportBudgetError(
            C.byteLength(JSON.stringify(created)));
          if (budgetError) return budgetError;
          state.pets.push(created);
          const savedNew = save();
          if (savedNew) { toast(created.name + " added 🐾"); go("pet", created.id, "overview"); }
          else if (lastSaveFailure === "conflict")
            // Keep the form open so the typed values are not lost;
            // saving again adds the pet to the reloaded data.
            return "Data changed in another tab and was reloaded here. " +
              "Your entries are still in this form; save again to add " +
              "the pet to the newer data.";
          else go("pet", created.id, "overview");
        } else {
          // Re-resolve against current state: another tab may have
          // reloaded data while this form was open, leaving `pet`
          // pointing at a stale object no longer in state.
          const livePet = petById(pet.id);
          if (!livePet)
            return "This pet no longer exists, so nothing was saved.";
          const merged = C.sanitizePet(Object.assign({}, livePet, v));
          if (!merged) return "Please enter a name.";
          const budgetError = exportBudgetError(
            C.byteLength(JSON.stringify(merged)) -
            C.byteLength(JSON.stringify(livePet)));
          if (budgetError) return budgetError;
          state.pets[state.pets.indexOf(livePet)] = merged;
          const savedProfile = save(); render();
          if (savedProfile) toast("Profile saved.");
          else if (lastSaveFailure === "conflict")
            return "Data changed in another tab and was reloaded here. " +
              "Your entries are still in this form; save again to " +
              "apply them to the newer data.";
        }
        return "";
      },
      onDelete: isNew ? null : () => {
        const snapshot = snapshotState();
        state.pets = state.pets.filter((p) => p.id !== pet.id);
        const savedDelete = save(); go("pets", null);
        toastUndoOrWarn(savedDelete, pet.name + " deleted.", snapshot);
      }
    });
  }

  /* ---------- record forms ---------- */
  function recordSchemas(pet) {
    const unit = state.settings.weightUnit;
    return {
      vaccines: { label: "vaccination", fields: [
        { name: "name", label: "Vaccine name", required: true, maxlength: 120, placeholder: "e.g. Rabies" },
        { name: "dateGiven", label: "Date given", type: "date", half: true },
        { name: "nextDue", label: "Next due date", type: "date", half: true },
        { name: "clinic", label: "Clinic", maxlength: 120, half: true },
        { name: "batch", label: "Batch number", maxlength: 60, half: true },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      medicines: { label: "medicine", fields: [
        { name: "name", label: "Medicine name", required: true, maxlength: 120 },
        { name: "dose", label: "Dose", maxlength: 60, placeholder: "e.g. 1 tablet, 2.5 ml", half: true },
        { name: "times", label: "Times (comma separated)", maxlength: 80, placeholder: "08:00, 20:00", half: true },
        { name: "everyDays", label: "Repeat every (days)", type: "number", min: 1, step: 1, half: true },
        { name: "stock", label: "Doses remaining in stock", type: "number", min: 0, step: 1, half: true },
        { name: "startDate", label: "Start date", type: "date", half: true },
        { name: "endDate", label: "End date (optional)", type: "date", half: true },
        { name: "active", label: "Active schedule", type: "checkbox" },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      weights: { label: "weigh-in", fields: [
        { name: "date", label: "Date", type: "date", required: true, half: true },
        { name: "weightValue", label: "Weight (" + unit + ")", type: "number",
          min: 0, step: "any", required: true, half: true },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      feedings: { label: "feeding plan", fields: [
        { name: "food", label: "Food", required: true, maxlength: 120, placeholder: "e.g. Dry food, lamb recipe" },
        { name: "amount", label: "Amount per meal", maxlength: 60, placeholder: "e.g. 180 g", half: true },
        { name: "times", label: "Meal times (comma separated)", maxlength: 80, placeholder: "07:30, 18:30", half: true },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      appointments: { label: "appointment", fields: [
        { name: "title", label: "Title", required: true, maxlength: 120, placeholder: "e.g. Annual health check" },
        { name: "date", label: "Date", type: "date", required: true, half: true },
        { name: "time", label: "Time", type: "time", half: true },
        { name: "clinic", label: "Clinic", maxlength: 120, half: true },
        { name: "status", label: "Status", type: "select",
          options: ["scheduled", "done", "cancelled"], half: true },
        { name: "repeatDays", label: "Repeat every (days, 0 = once)",
          type: "number", min: 0, max: 730, step: 1, half: true },
        { name: "reason", label: "Reason", maxlength: 300 },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      conditions: { label: "allergy / condition", fields: [
        { name: "name", label: "Name", required: true, maxlength: 120, placeholder: "e.g. Chicken protein" },
        { name: "type", label: "Type", type: "select", options: ["allergy", "condition"], half: true },
        { name: "severity", label: "Severity", type: "select",
          options: ["mild", "moderate", "severe"], half: true },
        { name: "since", label: "Known since", type: "date" },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      documents: { label: "document", fields: [
        { name: "title", label: "Title", required: true, maxlength: 120 },
        { name: "type", label: "Type", maxlength: 60, placeholder: "Certificate, Insurance, Lab result…", half: true },
        { name: "date", label: "Date", type: "date", half: true },
        { name: "notes", label: "Notes", type: "textarea" } ] },
      expenses: { label: "expense", fields: [
        { name: "date", label: "Date", type: "date", required: true, half: true },
        { name: "amount", label: "Amount (" + state.settings.currency + ")",
          type: "number", min: 0, step: "any", required: true, half: true },
        { name: "category", label: "Category", type: "select", options: C.EXPENSE_CATEGORIES },
        { name: "description", label: "Description", maxlength: 300 },
        { name: "notes", label: "Notes", type: "textarea" } ] }
    };
  }
  function openRecordForm(pet, kind, record) {
    const schema = recordSchemas(pet)[kind];
    const isNew = !record;
    const today = C.todayStr();
    const values = Object.assign({
      date: today, dateGiven: "", startDate: today, times: "08:00",
      everyDays: 1, active: true, status: "scheduled", repeatDays: 0, type: "allergy",
      severity: "moderate", category: "Veterinary", photo: "", attachments: []
    }, record || {});
    if (record && Array.isArray(record.times)) values.times = record.times.join(", ");
    if (kind === "weights" && record)
      values.weightValue = state.settings.weightUnit === "lb"
        ? Math.round(C.kgToLb(record.kg) * 100) / 100 : record.kg;
    openForm({
      title: (isNew ? "Add " : "Edit ") + schema.label + " · " + pet.name,
      saveLabel: isNew ? "Add" : "Save",
      values, fields: schema.fields.concat([
        { name: "attachments", label: "Scanned / photo attachments (optional)",
          type: "attachments" }]),
      onSave: (v) => {
        if (isNew && pet[kind].length >= C.LIMITS.recordsPerPet)
          return "This pet already has the maximum " + C.LIMITS.recordsPerPet +
            " records of this type. Export a backup before removing old ones.";
        if (kind === "vaccines" && v.dateGiven && v.nextDue && v.nextDue < v.dateGiven)
          return "Next due date cannot be before the date given.";
        if (kind === "medicines") {
          if (v.endDate && v.startDate && v.endDate < v.startDate)
            return "End date cannot be before the start date.";
          const every = Number(v.everyDays);
          if (!Number.isInteger(every) || every < 1 || every > 365)
            return "Repeat interval must be a whole number of days, 1 to 365.";
          if (v.stock !== "" && (!Number.isInteger(Number(v.stock)) || Number(v.stock) < 0))
            return "Doses remaining must be a whole number, zero or more.";
        }
        if (kind === "appointments") {
          const rep = Number(v.repeatDays);
          if (!Number.isInteger(rep) || rep < 0 || rep > 730)
            return "Repeat interval must be a whole number of days, 0 to 730.";
        }
        if (kind === "weights" && v.date > C.todayStr())
          return "Weigh-in date cannot be in the future.";
        if (kind === "conditions" && v.since && v.since > C.todayStr())
          return "Known-since date cannot be in the future.";
        const data = Object.assign({}, record || {}, v);
        if (kind === "medicines" || kind === "feedings") {
          data.times = parseTimes(v.times);
          if (kind === "medicines" && !data.times.some((t) => C.isTimeStr(t)))
            return "Enter at least one dose time such as 08:00.";
          if (data.times.some((t) => !C.isTimeStr(t)))
            return "Times must look like 08:00, 20:00.";
          if (data.times.length > 8)
            return "Enter at most 8 times per day.";
          if (new Set(data.times).size !== data.times.length)
            return "Each time may be entered only once.";
        }
        if (kind === "weights") {
          const value = parseFloat(v.weightValue);
          if (!Number.isFinite(value) || value <= 0)
            return "Enter a weight greater than zero.";
          // Saving an unchanged lb value must not drift the stored kg.
          data.kg = record && value === values.weightValue ? record.kg
            : state.settings.weightUnit === "lb" ? C.lbToKg(value) : value;
          if (data.kg > 2000) return "Enter a weight of 2000 kg or less.";
          delete data.weightValue;
        }
        if (kind === "expenses") {
          data.amount = parseFloat(v.amount);
          if (!Number.isFinite(data.amount) || data.amount < 0 || data.amount > 100000000)
            return "Enter an amount between zero and 100,000,000.";
        }
        if (isNew) data.id = C.uid(kind.slice(0, 4));
        // Re-resolve the pet against current state: another tab may
        // have reloaded data while this form was open, and writing to
        // the stale pet object would lose the record silently.
        const livePet = petById(pet.id);
        if (!livePet)
          return "This pet no longer exists, so nothing was saved.";
        if (isNew && livePet[kind].length >= C.LIMITS.recordsPerPet)
          return "This pet already has the maximum " + C.LIMITS.recordsPerPet +
            " records of this type. Export a backup before removing old ones.";
        // Sanitize the record alone: probing through the whole pet let
        // the per-pet attachment budget trim this record's attachments
        // on a routine edit when earlier kinds filled the budget.
        const clean = C.sanitizeRecord(kind, data);
        if (!clean) return "Some values are not valid. Please check the form.";
        const liveRecord = isNew ? null
          : livePet[kind].find((r) => r.id === record.id);
        if (!isNew && !liveRecord)
          return "This record no longer exists, so nothing was saved.";
        const attTotal = C.attachmentCount(livePet) -
          (liveRecord && liveRecord.attachments ? liveRecord.attachments.length : 0) +
          clean.attachments.length;
        if (attTotal > C.LIMITS.attachmentsPerPet)
          return "This pet already has the maximum " +
            C.LIMITS.attachmentsPerPet + " attachments. Remove an old " +
            "attachment first; nothing was saved.";
        const budgetError = exportBudgetError(
          C.byteLength(JSON.stringify(clean)) -
          (liveRecord ? C.byteLength(JSON.stringify(liveRecord)) : 0));
        if (budgetError) return budgetError;
        if (isNew) livePet[kind].push(clean);
        else livePet[kind][livePet[kind].indexOf(liveRecord)] = clean;
        let nextAppt = null, nextWarning = "";
        if (kind === "appointments" && !isNew && liveRecord &&
            liveRecord.status === "scheduled" && clean.status === "done" &&
            clean.repeatDays > 0) {
          if (livePet.appointments.length >= C.LIMITS.recordsPerPet)
            nextWarning = " Next occurrence was NOT scheduled: this pet " +
              "already has the maximum " + C.LIMITS.recordsPerPet +
              " appointments. Remove old ones, then add it manually.";
          else {
            nextAppt = C.nextRecurringAppointment(clean, C.todayStr());
            if (nextAppt && C.attachmentCount(livePet) +
                nextAppt.attachments.length > C.LIMITS.attachmentsPerPet) {
              nextAppt.attachments = [];
              nextWarning = " Its attachments were not copied: this pet " +
                "is at the " + C.LIMITS.attachmentsPerPet +
                "-attachment limit.";
            }
            if (nextAppt) livePet.appointments.push(nextAppt);
          }
        }
        const savedRecord = save(); render();
        if (savedRecord) toast((nextAppt
          ? "Saved. Next reminder scheduled for " + nextAppt.date + "."
          : "Saved.") + nextWarning);
        else if (lastSaveFailure === "conflict")
          return "Data changed in another tab and was reloaded here. " +
            "Your entries are still in this form; save again to " +
            "apply them to the newer data.";
        return "";
      },
      onDelete: isNew ? null : () => {
        const snapshot = snapshotState();
        const livePet = petById(pet.id);
        if (livePet)
          livePet[kind] = livePet[kind].filter((r) => r.id !== record.id);
        const savedDelete = save(); render();
        toastUndoOrWarn(savedDelete, "Record deleted.", snapshot);
      }
    });
  }

  /* ---------- downloads / backup ---------- */
  /* Android WebView has no blob-download handling, so a blob a[download]
     export there silently saves nothing. Route by platform instead:
     native save bridge (system save dialog, result via __petforgeSaved),
     Capacitor Filesystem + Share with files:[uri], and only then the
     browser/desktop blob download. The success message is shown only
     after the file is really written or shared; cancel and failure say
     so plainly. In a native shell without a save bridge the export is
     refused honestly instead of pretending it worked. */
  let exportBusy = false;
  let lastSharedTemp = ""; // completed share kept until the next export
  let pendingExportMessage = "";
  let pendingExportDone = null;
  let staleExportCallbacks = 0; // timed-out exports whose callback may still arrive
  window.__petforgeSaved = function (ok) {
    if (staleExportCallbacks > 0) {
      // A late callback for an export that already timed out must not
      // be mistaken for the result of a newer export.
      staleExportCallbacks--;
      if (!exportBusy) {
        toast(ok ? "The earlier export finished saving."
          : "The earlier export was not saved (cancelled or write failed).");
      } else {
        // Ambiguous: this may be the timed-out export's late callback
        // or the current export's result. Never stay busy forever:
        // unblock and say the result is unknown.
        exportBusy = false; pendingExportMessage = "";
        pendingExportDone = null;
        toast("Export result unknown: check whether the file was " +
          "saved before exporting again.");
      }
      return;
    }
    if (!exportBusy) return; // stray callback: never claim a save
    exportBusy = false;
    const done = pendingExportDone;
    pendingExportDone = null;
    if (ok) {
      toast(pendingExportMessage || "File saved.");
      if (done) done();
    } else toast("File was not saved (cancelled or write failed).");
    pendingExportMessage = "";
  };
  function download(filename, text, type, successMessage, onComplete, options) {
    const isBase64 = !!(options && options.base64);
    const mime = type || "application/json";
    const done = successMessage || "File saved.";
    if (exportBusy) { toast("Finish the current export first."); return; }
    if (isBase64 && (typeof text !== "string" || text.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(text))) {
      // Corrupt base64 (e.g. padding mid-string) would be truncated
      // by the Android decoder while still reporting success.
      toast("Export failed: the file could not be encoded, so " +
        "nothing was saved.");
      return;
    }
    const bridge = (window.PetForgeNative && window.PetForgeNative.saveText)
      ? window.PetForgeNative
      : (window.ArjoNativeSave && window.ArjoNativeSave.saveText)
        ? window.ArjoNativeSave : null;
    if (bridge && isBase64 && !bridge.saveBase64) {
      // A text-only save bridge would corrupt a binary PDF; refuse
      // honestly instead of writing a broken file.
      toast("PDF export is unavailable in this build, so no file was saved.");
      return;
    }
    if (bridge) {
      exportBusy = true;
      pendingExportMessage = done;
      pendingExportDone = onComplete || null;
      try {
        if (isBase64) bridge.saveBase64(filename, mime, text);
        else bridge.saveText(filename, mime, text);
        // Safety net: never stay busy forever if a shell drops the
        // callback, but say the result is unknown instead of
        // silently clearing it, and swallow its late callback.
        later(() => {
          if (!exportBusy) return;
          exportBusy = false;
          pendingExportMessage = "";
          pendingExportDone = null;
          staleExportCallbacks++;
          toast("Export result unknown: PetForge did not hear back. " +
            "Check whether the file was saved before exporting again.");
        }, 300000);
        toast("Choose where to save " + filename);
      } catch (e) {
        exportBusy = false; pendingExportMessage = "";
        pendingExportDone = null;
        toast("Export failed. Please try again.");
      }
      return;
    }
    const cap = window.Capacitor;
    const plugins = cap && cap.Plugins;
    const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
    if (isNative && plugins && plugins.Filesystem && plugins.Share) {
      exportBusy = true;
      const fs = plugins.Filesystem, share = plugins.Share;
      let shareCompleted = false;
      if (lastSharedTemp && lastSharedTemp !== filename) {
        fs.deleteFile({ path: lastSharedTemp, directory: "CACHE" })
          .catch(() => {});
        lastSharedTemp = "";
      }
      let capSettled = false;
      const capTimeout = later(() => {
        if (capSettled) return;
        capSettled = true;
        exportBusy = false;
        toast("Export result unknown: PetForge did not hear back. " +
          "Check whether the file was saved before exporting again.");
      }, 300000);
      fs.writeFile(isBase64
          ? { path: filename, data: text, directory: "CACHE" }
          : { path: filename, data: text, directory: "CACHE",
              encoding: "utf8" })
        .then((written) => capSettled ? null
          : share.share({ title: filename, files: [written.uri] }))
        .then((result) => {
          if (capSettled || !result) return; // timed out already
          if (result.completed === false) {
            toast("Share cancelled. No file was saved; the temporary " +
              "copy is being removed.");
            return;
          }
          // A completed share means the receiving app took the file;
          // PetForge cannot verify where it finally stored it, so do
          // not claim more than that.
          shareCompleted = true;
          lastSharedTemp = filename;
          toast(done === "Backup exported."
            ? "Backup shared. Keep the shared file somewhere safe."
            : done.replace(" saved.", " shared."));
          if (onComplete) onComplete();
        })
        .catch((e) => {
          if (capSettled) return; // timed out already
          const msg = String((e && e.message) || e || "");
          toast(/cancel/i.test(msg)
            ? "Share cancelled. No file was saved; the temporary " +
              "copy is being removed."
            : "Export failed. Please try again.");
        })
        .finally(() => {
          if (capSettled) return; // timeout already unblocked
          capSettled = true;
          clearTimeout(capTimeout);
          exportBusy = false;
          // Cancel/failure: remove the temporary copy. A completed
          // share keeps it until the next export, because the
          // receiving app may read the file after the share sheet
          // closes; deleting it here could break that read.
          if (!shareCompleted)
            fs.deleteFile({ path: filename, directory: "CACHE" })
              .catch(() => {});
        });
      return;
    }
    if (isNative || window.ArjNative) {
      // Native shell without a save path: a blob download would vanish.
      toast("Export is unavailable in this build, so no file was saved.");
      return;
    }
    let blob;
    if (isBase64) {
      const bin = atob(text);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 32768) {
        const chunk = bin.slice(i, i + 32768);
        for (let j = 0; j < chunk.length; j++) bytes[i + j] = chunk.charCodeAt(j);
      }
      blob = new Blob([bytes], { type: mime });
    } else blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    later(() => URL.revokeObjectURL(url), 60000);
    // A blob download gives no completion signal and the user may
    // cancel the save dialog, so never claim the file was saved.
    toast("Download started for " + filename +
      ". If you cancel the save dialog, no file is saved.");
  }

  /* ---------- notifications (local only) ---------- */
  let nativeScheduleTimer = null;
  function scheduleNativeReminders(requestPermission) {
    try {
      const cap = window.Capacitor;
      const plugin = cap && cap.Plugins && cap.Plugins.LocalNotifications;
      if (!plugin) return;
      if (nativeScheduleTimer) clearTimeout(nativeScheduleTimer);
      nativeScheduleTimer = later(() => {
        const reminders = C.collectReminders(state, C.todayStr())
          .filter((r) => r.days >= 0).slice(0, 30);
        const permission = requestPermission
          ? plugin.requestPermissions()
          : (plugin.checkPermissions ? plugin.checkPermissions()
             : Promise.resolve({ display: "denied" }));
        permission.then((perm) => {
          if (perm.display !== "granted") return;
          // Cancel every id we may ever have used, so stale reminders for
          // deleted or rescheduled records cannot fire later.
          const allIds = Array.from({ length: 30 }, (_, i) => ({ id: 1000 + i }));
          return plugin.cancel({ notifications: allIds }).catch(() => {})
            .then(() => plugin.schedule({ notifications: reminders.map((r, i) => {
              // Warn the day before at 09:00 local time when possible,
              // otherwise on the due date at its time (or 09:00).
              const dayBefore = new Date(C.addDays(r.date, -1) + "T09:00:00");
              const dueAt = new Date(r.date + "T" + (r.time || "09:00") + ":00");
              const when = dayBefore > new Date() ? dayBefore : dueAt;
              return { id: 1000 + i, title: "PetForge: " + r.petName,
                body: r.title + " — " + r.label, schedule: { at: when } };
            }).filter((n) => n.schedule.at > new Date()) }));
        }).catch(() => {});
      }, 250);
    } catch (e) { /* native bridge unavailable; in-app reminders still work */ }
  }
  function notifyNow(title, body) {
    try {
      if (window.petforgeDesktop && window.petforgeDesktop.notify) {
        window.petforgeDesktop.notify(title, body); return true;
      }
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body, icon: "icon-192.png" }); return true;
      }
    } catch (e) { /* fall through */ }
    return false;
  }

  function settingsFormDirty() {
    if (route.view !== "settings") return false;
    const u = $("#setUnit"), c = $("#setCurrency"), soon = $("#setSoon");
    if (!u || !c || !soon) return false;
    return u.value !== state.settings.weightUnit ||
      c.value.trim().toUpperCase() !== String(state.settings.currency).toUpperCase() ||
      String(parseInt(soon.value, 10)) !== String(state.settings.reminderSoonDays);
  }

  /* ---------- actions ---------- */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const pet = btn.dataset.pet ? petById(btn.dataset.pet) : currentPet();
    if (action === "nav") {
      if (route.view === "settings" && btn.dataset.view !== "settings" &&
          settingsFormDirty())
        openConfirm("Discard unsaved changes?",
          "Your preference changes have not been saved. Discard them, " +
          "or keep editing?", "Discard changes",
          () => go(btn.dataset.view));
      else go(btn.dataset.view);
    }
    else if (action === "open-pet" && pet) go("pet", pet.id, "overview");
    else if (action === "switch-pet" && pet) {
      route.petId = pet.id; render();
    }
    else if (action === "tab") { route.tab = btn.dataset.tab; render(); }
    else if (action === "add-pet") openPetForm(null);
    else if (action === "edit-pet" && pet) openPetForm(pet);
    else if (action === "add-record" && pet) openRecordForm(pet, btn.dataset.kind, null);
    else if (action === "edit-record" && pet) {
      const record = pet[btn.dataset.kind].find((r) => r.id === btn.dataset.record);
      if (record) openRecordForm(pet, btn.dataset.kind, record);
    }
    else if (action === "dose-cycle" && pet) {
      const med = pet.medicines.find((m) => m.id === btn.dataset.med);
      if (!med) return;
      const today = C.todayStr();
      const current = C.doseStatus(med, today, btn.dataset.time);
      const next = current === "" ? "given" : current === "given" ? "missed" :
        current === "missed" ? "skipped" : "";
      btn.classList.add("success-pop");
      C.setDose(med, today, btn.dataset.time, next);
      // Stock follows the transition, so cycling Given -> Missed -> Given
      // cannot drain stock more than once for the same dose.
      if (typeof med.stock === "number") {
        if (next === "given" && current !== "given")
          med.stock = Math.max(0, med.stock - 1);
        else if (current === "given" && next !== "given")
          med.stock = med.stock + 1;
      }
      const savedDose = save(); render();
      if (savedDose)
        toast(next ? med.name + " marked " + next + "." : "Dose cleared.");
    }
    else if (action === "feed-toggle" && pet) {
      const feed = pet.feedings.find((f) => f.id === btn.dataset.feed);
      if (!feed) return;
      const today = C.todayStr();
      const exists = feed.log.some((x) => x.date === today && x.time === btn.dataset.time);
      feed.log = exists
        ? feed.log.filter((x) => !(x.date === today && x.time === btn.dataset.time))
        : feed.log.concat([{ date: today, time: btn.dataset.time }])
            .slice(-C.LIMITS.doseLogPerMed);
      btn.classList.add("success-pop");
      const savedFeed = save(); render();
      if (savedFeed) toast(exists ? "Feeding unmarked." : pet.name + " fed 🐾");
    }
    else if (action === "load-sample") {
      const load = () => {
        const snapshot = snapshotState();
        const backedUp = writeAutoBackup("data before sample pets");
        state = keepDeviceLicense(C.sampleState(C.todayStr()));
        route.petId = state.pets[0] ? state.pets[0].id : null;
        const savedSample = save(); go("today");
        toastUndoOrWarn(savedSample, "Sample pets loaded." +
          (backedUp ? "" : " Automatic backup could not be stored; " +
            "undo is still available now."), snapshot);
      };
      if (state.pets.length)
        openConfirm("Load sample pets?",
          "This replaces your current pets and records. Export a backup first if needed.",
          "Replace with samples", load);
      else load();
    }
    else if (action === "restore-auto-backup") {
      const backup = readAutoBackup();
      if (!backup) { toast("No automatic backup is available."); return; }
      const sum = C.stateSummary(backup.state);
      openConfirm("Restore automatic backup?",
        "Restore " + sum.petCount + " pet(s) and " + sum.totalRecords +
        " record(s) from the automatic backup (" + backup.label + ")?\n" +
        "Current data becomes the new automatic backup, so this can be reversed.",
        "Restore backup", () => {
          const snapshot = snapshotState();
          let previousAutoRaw = null;
          try { previousAutoRaw = localStorage.getItem(AUTO_BACKUP_KEY); }
          catch (e) { /* best effort */ }
          const backedUp = writeAutoBackup(
            "data before restoring automatic backup");
          state = keepDeviceLicense(backup.state);
          route.petId = state.pets[0] ? state.pets[0].id : null;
          const savedRestore = save(); go("today");
          if (!savedRestore && previousAutoRaw) {
            // The restore did not reach storage, so put the automatic
            // backup back instead of leaving it overwritten.
            try { localStorage.setItem(AUTO_BACKUP_KEY, previousAutoRaw); }
            catch (e) { /* in-memory Undo below still applies */ }
          }
          toastUndoOrWarn(savedRestore, "Automatic backup restored." +
            (backedUp ? "" : " Current data could not be kept as the " +
              "new automatic backup; undo is still available now."),
            snapshot);
        });
    }
    else if (action === "export-backup") {
      exportBackupFile();
    }
    else if (action === "import-backup") {
      const input = $("#importFile");
      if (input) input.click();
    }
    else if (action === "export-pdf" && pet) {
      const totalRecords = C.RECORD_KINDS.reduce(
        (n, kind) => n + pet[kind].length, 0);
      if (totalRecords > 8000) {
        toast("This pet has over 8,000 records, so a PDF would be too " +
          "large to build reliably on this device. Export a backup " +
          "instead, or remove old records first. No file was saved.");
        return;
      }
      try {
        const pdf = C.buildVetPdf(pet, { today: C.todayStr(),
          settings: state.settings });
        const slug = pet.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "pet";
        download("petforge-vet-record-" + slug + ".pdf", pdf.base64,
          "application/pdf",
          "Vet record PDF saved." +
          (pdf.replacedChars ? " Some characters could not be shown in " +
            "the PDF font and were replaced; the exact text remains in " +
            "PetForge and in backups." : "") +
          (pdf.skippedImages ? " " + pdf.skippedImages +
            " attachment(s) are listed in the PDF but not embedded." : ""),
          null, { base64: true });
      } catch (err) {
        toast("The PDF could not be created, so no file was saved.");
      }
    }
    else if ((action === "export-ics" && pet) || action === "export-ics-all") {
      const pets = action === "export-ics-all" ? state.pets : [pet];
      const ics = C.buildIcs(pets, {});
      if (!ics.count) {
        toast("No scheduled appointments or vaccination due dates to export yet.");
        return;
      }
      const slug = action === "export-ics-all" ? "all-pets"
        : pet.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "pet";
      download("petforge-calendar-" + slug + ".ics", ics.text,
        "text/calendar", "Calendar file saved." +
        (ics.truncated ? " " + ics.truncated +
          " older event(s) were left out to keep the file usable." : ""));
    }
    else if ((action === "template-add" || action === "template-add-all") && pet) {
      const livePet = petById(pet.id);
      if (!livePet) return;
      const ids = action === "template-add-all"
        ? C.careTemplates(livePet, C.todayStr()).filter((t) => !t.planned)
            .map((t) => t.id)
        : [btn.dataset.template];
      const snapshot = snapshotState();
      let added = 0;
      for (const id of ids) {
        const rec = C.buildTemplateAppointment(livePet, id, C.todayStr());
        if (rec) { livePet.appointments.push(rec); added++; }
      }
      if (!added) { toast("That reminder is already planned."); return; }
      const savedTpl = save(); render();
      toastUndoOrWarn(savedTpl, added + " care reminder(s) added. " +
        "Confirm timing with your veterinarian.", snapshot);
    }
    else if (action === "emergency-copy" && pet) {
      const text = C.emergencySummary(pet, C.todayStr());
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => toast("Emergency summary copied."))
          .catch(() => toast("Copy failed; use Download instead."));
      } else toast("Copy is unavailable here; use Download instead.");
    }
    else if (action === "emergency-download" && pet) {
      const slug = pet.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "pet";
      download("petforge-emergency-" + slug + ".txt",
        C.emergencySummary(pet, C.todayStr()), "text/plain",
        "Emergency summary saved.");
    }
    else if (action === "emergency-print") window.print();
    else if (action === "save-settings") {
      const unit = $("#setUnit").value;
      const currency = $("#setCurrency").value.trim().toUpperCase();
      const soon = parseInt($("#setSoon").value, 10);
      if (!/^[A-Z]{3}$/.test(currency)) { toast("Currency must be a 3-letter code."); return; }
      state.settings.weightUnit = unit === "lb" ? "lb" : "kg";
      state.settings.currency = currency;
      state.settings.reminderSoonDays =
        Number.isFinite(soon) ? Math.min(90, Math.max(1, soon)) : 14;
      const savedPrefs = save(); render();
      if (savedPrefs) toast("Preferences saved.");
    }
    else if (action === "enable-notifications") {
      const status = $("#notifStatus");
      const capPlugin = window.Capacitor && window.Capacitor.Plugins &&
        window.Capacitor.Plugins.LocalNotifications;
      if (capPlugin && capPlugin.requestPermissions) {
        capPlugin.requestPermissions().then((perm) => {
          if (perm && perm.display === "granted") {
            if (status) status.textContent =
              "Notifications are on. Reminders stay on this device.";
            scheduleNativeReminders(false);
          } else if (status) status.textContent =
            "Notifications were not allowed. In-app reminders still work.";
        }).catch(() => {
          if (status) status.textContent =
            "Notifications could not be enabled. In-app reminders still work.";
        });
      } else if (window.petforgeDesktop) {
        notifyNow("PetForge", "Notifications are on. Reminders stay on this device.");
        if (status) status.textContent = "Desktop notifications are on.";
      } else if ("Notification" in window) {
        scheduleNativeReminders(true);
        Notification.requestPermission().then((perm) => {
          if (status) status.textContent = perm === "granted"
            ? "Notifications are on. Reminders stay on this device."
            : "Notifications were not allowed. In-app reminders still work.";
          if (perm === "granted")
            notifyNow("PetForge", "Notifications are on. Reminders stay on this device.");
        }).catch(() => { if (status) status.textContent = "Notifications are unavailable here."; });
      } else if (status) {
        status.textContent = "Notifications are unavailable here. In-app reminders still work.";
      }
    }
    else if (action === "activate-license") {
      const key = $("#licenseKey").value.trim().toUpperCase();
      if (!C.validateLicenseKey(key)) {
        toast("That license key is not valid. Check it and try again.");
        return;
      }
      state.settings.licenseKey = key;
      state.settings.proUnlocked = true;
      const savedPro = save(); render();
      if (savedPro) toast("PetForge Pro activated. Thank you.");
    }
    else if (action === "remove-license") {
      state.settings.licenseKey = "";
      state.settings.proUnlocked = false;
      const savedLicense = save(); render();
      if (savedLicense) toast("License removed from this device.");
    }
    else if (action === "clear-data") {
      openConfirm("Delete all data?",
        "Every pet and record on this device will be permanently deleted.",
        "Delete everything", () => {
          const snapshot = snapshotState();
          const backedUp = writeAutoBackup("data before delete-all");
          state = keepDeviceLicense(C.emptyState()); route.petId = null;
          const savedClear = save(); go("today");
          toastUndoOrWarn(savedClear, "All data deleted." +
            (backedUp ? "" : " Automatic backup could not be stored; " +
              "undo is still available now."), snapshot);
        });
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id !== "importFile") return;
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > C.LIMITS.importBytes) { toast("That backup file is too large."); return; }
    file.text().then((text) => {
      const result = C.importBackup(text);
      if (!result.ok) { toast(result.error); return; }
      const incoming = result.summary;
      const current = C.stateSummary(state);
      const names = incoming.petNames.slice(0, 6).join(", ") +
        (incoming.petNames.length > 6 ? ", and " +
          (incoming.petNames.length - 6) + " more" : "");
      openConfirm("Import backup?",
        "Backup contains " + incoming.petCount + " pet(s)" +
        (names ? " (" + names + ")" : "") + ", " + incoming.totalRecords +
        " record(s), and " + incoming.photoCount + " photo(s)" +
        (result.exportedAt ? ", exported " + result.exportedAt.slice(0, 10) : "") +
        ".\nCurrent data: " + current.petCount + " pet(s), " +
        current.totalRecords + " record(s). Import replaces it." +
        (result.dropped ? "\n" + result.dropped +
          " invalid pet(s) will be skipped." : "") +
        (result.droppedRecords ? "\n" + result.droppedRecords +
          " invalid record(s) will be skipped." : "") +
        (result.droppedPhotos ? "\n" + result.droppedPhotos +
          " invalid or oversized photo(s) will be skipped." : "") +
        (result.droppedLogEntries ? "\n" + result.droppedLogEntries +
          " dose/feeding log entr" +
          (result.droppedLogEntries === 1 ? "y" : "ies") +
          " will be skipped (invalid, duplicate, or over the limit)." : "") +
        (incoming.photoBytes > 3500000
          ? "\nWarning: this backup has many photos and may exceed " +
            "on-device storage; PetForge will warn if it cannot save."
          : "") +
        "\nAn automatic backup of current data is kept on this device, " +
        "and you can undo right after importing.",
        "Import and replace", () => {
          const snapshot = snapshotState();
          let backedUp = writeAutoBackup("data before backup import");
          state = keepDeviceLicense(result.state);
          route.petId = state.pets[0] ? state.pets[0].id : null;
          let saved = save();
          let storedNow = null;
          try { storedNow = localStorage.getItem(STORE_KEY); } catch (e) {}
          if (!saved && backedUp && lastSaveFailure === "quota" &&
              storedNow === lastKnownRaw) {
            // Quota only: on a multi-tab conflict lastKnownRaw already
            // points at the other tab's newer bytes, and retrying here
            // would overwrite them; on other failures deleting the
            // automatic backup would only lose the safety copy.
            // The automatic copy itself may have pushed storage over
            // quota; the imported data matters more, so retry without it.
            try { localStorage.removeItem(AUTO_BACKUP_KEY); } catch (e) {}
            backedUp = false;
            saved = save();
          }
          go("today");
          toastUndoOrWarn(saved, "Backup imported." +
            (backedUp ? "" : " Automatic backup could not be stored; undo is still available now."),
            snapshot);
        });
    }).catch(() => toast("That file could not be read."));
  });
  $("#backBtn").addEventListener("click", () => {
    if (route.view === "settings" && settingsFormDirty())
      openConfirm("Discard unsaved changes?",
        "Your preference changes have not been saved. Discard them, " +
        "or keep editing?", "Discard changes",
        () => go("today"));
    else if (route.view === "pet") go("pets");
    else go("today");
  });
  $("#addBtn").addEventListener("click", () => openPetForm(null));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalStack.length) closeModal(false);
  });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    $("#installBtn").hidden = false;
  });
  $("#installBtn").addEventListener("click", () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.finally(() => {
      deferredInstall = null; $("#installBtn").hidden = true;
    });
  });

  /* ---------- platform bridges ---------- */
  try {
    const cap = window.Capacitor;
    const appPlugin = cap && cap.Plugins && cap.Plugins.App;
    if (appPlugin && appPlugin.addListener) {
      appPlugin.addListener("backButton", () => {
        if (modalStack.length) { closeModal(false); return; }
        if (route.view === "pet") { go("pets"); return; }
        if (route.view !== "today") { go("today"); return; }
        if (window.__arjRequestExit) window.__arjRequestExit(); else if (appPlugin.exitApp) appPlugin.exitApp();
      });
      appPlugin.addListener("appStateChange", (s) => {
        if (s && s.isActive) { render(); scheduleNativeReminders(false); }
      });
    }
  } catch (e) { /* not running under Capacitor */ }
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) &&
      !(window.Capacitor && window.Capacitor.isNativePlatform &&
        window.Capacitor.isNativePlatform())) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  /* ---------- init ---------- */
  if (state.pets.length) route.petId = state.pets[0].id;
  render();
  if (loadWarning) showStorageAlert(loadWarning);
  scheduleNativeReminders(false);
  const urgent = C.collectReminders(state, C.todayStr())
    .filter((r) => r.state === "overdue" || r.state === "due");
  if (urgent.length && "Notification" in window &&
      Notification.permission === "granted") {
    notifyNow("PetForge reminders",
      urgent.length + " item(s) overdue or due today. Open PetForge to review.");
  }

/* ---- Back law (2026-12-17) by A.R.J ----
   Internal Back is immediate unless unsaved data or a running operation
   would be lost. Back on the root screen (Android) and closing the desktop
   window ask Stay/Exit first. The Android shell calls __arjBack(); the
   desktop shell calls __arjRequestExit() and closes only if it resolves
   true. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var NAME = "PetForge", RED_DOMINANT = false;
  var open = false, settle = null, backdropEl = null, lastFocus = null;
  function settingsDirty() {
    if (route.view !== "settings") return false;
    var u = document.getElementById("setUnit"), c = document.getElementById("setCurrency"), s = document.getElementById("setSoon");
    if (!u || !c || !s) return false;
    return u.value !== state.settings.weightUnit ||
      c.value.trim().toUpperCase() !== String(state.settings.currency).toUpperCase() ||
      String(parseInt(s.value, 10)) !== String(state.settings.reminderSoonDays);
  }
  function warning() { try { return (unsavedChanges ? "Some changes could not be saved yet and will be lost if you exit. Export a backup first." : null) || (modalStack.some((m) => m.isDirty && m.isDirty()) ? "You have unsaved changes in an open form and they will be lost if you exit." : null) || (preservedRaw && !preservedStored ? "The preserved copy of unreadable data has not been downloaded yet and will be lost if you exit." : null) || (settingsDirty() ? "Your preference changes have not been saved and will be lost if you exit." : null) || null; } catch (e) { return null; } }
  function flush() { try {  } catch (e) { /* best effort before exit */ } }
  function closeDialog(result) {
    if (!open) return;
    open = false;
    if (backdropEl) { backdropEl.remove(); backdropEl = null; }
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    var s = settle; settle = null;
    if (s) s(result);
  }
  function exitNow() {
    flush();
    closeDialog(true);
    try {
      if (window.ArjNative && window.ArjNative.exitApp) { window.ArjNative.exitApp(); return; }
      var cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (cap && cap.exitApp) { cap.exitApp(); return; }
    } catch (e) { /* desktop shell closes via the resolved promise */ }
  }
  function showDialog(title, body, stayLabel, exitLabel, onExit) {
    if (open) return Promise.resolve(false);
    open = true;
    lastFocus = document.activeElement;
    return new Promise(function (resolve) {
      settle = resolve;
      var gold = "#f5c542", red = "#e8102e";
      backdropEl = document.createElement("div");
      backdropEl.setAttribute("role", "alertdialog");
      backdropEl.setAttribute("aria-modal", "true");
      backdropEl.setAttribute("aria-label", title);
      backdropEl.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;" +
        "align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
        "background:rgba(0,0,0,.66);backdrop-filter:blur(3px)";
      var panel = document.createElement("div");
      panel.style.cssText = "max-width:420px;width:100%;box-sizing:border-box;border-radius:18px;" +
        "padding:24px;color:#fff;font:inherit;border:1px solid " + gold + ";" +
        "box-shadow:0 24px 60px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.25);" +
        "background:" + (RED_DOMINANT
          ? "linear-gradient(150deg,#5c0a12 0%,#a30d20 34%,#160507 72%,#0b0b0f 100%)"
          : "linear-gradient(150deg,#26262e 0%,#0b0b0f 55%,#1a0508 100%)");
      var h = document.createElement("h2");
      h.textContent = title;
      h.style.cssText = "margin:0 0 10px;font-size:1.35rem;line-height:1.25;color:" + gold;
      var p = document.createElement("p");
      p.textContent = body;
      p.style.cssText = "margin:0 0 20px;line-height:1.55;font-size:1rem";
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end";
      function button(label, primary) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = label;
        b.style.cssText = "min-height:48px;padding:12px 26px;border-radius:999px;cursor:pointer;" +
          "font:inherit;font-weight:700;font-size:1rem;" +
          (primary
            ? "border:1px solid " + gold + ";color:#fff;background:linear-gradient(180deg,#ff3350," + red + " 55%,#8f0a1d);box-shadow:0 8px 22px rgba(232,16,46,.45),inset 0 1px 0 rgba(255,255,255,.5)"
            : "border:1px solid " + gold + ";color:" + gold + ";background:linear-gradient(180deg,#2c2c34,#0b0b0f);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)");
        return b;
      }
      var stay = button(stayLabel, false), exit = button(exitLabel, true);
      stay.addEventListener("click", function () { closeDialog(false); });
      exit.addEventListener("click", function () { onExit(); });
      backdropEl.addEventListener("mousedown", function (e) { if (e.target === backdropEl) closeDialog(false); });
      backdropEl.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(false); }
        if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === stay ? exit : stay).focus();
        }
      });
      row.appendChild(stay); row.appendChild(exit);
      panel.appendChild(h); panel.appendChild(p); panel.appendChild(row);
      backdropEl.appendChild(panel);
      document.body.appendChild(backdropEl);
      stay.focus();
    });
  }
  function showExit() {
    var w = warning();
    return showDialog("Exit " + NAME + "?",
      w ? w + " Exit anyway, or stay?" : "You are on the main screen. Exit " + NAME + ", or stay?",
      "Stay", "Exit", exitNow);
  }
  function showDiscard(onDiscard) {
    return showDialog("Discard unsaved changes?",
      "These settings have not been saved. Discard them, or keep editing?",
      "Keep editing", "Discard changes", function () { closeDialog(true); onDiscard(); });
  }
  window.__arjRequestExit = function () { return showExit(); };
  window.__arjBack = function () {
    if (open) { closeDialog(false); return true; }
    if (document.querySelector(".arj-guide-backdrop")) { try { history.back(); } catch (e) {} return true; }
    if (modalStack.length) { closeModal(false); return true; }
    if (settingsDirty()) { showDiscard(function () { go("today"); }); return true; }
    if (route.view === "pet") { go("pets"); return true; }
    if (route.view !== "today") { go("today"); return true; }
    showExit();
    return true;
  };
})();

})();
