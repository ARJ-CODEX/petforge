/* PetForge core logic. Copyright (c) A.R.J. All rights reserved.
   Pure, dependency-free domain logic shared by the app and the tests.
   PetForge is a record-keeping tool. It does not diagnose, treat, or
   replace a veterinarian. */
"use strict";
(function (global) {
  const VERSION = 1;
  const LIMITS = {
    pets: 60, recordsPerPet: 4000, doseLogPerMed: 2000,
    name: 80, short: 120, long: 4000, photoBytes: 900000,
    importBytes: 32000000
  };
  const SPECIES = ["Dog", "Cat", "Bird", "Rabbit", "Fish", "Reptile",
    "Small mammal", "Horse", "Other"];
  const EXPENSE_CATEGORIES = ["Veterinary", "Medicine", "Food", "Grooming",
    "Boarding", "Toys", "Insurance", "Training", "Other"];
  const RECORD_KINDS = ["vaccines", "medicines", "weights", "feedings",
    "appointments", "conditions", "documents", "expenses"];

  /* ---------- small safe helpers ---------- */
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function str(v, max) {
    if (typeof v !== "string") return "";
    // Strip control characters (except tab/newline) and cap length.
    return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .slice(0, max || LIMITS.short).trim();
  }
  function num(v, min, max, fallback) {
    const n = typeof v === "number" ? v : parseFloat(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }
  function bool(v) { return v === true; }
  let idCounter = 0;
  function uid(prefix) {
    idCounter = (idCounter + 1) % 1000000;
    return (prefix || "id") + "-" + Date.now().toString(36) + "-" +
      idCounter.toString(36) + "-" +
      Math.floor(Math.random() * 0xffffffff).toString(36);
  }
  function safeId(v, prefix) {
    return (typeof v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v))
      ? v : uid(prefix);
  }
  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------- dates (local, YYYY-MM-DD) ---------- */
  function isDateStr(v) {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const year = +v.slice(0, 4), month = +v.slice(5, 7), day = +v.slice(8, 10);
    if (month < 1 || month > 12 || day < 1) return false;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= daysInMonth[month - 1];
  }
  function parseDate(v) {
    if (typeof v !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function formatDate(d) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function todayStr(now) { return formatDate(now || new Date()); }
  function addDays(dateStr, days) {
    const d = parseDate(dateStr);
    if (!d) return "";
    d.setDate(d.getDate() + Math.round(days));
    return formatDate(d);
  }
  function daysBetween(a, b) { // b - a in whole days
    const da = parseDate(a), db = parseDate(b);
    if (!da || !db) return null;
    return Math.round((db - da) / 86400000);
  }
  function isTimeStr(v) {
    return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  }
  function ageText(birthDate, today) {
    const days = daysBetween(birthDate, today || todayStr());
    if (days === null || days < 0) return "";
    if (days < 14) return days + (days === 1 ? " day" : " days") + " old";
    if (days < 84) return Math.floor(days / 7) + " weeks old";
    const birth = parseDate(birthDate), now = parseDate(today || todayStr());
    // A Feb 29 birthday is observed on Feb 28 in non-leap years.
    const birthDay = birth.getMonth() === 1 && birth.getDate() === 29 &&
      new Date(now.getFullYear(), 1, 29).getMonth() !== 1 ? 28 : birth.getDate();
    let years = now.getFullYear() - birth.getFullYear();
    let months = now.getMonth() - birth.getMonth();
    if (now.getDate() < birthDay) months--;
    if (months < 0) { years--; months += 12; }
    if (years < 1) return months + (months === 1 ? " month" : " months") + " old";
    return years + (years === 1 ? " year" : " years") +
      (months ? ", " + months + (months === 1 ? " month" : " months") : "") + " old";
  }
  function dueStatus(dateStr, today, soonDays) {
    const diff = daysBetween(today || todayStr(), dateStr);
    if (diff === null) return { state: "none", days: null, label: "No date" };
    if (diff < 0) return { state: "overdue", days: diff,
      label: "Overdue by " + (-diff) + (-diff === 1 ? " day" : " days") };
    if (diff === 0) return { state: "due", days: 0, label: "Due today" };
    if (diff <= (soonDays == null ? 14 : soonDays))
      return { state: "soon", days: diff,
        label: "Due in " + diff + (diff === 1 ? " day" : " days") };
    return { state: "ok", days: diff, label: "Due in " + diff + " days" };
  }

  /* ---------- photos: only bounded raster data URLs ---------- */
  function safePhoto(v) {
    if (typeof v !== "string") return "";
    if (v.length > LIMITS.photoBytes) return "";
    // SVG and remote URLs are rejected: they can carry script or tracking.
    return /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "";
  }
  /* Photos present in raw (stored/imported) data but not kept after
     sanitizing, e.g. an older photo over today's size cap. Callers that
     would overwrite the raw bytes must preserve them first, so a routine
     save can never silently destroy the only copy of an old photo. */
  function droppedPhotoCount(raw, clean) {
    let rawPhotos = 0;
    const pets = isObj(raw) && Array.isArray(raw.pets) ? raw.pets : [];
    for (const p of pets) if (isObj(p)) {
      if (typeof p.photo === "string" && p.photo) rawPhotos++;
      if (Array.isArray(p.documents)) for (const d of p.documents)
        if (isObj(d) && typeof d.photo === "string" && d.photo) rawPhotos++;
    }
    return Math.max(0, rawPhotos - stateSummary(clean).photoCount);
  }
  /* A small file can still decode to an enormous bitmap (decompression
     bomb). Bound the decoded size before any canvas work; 100 MP keeps
     current phone cameras working while refusing absurd dimensions. */
  function photoDimensionsOk(width, height) {
    return Number.isFinite(width) && Number.isFinite(height) &&
      width > 0 && height > 0 && width <= 20000 && height <= 20000 &&
      width * height <= 100000000;
  }
  /* Run jobs with at most `limit` active at once, FIFO. Each job gets a
     release callback it must call exactly once when finished, so a burst
     of large photo decodes cannot spike memory all at the same time. */
  function createConcurrencyLimiter(limit) {
    const max = Math.max(1, Math.floor(limit) || 1);
    let active = 0;
    const queue = [];
    function pump() {
      while (active < max && queue.length) {
        active++;
        const job = queue.shift();
        let released = false;
        job(() => {
          if (released) return;
          released = true; active--; pump();
        });
      }
    }
    return function run(job) { queue.push(job); pump(); };
  }

  /* ---------- record sanitizers ---------- */
  function baseRecord(r, prefix) {
    return { id: safeId(r && r.id, prefix), notes: str(r && r.notes, LIMITS.long) };
  }
  function sanitizeVaccine(r) {
    if (!isObj(r) || !str(r.name)) return null;
    return Object.assign(baseRecord(r, "vac"), {
      name: str(r.name), dateGiven: isDateStr(r.dateGiven) ? r.dateGiven : "",
      nextDue: isDateStr(r.nextDue) ? r.nextDue : "",
      clinic: str(r.clinic), batch: str(r.batch, 60)
    });
  }
  function sanitizeDoseLog(list) {
    if (!Array.isArray(list)) return [];
    const bySlot = new Map();
    for (const e of list.slice(-LIMITS.doseLogPerMed)) {
      if (!isObj(e) || !isDateStr(e.date)) continue;
      const entry = { date: e.date, time: isTimeStr(e.time) ? e.time : "",
        status: ["given", "missed", "skipped"].includes(e.status) ? e.status : "given" };
      bySlot.set(entry.date + " " + entry.time, entry); // last entry wins
    }
    return Array.from(bySlot.values());
  }
  function sanitizeMedicine(r) {
    if (!isObj(r) || !str(r.name)) return null;
    let times = Array.isArray(r.times) ? r.times.filter(isTimeStr) : [];
    times = Array.from(new Set(times)).sort().slice(0, 8);
    if (!times.length) times = ["08:00"];
    return Object.assign(baseRecord(r, "med"), {
      name: str(r.name), dose: str(r.dose, 60),
      times, everyDays: Math.round(num(r.everyDays, 1, 365, 1)),
      startDate: isDateStr(r.startDate) ? r.startDate : todayStr(),
      endDate: isDateStr(r.endDate) ? r.endDate : "",
      stock: r.stock === "" || r.stock == null ? "" : Math.round(num(r.stock, 0, 100000, "")),
      active: r.active !== false,
      doseLog: sanitizeDoseLog(r.doseLog)
    });
  }
  function sanitizeWeight(r) {
    if (!isObj(r) || !isDateStr(r.date)) return null;
    const rawKg = typeof r.kg === "number" ? r.kg : parseFloat(r.kg);
    if (!Number.isFinite(rawKg) || rawKg <= 0) return null;
    const kg = Math.min(2000, rawKg);
    return Object.assign(baseRecord(r, "wt"), { date: r.date, kg });
  }
  function sanitizeFeeding(r) {
    if (!isObj(r) || !str(r.food)) return null;
    let times = Array.isArray(r.times) ? r.times.filter(isTimeStr) : [];
    times = Array.from(new Set(times)).sort().slice(0, 8);
    const logMap = new Map();
    if (Array.isArray(r.log)) for (const e of r.log.slice(-LIMITS.doseLogPerMed)) {
      if (!isObj(e) || !isDateStr(e.date)) continue;
      const entry = { date: e.date, time: isTimeStr(e.time) ? e.time : "" };
      logMap.set(entry.date + " " + entry.time, entry);
    }
    const log = Array.from(logMap.values());
    return Object.assign(baseRecord(r, "feed"), {
      food: str(r.food), amount: str(r.amount, 60), times, log
    });
  }
  function sanitizeAppointment(r) {
    if (!isObj(r) || !str(r.title) || !isDateStr(r.date)) return null;
    return Object.assign(baseRecord(r, "apt"), {
      title: str(r.title), date: r.date,
      time: isTimeStr(r.time) ? r.time : "", clinic: str(r.clinic),
      reason: str(r.reason, 300),
      status: ["scheduled", "done", "cancelled"].includes(r.status) ? r.status : "scheduled"
    });
  }
  function sanitizeCondition(r) {
    if (!isObj(r) || !str(r.name)) return null;
    return Object.assign(baseRecord(r, "cond"), {
      name: str(r.name),
      type: r.type === "allergy" ? "allergy" : "condition",
      severity: ["mild", "moderate", "severe"].includes(r.severity) ? r.severity : "moderate",
      since: isDateStr(r.since) ? r.since : ""
    });
  }
  function sanitizeDocument(r) {
    if (!isObj(r) || !str(r.title)) return null;
    return Object.assign(baseRecord(r, "doc"), {
      title: str(r.title), type: str(r.type, 60) || "Note",
      date: isDateStr(r.date) ? r.date : "", photo: safePhoto(r.photo)
    });
  }
  function roundMoney(amount) {
    // Decimal-string shift so 1.005 rounds to 1.01 despite binary floats.
    return Number(Math.round(amount + "e2") + "e-2");
  }
  function sanitizeExpense(r) {
    if (!isObj(r) || !isDateStr(r.date)) return null;
    const rawAmount = typeof r.amount === "number" ? r.amount : parseFloat(r.amount);
    if (!Number.isFinite(rawAmount) || rawAmount < 0) return null;
    const amount = Math.min(100000000, rawAmount);
    return Object.assign(baseRecord(r, "exp"), {
      date: r.date, amount: roundMoney(amount),
      category: EXPENSE_CATEGORIES.includes(r.category) ? r.category : "Other",
      description: str(r.description, 300)
    });
  }
  const SANITIZERS = { vaccines: sanitizeVaccine, medicines: sanitizeMedicine,
    weights: sanitizeWeight, feedings: sanitizeFeeding,
    appointments: sanitizeAppointment, conditions: sanitizeCondition,
    documents: sanitizeDocument, expenses: sanitizeExpense };

  function sanitizePet(p) {
    if (!isObj(p) || !str(p.name, LIMITS.name)) return null;
    const pet = {
      id: safeId(p.id, "pet"),
      name: str(p.name, LIMITS.name),
      species: SPECIES.includes(p.species) ? p.species : "Other",
      breed: str(p.breed), sex: ["Female", "Male", "Unknown"].includes(p.sex) ? p.sex : "Unknown",
      birthDate: isDateStr(p.birthDate) ? p.birthDate : "",
      adoptionDate: isDateStr(p.adoptionDate) ? p.adoptionDate : "",
      color: str(p.color, 60), microchip: str(p.microchip, 40),
      neutered: bool(p.neutered), photo: safePhoto(p.photo),
      vetName: str(p.vetName), vetPhone: str(p.vetPhone, 40),
      emergencyContact: str(p.emergencyContact, 200),
      notes: str(p.notes, LIMITS.long)
    };
    for (const kind of RECORD_KINDS) {
      const list = Array.isArray(p[kind]) ? p[kind] : [];
      const seen = new Set(); const out = [];
      for (const raw of list.slice(0, LIMITS.recordsPerPet)) {
        const rec = SANITIZERS[kind](raw);
        if (!rec || seen.has(rec.id)) continue;
        seen.add(rec.id); out.push(rec);
      }
      pet[kind] = out;
    }
    return pet;
  }

  function defaultSettings() {
    return { weightUnit: "kg", currency: "USD", reminderSoonDays: 14,
      licenseKey: "", proUnlocked: false };
  }
  function sanitizeSettings(s) {
    const d = defaultSettings();
    if (!isObj(s)) return d;
    return {
      weightUnit: s.weightUnit === "lb" ? "lb" : "kg",
      currency: /^[A-Z]{3}$/.test(s.currency || "") ? s.currency : "USD",
      reminderSoonDays: Math.round(num(s.reminderSoonDays, 1, 90, 14)),
      licenseKey: str(s.licenseKey, 64),
      proUnlocked: bool(s.proUnlocked) && validateLicenseKey(s.licenseKey)
    };
  }
  function emptyState() {
    return { app: "PetForge", version: VERSION, pets: [], settings: defaultSettings() };
  }
  function sanitizeState(raw) {
    if (!isObj(raw)) return emptyState();
    const state = emptyState();
    const seen = new Set();
    const pets = Array.isArray(raw.pets) ? raw.pets : [];
    for (const rawPet of pets.slice(0, LIMITS.pets)) {
      const pet = sanitizePet(rawPet);
      if (!pet || seen.has(pet.id)) continue;
      seen.add(pet.id); state.pets.push(pet);
    }
    state.settings = sanitizeSettings(raw.settings);
    return state;
  }

  /* ---------- medicine schedule ---------- */
  function medicineDueOn(med, dateStr) {
    if (!med.active) return false;
    if (daysBetween(med.startDate, dateStr) === null) return false;
    if (dateStr < med.startDate) return false;
    if (med.endDate && dateStr > med.endDate) return false;
    const offset = daysBetween(med.startDate, dateStr);
    return offset % med.everyDays === 0;
  }
  function doseStatus(med, dateStr, time) {
    const entry = med.doseLog.find((e) => e.date === dateStr && e.time === time);
    return entry ? entry.status : "";
  }
  /* Indexed lookup for bulk scans: a linear find per scheduled dose makes
     adherence/reminders quadratic in the dose-log length. */
  function doseMap(med) {
    const map = new Map();
    for (const e of med.doseLog) map.set(e.date + " " + e.time, e.status);
    return map;
  }
  function setDose(med, dateStr, time, status) {
    // Lightweight update: the log is already sanitized, so re-validating
    // every entry on each tap would make long histories sluggish.
    med.doseLog = med.doseLog.filter((e) => !(e.date === dateStr && e.time === time));
    if (["given", "missed", "skipped"].includes(status) && isDateStr(dateStr))
      med.doseLog.push({ date: dateStr, time: isTimeStr(time) ? time : "", status });
    if (med.doseLog.length > LIMITS.doseLogPerMed)
      med.doseLog = med.doseLog.slice(-LIMITS.doseLogPerMed);
    return med;
  }
  function adherence(med, today, windowDays, nowTime) {
    const end = today || todayStr();
    const start = addDays(end, -((windowDays || 30) - 1));
    // History counts even while paused; only the active flag is ignored.
    const probe = Object.assign({}, med, { active: true });
    let scheduled = 0, given = 0;
    const doses = doseMap(med);
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (!medicineDueOn(probe, d)) continue;
      for (const t of med.times) {
        // A dose later today is not yet due, unless already recorded.
        if (d === end && isTimeStr(nowTime) && t > nowTime &&
            !doses.get(d + " " + t)) continue;
        scheduled++;
        if (doses.get(d + " " + t) === "given") given++;
      }
    }
    return { scheduled, given,
      percent: scheduled ? Math.round((given / scheduled) * 100) : null };
  }
  function stockDaysLeft(med) {
    if (med.stock === "" || !med.times.length) return null;
    const perDay = med.times.length / med.everyDays;
    return Math.floor(med.stock / perDay);
  }

  /* ---------- reminders across all pets ---------- */
  function collectReminders(state, today, soonDays) {
    const t = today || todayStr();
    const soon = soonDays == null ? state.settings.reminderSoonDays : soonDays;
    const items = [];
    for (const pet of state.pets) {
      for (const v of pet.vaccines) {
        if (!v.nextDue) continue;
        const s = dueStatus(v.nextDue, t, soon);
        if (s.state === "ok") continue;
        items.push({ kind: "vaccine", petId: pet.id, petName: pet.name,
          recordId: v.id, title: v.name + " vaccine", date: v.nextDue,
          state: s.state, days: s.days, label: s.label });
      }
      for (const a of pet.appointments) {
        if (a.status !== "scheduled") continue;
        const s = dueStatus(a.date, t, soon);
        if (s.state === "ok") continue;
        items.push({ kind: "appointment", petId: pet.id, petName: pet.name,
          recordId: a.id, title: a.title, date: a.date, time: a.time,
          state: s.state, days: s.days,
          label: s.state === "overdue" ? "Appointment date passed" : s.label });
      }
      for (const m of pet.medicines) {
        if (!m.active) continue;
        // Missed doses in the last 7 days (excluding today, handled below).
        const doses = doseMap(m);
        for (let back = 1; back <= 7; back++) {
          const d = addDays(t, -back);
          if (!medicineDueOn(m, d)) continue;
          for (const time of m.times) {
            if (!doses.get(d + " " + time)) {
              items.push({ kind: "medicine-missed", petId: pet.id, petName: pet.name,
                recordId: m.id, title: m.name + " dose not recorded",
                date: d, time, state: "overdue", days: -back,
                label: "Missed " + back + (back === 1 ? " day" : " days") + " ago" });
            }
          }
        }
        const left = stockDaysLeft(m);
        if (left !== null && left <= 7) {
          items.push({ kind: "medicine-stock", petId: pet.id, petName: pet.name,
            recordId: m.id, title: m.name + " supply low", date: addDays(t, left),
            state: left <= 0 ? "overdue" : "soon", days: left,
            label: left <= 0 ? "Supply may be finished" :
              "About " + left + (left === 1 ? " day" : " days") + " of supply left" });
        }
      }
    }
    const rank = { overdue: 0, due: 1, soon: 2, ok: 3 };
    items.sort((a, b) => (rank[a.state] - rank[b.state]) ||
      (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
      a.petName.localeCompare(b.petName));
    return items;
  }
  function dosesForDay(state, dateStr) {
    const out = [];
    for (const pet of state.pets) {
      for (const m of pet.medicines) {
        if (!medicineDueOn(m, dateStr)) continue;
        const doses = doseMap(m);
        for (const time of m.times) {
          out.push({ petId: pet.id, petName: pet.name, medId: m.id,
            name: m.name, dose: m.dose, time, date: dateStr,
            status: doses.get(dateStr + " " + time) || "" });
        }
      }
    }
    out.sort((a, b) => a.time.localeCompare(b.time) || a.petName.localeCompare(b.petName));
    return out;
  }

  /* ---------- weight ---------- */
  function sortedWeights(pet) {
    return pet.weights.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  }
  function weightStats(pet) {
    const w = sortedWeights(pet);
    if (!w.length) return null;
    const latest = w[w.length - 1];
    const first = w[0];
    const prev = w.length > 1 ? w[w.length - 2] : null;
    const change = prev ? latest.kg - prev.kg : 0;
    const totalChange = latest.kg - first.kg;
    const pct = first.kg ? (totalChange / first.kg) * 100 : 0;
    return { count: w.length, latest, first, prev,
      change: Math.round(change * 1000) / 1000,
      totalChange: Math.round(totalChange * 1000) / 1000,
      percent: Math.round(pct * 10) / 10,
      min: Math.min.apply(null, w.map((x) => x.kg)),
      max: Math.max.apply(null, w.map((x) => x.kg)) };
  }
  function kgToLb(kg) { return kg * 2.2046226218; }
  function lbToKg(lb) { return lb / 2.2046226218; }
  function formatWeight(kg, unit) {
    if (unit === "lb") return (Math.round(kgToLb(kg) * 100) / 100) + " lb";
    if (kg > 0 && kg < 0.1) return Math.round(kg * 1000) + " g";
    return (Math.round(kg * 1000) / 1000) + " kg";
  }

  /* ---------- expenses ---------- */
  function expenseSummary(pet, today) {
    const t = today || todayStr();
    const month = t.slice(0, 7), year = t.slice(0, 4);
    let total = 0, monthTotal = 0, yearTotal = 0;
    const byCategory = {};
    for (const e of pet.expenses) {
      total += e.amount;
      if (e.date.slice(0, 7) === month) monthTotal += e.amount;
      if (e.date.slice(0, 4) === year) yearTotal += e.amount;
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
    }
    const round = roundMoney;
    for (const k of Object.keys(byCategory)) byCategory[k] = round(byCategory[k]);
    return { total: round(total), monthTotal: round(monthTotal),
      yearTotal: round(yearTotal), byCategory, count: pet.expenses.length };
  }
  function formatMoney(amount, currency) {
    try {
      return new Intl.NumberFormat("en-US",
        { style: "currency", currency: currency || "USD" }).format(amount);
    } catch (e) { return (currency || "USD") + " " + amount.toFixed(2); }
  }

  /* ---------- search ---------- */
  function searchAll(state, query) {
    const q = str(query, 120).toLowerCase();
    if (!q) return [];
    const hits = [];
    const match = (...fields) => fields.some((f) =>
      typeof f === "string" && f.toLowerCase().includes(q));
    for (const pet of state.pets) {
      if (match(pet.name, pet.species, pet.breed, pet.color, pet.microchip, pet.notes))
        hits.push({ kind: "pet", petId: pet.id, petName: pet.name,
          title: pet.name, detail: pet.species + (pet.breed ? " · " + pet.breed : "") });
      const scan = (kind, list, titleFn, detailFn) => {
        for (const r of list) {
          if (match(titleFn(r), detailFn(r), r.notes))
            hits.push({ kind, petId: pet.id, petName: pet.name, recordId: r.id,
              title: titleFn(r), detail: detailFn(r) });
        }
      };
      scan("vaccines", pet.vaccines, (r) => r.name, (r) => "Vaccine · " + (r.dateGiven || ""));
      scan("medicines", pet.medicines, (r) => r.name, (r) => "Medicine · " + r.dose);
      scan("appointments", pet.appointments, (r) => r.title, (r) => "Appointment · " + r.date);
      scan("conditions", pet.conditions, (r) => r.name,
        (r) => (r.type === "allergy" ? "Allergy" : "Condition") + " · " + r.severity);
      scan("documents", pet.documents, (r) => r.title, (r) => r.type + " · " + (r.date || ""));
      scan("feedings", pet.feedings, (r) => r.food, (r) => "Food · " + r.amount);
      scan("expenses", pet.expenses, (r) => r.description || r.category,
        (r) => "Expense · " + r.category + " · " + r.date);
    }
    // One extra hit lets the caller tell "exactly 200" from "more exist"
    // without claiming truncation when there is none; it displays 200.
    return hits.slice(0, 201);
  }

  /* ---------- emergency summary (plain text, printable) ---------- */
  function emergencySummary(pet, today) {
    const t = today || todayStr();
    const lines = [];
    lines.push("PETFORGE EMERGENCY SUMMARY");
    lines.push("Prepared " + t + " by A.R.J PetForge. Record summary only; not veterinary advice.");
    lines.push("");
    lines.push("Pet: " + pet.name + " (" + pet.species +
      (pet.breed ? ", " + pet.breed : "") + ", " + pet.sex + ")");
    if (pet.birthDate) lines.push("Born: " + pet.birthDate + " (" + ageText(pet.birthDate, t) + ")");
    if (pet.color) lines.push("Color / markings: " + pet.color);
    if (pet.microchip) lines.push("Microchip: " + pet.microchip);
    lines.push("Neutered / spayed: " + (pet.neutered ? "Yes" : "No / not recorded"));
    const ws = weightStats(pet);
    if (ws) lines.push("Latest weight: " + formatWeight(ws.latest.kg, "kg") +
      " on " + ws.latest.date);
    lines.push("");
    lines.push("ALLERGIES AND CONDITIONS");
    if (!pet.conditions.length) lines.push("- None recorded.");
    for (const c of pet.conditions.slice(0, 200))
      lines.push("- " + (c.type === "allergy" ? "Allergy" : "Condition") + ": " +
        c.name + " (" + c.severity + ")" + (c.notes ? " — " + c.notes : ""));
    lines.push("");
    lines.push("CURRENT MEDICINES");
    const meds = pet.medicines.filter((m) => m.active);
    if (!meds.length) lines.push("- None recorded.");
    for (const m of meds.slice(0, 200))
      lines.push("- " + m.name + (m.dose ? " " + m.dose : "") + " at " +
        m.times.join(", ") + (m.everyDays > 1 ? ", every " + m.everyDays + " days" : " daily"));
    lines.push("");
    lines.push("VACCINATIONS");
    if (!pet.vaccines.length) lines.push("- None recorded.");
    for (const v of pet.vaccines.slice(0, 200))
      lines.push("- " + v.name + ": given " + (v.dateGiven || "not recorded") +
        ", next due " + (v.nextDue || "not recorded"));
    lines.push("");
    lines.push("CONTACTS");
    if (pet.conditions.length > 200 || meds.length > 200 ||
        pet.vaccines.length > 200)
      lines.push("- (Long lists are shortened here; the full records stay in PetForge.)");
    if (pet.vetName || pet.vetPhone)
      lines.push("- Veterinarian: " + [pet.vetName, pet.vetPhone].filter(Boolean).join(" · "));
    if (pet.emergencyContact) lines.push("- Emergency contact: " + pet.emergencyContact);
    if (!pet.vetName && !pet.vetPhone && !pet.emergencyContact)
      lines.push("- None recorded.");
    if (pet.notes) { lines.push(""); lines.push("NOTES"); lines.push(pet.notes); }
    return lines.join("\n");
  }

  /* ---------- backup export / import ---------- */
  /* Sizes are measured in UTF-8 bytes everywhere: a backup full of
     multibyte notes can be under the cap in string characters yet over
     it as a file, and such an export must never be produced silently
     only to be refused on re-import. */
  function byteLength(text) {
    return typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(text).length : text.length;
  }
  /* Exact "UTF-8 bytes over limit?" without encoding the whole text on
     every save: bytes are between the code-unit count and 3x it, so only
     the gray zone near the limit needs a real encode. Encoding a
     multi-megabyte photo state per dose tap is wasted UI-thread work. */
  function exceedsByteLimit(text, limit) {
    if (text.length > limit) return true;
    if (text.length * 3 <= limit) return false;
    return byteLength(text) > limit;
  }
  function exportBackup(state, now) {
    const clean = sanitizeState(state);
    // A backup is meant to be copied and shared for recovery, so it must
    // never carry the Pro license key. The app keeps the key already on
    // the device when such a backup is imported back.
    const settings = Object.assign({}, clean.settings,
      { licenseKey: "", proUnlocked: false });
    return JSON.stringify({ app: "PetForge", kind: "petforge-backup",
      version: VERSION, exportedAt: (now || new Date()).toISOString(),
      pets: clean.pets, settings }); // compact: smaller backups
  }
  function backupByteLength(state) { return byteLength(exportBackup(state)); }
  function stateSummary(state) {
    // Counts an already-sanitized state directly; re-sanitizing tens of
    // thousands of records just to count them is wasted work.
    const clean = isObj(state) && Array.isArray(state.pets) ? state : emptyState();
    const recordCounts = {}; let totalRecords = 0, photoCount = 0, photoBytes = 0;
    for (const kind of RECORD_KINDS) recordCounts[kind] = 0;
    for (const pet of clean.pets) {
      if (!isObj(pet)) continue;
      if (typeof pet.photo === "string" && pet.photo) {
        photoCount++; photoBytes += pet.photo.length;
      }
      for (const kind of RECORD_KINDS) {
        const list = Array.isArray(pet[kind]) ? pet[kind] : [];
        recordCounts[kind] += list.length;
        totalRecords += list.length;
        if (kind === "documents") for (const doc of list)
          if (doc && typeof doc.photo === "string" && doc.photo) {
            photoCount++; photoBytes += doc.photo.length;
          }
      }
    }
    return { petCount: clean.pets.length,
      petNames: clean.pets.map((p) => (p && p.name) || ""),
      recordCounts, totalRecords, photoCount, photoBytes };
  }
  function importBackup(text) {
    if (typeof text !== "string" || !text.trim())
      return { ok: false, error: "The backup file is empty." };
    if (byteLength(text) > LIMITS.importBytes)
      return { ok: false, error: "The backup file is too large." };
    let raw;
    try { raw = JSON.parse(text); }
    catch (e) { return { ok: false, error: "The backup file is not valid JSON." }; }
    if (!isObj(raw) || !Array.isArray(raw.pets))
      return { ok: false, error: "This is not a PetForge backup (no pet list found)." };
    if (raw.app !== undefined && raw.app !== "PetForge")
      return { ok: false, error: "This backup belongs to a different app." };
    if (raw.kind !== undefined && raw.kind !== "petforge-backup")
      return { ok: false, error: "This backup belongs to a different app." };
    // A backup from a newer PetForge may carry fields this build would
    // strip on the next save; refuse it instead of silently losing them.
    if (Number(raw.version) > VERSION)
      return { ok: false, error: "This backup was made by a newer " +
        "PetForge version. Update PetForge, then import again." };
    const state = sanitizeState(raw);
    // Never enter a state whose own export could not be re-imported:
    // the wrapper/settings this build adds can push a near-cap file
    // over the limit, which would trap the only copy of the records.
    // The 1024-byte headroom matches the app's save/growth margin, so
    // an accepted import can always be stored and re-exported.
    if (backupByteLength(state) > LIMITS.importBytes - 1024)
      return { ok: false, error: "This backup is too large to restore " +
        "safely: re-exporting it would exceed the import limit. " +
        "Remove large photos or old records on the source device, " +
        "then export again." };
    const dropped = raw.pets.length - state.pets.length;
    let rawRecords = 0, rawPhotos = 0, rawLogEntries = 0;
    for (const p of raw.pets) if (isObj(p)) {
      if (typeof p.photo === "string" && p.photo) rawPhotos++;
      for (const kind of RECORD_KINDS)
        if (Array.isArray(p[kind])) {
          rawRecords += p[kind].length;
          for (const r of p[kind]) if (isObj(r)) {
            if (kind === "documents" &&
                typeof r.photo === "string" && r.photo) rawPhotos++;
            if (kind === "medicines" && Array.isArray(r.doseLog))
              rawLogEntries += r.doseLog.length;
            if (kind === "feedings" && Array.isArray(r.log))
              rawLogEntries += r.log.length;
          }
        }
    }
    let keptLogEntries = 0;
    for (const p of state.pets) {
      for (const m of p.medicines) keptLogEntries += m.doseLog.length;
      for (const f of p.feedings) keptLogEntries += f.log.length;
    }
    const summary = stateSummary(state);
    return { ok: true, state, petCount: state.pets.length, dropped,
      droppedRecords: Math.max(0, rawRecords - summary.totalRecords),
      droppedPhotos: Math.max(0, rawPhotos - summary.photoCount),
      droppedLogEntries: Math.max(0, rawLogEntries - keptLogEntries),
      summary,
      exportedAt: typeof raw.exportedAt === "string" &&
        !Number.isNaN(Date.parse(raw.exportedAt)) ? raw.exportedAt : "" };
  }

  /* ---------- Pro entitlement architecture ----------
     Free PetForge is fully useful. Pro is an entitlement flag unlocked by a
     license key issued by A.R.J after a real purchase through an official
     channel. There is no payment processing in this build and no fake
     checkout. The key format is PF-XXXX-XXXX-XXXX-CC where CC is a checksum
     so mistyped keys are rejected locally. A checksum is not copy
     protection; store builds verify entitlement through the store. */
  const ENTITLEMENTS = {
    free: ["pet-profiles", "vaccines", "medicines", "weight", "feeding",
      "appointments", "conditions", "documents", "expenses", "reminders",
      "search", "backup", "emergency-summary"],
    pro: ["multi-device-sync", "family-sharing", "vet-pdf-reports",
      "priority-support"]
  };
  function licenseChecksum(body) {
    let sum = 0;
    for (let i = 0; i < body.length; i++)
      sum = (sum * 31 + body.charCodeAt(i) * (i + 7)) % 1296; // 36^2
    const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    return alphabet[Math.floor(sum / 36)] + alphabet[sum % 36];
  }
  function validateLicenseKey(key) {
    if (typeof key !== "string") return false;
    const m = /^PF-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{2})$/
      .exec(key.trim().toUpperCase());
    if (!m) return false;
    return licenseChecksum(m[1] + m[2] + m[3]) === m[4];
  }
  function hasEntitlement(state, feature) {
    if (ENTITLEMENTS.free.includes(feature)) return true;
    return !!(state && state.settings && state.settings.proUnlocked &&
      ENTITLEMENTS.pro.includes(feature));
  }

  /* ---------- sample data (only when the user asks for it) ---------- */
  function sampleState(today) {
    const t = today || todayStr();
    const state = emptyState();
    state.pets.push(sanitizePet({
      id: "pet-sample-milo", name: "Milo", species: "Dog", breed: "Border Collie",
      sex: "Male", birthDate: addDays(t, -900), adoptionDate: addDays(t, -820),
      color: "Black and gold markings", microchip: "985112003456789",
      neutered: true, vetName: "Riverside Veterinary Clinic",
      vetPhone: "+1 555 010 2030", emergencyContact: "Neighbor: +1 555 010 7788",
      notes: "Sample pet. Replace with your own records.",
      vaccines: [
        { id: "vac-1", name: "Rabies", dateGiven: addDays(t, -300), nextDue: addDays(t, 65), clinic: "Riverside Veterinary Clinic", batch: "RB-2411", notes: "" },
        { id: "vac-2", name: "Distemper / Parvovirus (DHPP)", dateGiven: addDays(t, -300), nextDue: addDays(t, -6), clinic: "Riverside Veterinary Clinic", batch: "DH-883", notes: "Booster to book." }
      ],
      medicines: [
        { id: "med-1", name: "Joint supplement", dose: "1 tablet", times: ["08:00", "20:00"], everyDays: 1, startDate: addDays(t, -2), endDate: "", stock: 9, active: true,
          doseLog: [{ date: addDays(t, -2), time: "08:00", status: "given" },
            { date: addDays(t, -2), time: "20:00", status: "given" },
            { date: addDays(t, -1), time: "08:00", status: "given" },
            { date: addDays(t, -1), time: "20:00", status: "given" }] }
      ],
      weights: [
        { id: "wt-1", date: addDays(t, -90), kg: 17.8, notes: "" },
        { id: "wt-2", date: addDays(t, -60), kg: 18.2, notes: "" },
        { id: "wt-3", date: addDays(t, -30), kg: 18.4, notes: "" },
        { id: "wt-4", date: addDays(t, -3), kg: 18.6, notes: "At clinic scale." }
      ],
      feedings: [
        { id: "feed-1", food: "Dry food, lamb recipe", amount: "180 g", times: ["07:30", "18:30"], log: [], notes: "Split into two meals." }
      ],
      appointments: [
        { id: "apt-1", title: "Annual health check", date: addDays(t, 5), time: "10:30", clinic: "Riverside Veterinary Clinic", reason: "Annual check and booster review", status: "scheduled", notes: "Bring vaccination card." }
      ],
      conditions: [
        { id: "cond-1", name: "Chicken protein", type: "allergy", severity: "moderate", since: addDays(t, -400), notes: "Avoid chicken-based food and treats." }
      ],
      documents: [
        { id: "doc-1", title: "Adoption certificate", type: "Certificate", date: addDays(t, -820), notes: "Original kept in the blue folder.", photo: "" }
      ],
      expenses: [
        { id: "exp-1", date: addDays(t, -12), category: "Food", amount: 54.9, description: "Dry food 12 kg", notes: "" },
        { id: "exp-2", date: addDays(t, -40), category: "Veterinary", amount: 85, description: "Health check", notes: "" }
      ]
    }));
    state.pets.push(sanitizePet({
      id: "pet-sample-luna", name: "Luna", species: "Cat", breed: "Domestic Shorthair",
      sex: "Female", birthDate: addDays(t, -1400), color: "Grey tabby",
      neutered: true, vetName: "Riverside Veterinary Clinic",
      vetPhone: "+1 555 010 2030", notes: "Sample pet.",
      vaccines: [
        { id: "vac-3", name: "FVRCP", dateGiven: addDays(t, -200), nextDue: addDays(t, 9), clinic: "Riverside Veterinary Clinic", batch: "FV-119", notes: "" }
      ],
      weights: [
        { id: "wt-5", date: addDays(t, -60), kg: 4.3, notes: "" },
        { id: "wt-6", date: addDays(t, -10), kg: 4.45, notes: "" }
      ],
      feedings: [
        { id: "feed-2", food: "Wet food, salmon", amount: "85 g", times: ["08:00", "19:00"], log: [], notes: "" }
      ],
      conditions: [], medicines: [], appointments: [], documents: [],
      expenses: [
        { id: "exp-3", date: addDays(t, -8), category: "Food", amount: 23.4, description: "Wet food, 24 cans", notes: "" }
      ]
    }));
    return sanitizeState(state);
  }

  const api = { VERSION, LIMITS, SPECIES, EXPENSE_CATEGORIES, RECORD_KINDS,
    ENTITLEMENTS, escapeHtml, uid, isDateStr, parseDate, formatDate, todayStr,
    addDays, daysBetween, isTimeStr, ageText, dueStatus, safePhoto,
    droppedPhotoCount, photoDimensionsOk, createConcurrencyLimiter,
    sanitizePet, sanitizeState, emptyState, defaultSettings,
    medicineDueOn, doseStatus, setDose, adherence, stockDaysLeft,
    collectReminders, dosesForDay, sortedWeights, weightStats,
    kgToLb, lbToKg, formatWeight, expenseSummary, formatMoney,
    searchAll, emergencySummary, exportBackup, importBackup, stateSummary, roundMoney,
    byteLength, exceedsByteLimit, backupByteLength,
    validateLicenseKey, licenseChecksum, hasEntitlement, sampleState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.PetForgeCore = api;
})(typeof window !== "undefined" ? window : globalThis);
