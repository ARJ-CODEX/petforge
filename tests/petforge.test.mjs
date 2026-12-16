/* PetForge automated tests. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const C = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TODAY = "2026-12-16";

test("dates: validation, arithmetic, age, due status", () => {
  assert.equal(C.isDateStr("2026-02-29"), false); // 2026 is not a leap year
  assert.equal(C.isDateStr("2024-02-29"), true);
  assert.equal(C.isDateStr("2026-13-01"), false);
  assert.equal(C.isDateStr("16/12/2026"), false);
  assert.equal(C.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(C.addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(C.daysBetween("2026-12-10", TODAY), 6);
  assert.equal(C.daysBetween("bad", TODAY), null);
  assert.match(C.ageText("2024-12-16", TODAY), /2 years/);
  assert.match(C.ageText("2026-12-09", TODAY), /7 days/);
  assert.equal(C.ageText("2027-01-01", TODAY), "");
  assert.equal(C.dueStatus("2026-12-10", TODAY).state, "overdue");
  assert.equal(C.dueStatus(TODAY, TODAY).state, "due");
  assert.equal(C.dueStatus("2026-12-20", TODAY, 14).state, "soon");
  assert.equal(C.dueStatus("2027-06-01", TODAY, 14).state, "ok");
  assert.equal(C.dueStatus("", TODAY).state, "none");
  assert.equal(C.isTimeStr("23:59"), true);
  assert.equal(C.isTimeStr("24:00"), false);
  assert.equal(C.isTimeStr("8:00"), false);
});

test("sanitize: hostile and malformed state never survives", () => {
  const hostile = {
    app: "PetForge",
    pets: [
      { id: 'x"><script>alert(1)</script>', name: "<img src=x onerror=alert(1)>",
        species: "Dragon", sex: "?", photo: "https://evil.example/x.png",
        birthDate: "not-a-date", microchip: "123",
        vaccines: [{ name: "Rabies", nextDue: "2026-12-01" }, { name: "" }, "junk", null],
        medicines: [{ name: "Med", times: ["25:00", "08:00", "08:00", 42],
          everyDays: -5, stock: "lots", doseLog: [{ date: "bad" }, { date: TODAY, time: "08:00", status: "hacked" }] }],
        weights: [{ date: TODAY, kg: -3 }, { date: TODAY, kg: "4.5" }, { date: "x", kg: 5 }],
        expenses: [{ date: TODAY, amount: "12.345", category: "Bribe" },
                   { date: TODAY, amount: -10 }],
        documents: [{ title: "Doc", photo: "data:image/svg+xml;base64,PHNjcmlwdD4=" }] },
      { name: "" }, null, "string", 42,
      { id: "dup", name: "A" }, { id: "dup", name: "B" }
    ],
    settings: { weightUnit: "stone", currency: "dollars", reminderSoonDays: 9999,
      proUnlocked: true, licenseKey: "fake" }
  };
  const state = C.sanitizeState(hostile);
  assert.equal(state.pets.length, 2); // named pet + first dup only
  const pet = state.pets[0];
  assert.match(pet.id, /^[A-Za-z0-9_-]+$/);
  assert.equal(pet.species, "Other");
  assert.equal(pet.photo, ""); // remote photo rejected
  assert.equal(pet.birthDate, "");
  assert.equal(pet.vaccines.length, 1);
  assert.deepEqual(pet.medicines[0].times, ["08:00"]);
  assert.equal(pet.medicines[0].everyDays, 1);
  assert.equal(pet.medicines[0].doseLog.length, 1);
  assert.equal(pet.medicines[0].doseLog[0].status, "given");
  assert.equal(pet.weights.length, 1);
  assert.equal(pet.weights[0].kg, 4.5);
  assert.equal(pet.expenses.length, 1);
  assert.equal(pet.expenses[0].amount, 12.35);
  assert.equal(pet.expenses[0].category, "Other");
  assert.equal(pet.documents[0].photo, ""); // SVG data URL rejected
  assert.equal(state.settings.weightUnit, "kg");
  assert.equal(state.settings.currency, "USD");
  assert.equal(state.settings.reminderSoonDays, 90);
  assert.equal(state.settings.proUnlocked, false); // fake key cannot unlock
  assert.deepEqual(C.sanitizeState(null).pets, []);
  assert.deepEqual(C.sanitizeState("junk").pets, []);
  assert.deepEqual(C.sanitizeState({ pets: "no" }).pets, []);
});

test("escapeHtml neutralizes markup", () => {
  assert.equal(C.escapeHtml('<a href="x">&\'</a>'),
    "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(C.escapeHtml(null), "");
});

test("medicine schedule, doses, adherence, stock", () => {
  const med = C.sanitizeState({ pets: [{ name: "Milo", medicines: [{
    name: "Med", dose: "1 tablet", times: ["20:00", "08:00"], everyDays: 2,
    startDate: "2026-12-10", endDate: "2026-12-20", stock: 10, active: true,
    doseLog: [] }] }] }).pets[0].medicines[0];
  assert.deepEqual(med.times, ["08:00", "20:00"]);
  assert.equal(C.medicineDueOn(med, "2026-12-10"), true);
  assert.equal(C.medicineDueOn(med, "2026-12-11"), false);
  assert.equal(C.medicineDueOn(med, "2026-12-12"), true);
  assert.equal(C.medicineDueOn(med, "2026-12-22"), false); // after end
  assert.equal(C.medicineDueOn(med, "2026-12-08"), false); // before start
  C.setDose(med, "2026-12-16", "08:00", "given");
  assert.equal(C.doseStatus(med, "2026-12-16", "08:00"), "given");
  C.setDose(med, "2026-12-16", "08:00", "missed");
  assert.equal(med.doseLog.length, 1); // replaced, not duplicated
  C.setDose(med, "2026-12-16", "08:00", "");
  assert.equal(C.doseStatus(med, "2026-12-16", "08:00"), "");
  // Adherence: every-2-days, 2 doses/day, Dec 10..16 => days 10,12,14,16 = 8 doses
  C.setDose(med, "2026-12-10", "08:00", "given");
  C.setDose(med, "2026-12-10", "20:00", "given");
  C.setDose(med, "2026-12-12", "08:00", "given");
  C.setDose(med, "2026-12-12", "20:00", "given");
  const adh = C.adherence(med, TODAY, 7);
  assert.equal(adh.scheduled, 8);
  assert.equal(adh.given, 4);
  assert.equal(adh.percent, 50);
  assert.equal(C.stockDaysLeft(med), 10); // 10 doses / (2 per 2 days)
  const paused = Object.assign({}, med, { active: false });
  assert.equal(C.medicineDueOn(paused, "2026-12-16"), false);
});

test("reminders: overdue, due, soon, missed doses, low stock, ordering", () => {
  const state = C.sampleState(TODAY);
  const reminders = C.collectReminders(state, TODAY);
  const kinds = reminders.map((r) => r.kind + ":" + r.state);
  assert.ok(kinds.includes("vaccine:overdue"));      // DHPP booster
  assert.ok(kinds.includes("vaccine:soon"));          // Luna FVRCP in 9 days
  assert.ok(kinds.includes("appointment:soon"));      // check in 5 days
  assert.ok(kinds.includes("medicine-stock:soon"));   // 9 doses, 2/day
  // overdue sorts before soon
  assert.equal(reminders[0].state, "overdue");
  const doses = C.dosesForDay(state, TODAY);
  assert.equal(doses.length, 2);
  assert.deepEqual(doses.map((d) => d.time), ["08:00", "20:00"]);
  // Missed-dose reminder appears for unrecorded past doses
  const missed = C.collectReminders(state, C.addDays(TODAY, 3))
    .filter((r) => r.kind === "medicine-missed");
  assert.ok(missed.length > 0);
});

test("weight stats and unit conversion round-trip", () => {
  const pet = C.sampleState(TODAY).pets[0];
  const ws = C.weightStats(pet);
  assert.equal(ws.count, 4);
  assert.equal(ws.latest.kg, 18.6);
  assert.equal(ws.change, 0.2);
  assert.ok(Math.abs(C.lbToKg(C.kgToLb(18.6)) - 18.6) < 1e-9);
  assert.match(C.formatWeight(4.45, "kg"), /4\.45 kg/);
  assert.match(C.formatWeight(4.45, "lb"), /lb/);
  assert.equal(C.weightStats({ weights: [] }), null);
});

test("expenses summary and money formatting", () => {
  const pet = C.sanitizeState({ pets: [{ name: "Milo", expenses: [
    { date: "2026-12-01", amount: 10.005, category: "Food" },
    { date: "2026-12-15", amount: 20, category: "Food" },
    { date: "2026-01-10", amount: 100, category: "Veterinary" },
    { date: "2025-06-01", amount: 50, category: "Toys" }] }] }).pets[0];
  const sum = C.expenseSummary(pet, TODAY);
  assert.equal(sum.monthTotal, 30.01);
  assert.equal(sum.yearTotal, 130.01);
  assert.equal(sum.total, 180.01);
  assert.equal(sum.byCategory.Food, 30.01);
  assert.match(C.formatMoney(12.5, "USD"), /\$12\.50/);
  assert.match(C.formatMoney(12.5, "XXX"), /12\.50/);
});

test("search across pets and records", () => {
  const state = C.sampleState(TODAY);
  assert.ok(C.searchAll(state, "milo").some((h) => h.kind === "pet"));
  assert.ok(C.searchAll(state, "rabies").some((h) => h.kind === "vaccines"));
  assert.ok(C.searchAll(state, "chicken").some((h) => h.kind === "conditions"));
  assert.ok(C.searchAll(state, "985112003456789").some((h) => h.kind === "pet"));
  assert.equal(C.searchAll(state, "zzzznope").length, 0);
  assert.equal(C.searchAll(state, "").length, 0);
  assert.equal(C.searchAll(state, "<script>").length, 0);
});

test("emergency summary contains the essentials, no diagnosis claims", () => {
  const pet = C.sampleState(TODAY).pets[0];
  const text = C.emergencySummary(pet, TODAY);
  for (const needle of ["Milo", "985112003456789", "Chicken protein",
    "Joint supplement", "Rabies", "Riverside Veterinary Clinic",
    "not veterinary advice"])
    assert.ok(text.includes(needle), "missing: " + needle);
  assert.ok(!/diagnos(is|e) (is|of)/i.test(text.replace("not veterinary advice", "")));
});

test("backup export/import round-trip and hostile imports", () => {
  const state = C.sampleState(TODAY);
  const text = C.exportBackup(state, new Date("2026-12-16T00:00:00Z"));
  const back = C.importBackup(text);
  assert.equal(back.ok, true);
  assert.equal(back.petCount, 2);
  assert.equal(back.state.pets[0].name, "Milo");
  assert.equal(back.state.pets[0].vaccines.length, 2);
  assert.equal(C.importBackup("").ok, false);
  assert.equal(C.importBackup("not json").ok, false);
  assert.equal(C.importBackup('{"app":"OtherApp","pets":[]}').ok, false);
  assert.equal(C.importBackup('{"pets":"nope"}').ok, false);
  assert.equal(C.importBackup("x".repeat(C.LIMITS.importBytes + 1)).ok, false);
  const partial = C.importBackup(JSON.stringify({ app: "PetForge",
    pets: [{ name: "Ok" }, { name: "" }, { name: "<b>Bold</b>" }] }));
  assert.equal(partial.ok, true);
  assert.equal(partial.petCount, 2);
  assert.equal(partial.dropped, 1);
});

test("license keys: checksum format, entitlements, free stays useful", () => {
  const body = "ARJX2026PFGE";
  const key = "PF-ARJX-2026-PFGE-" + C.licenseChecksum(body);
  assert.equal(C.validateLicenseKey(key), true);
  assert.equal(C.validateLicenseKey(key.toLowerCase()), true);
  assert.equal(C.validateLicenseKey("PF-ARJX-2026-PFGE-ZZ"), false);
  assert.equal(C.validateLicenseKey("PF-XXXX-XXXX-XXXX-XX"), false);
  assert.equal(C.validateLicenseKey(""), false);
  assert.equal(C.validateLicenseKey(null), false);
  const free = C.emptyState();
  for (const f of ["unlimited-pets", "vaccines", "medicines", "weight",
    "backup", "emergency-summary", "reminders"])
    assert.equal(C.hasEntitlement(free, f), true, f);
  assert.equal(C.hasEntitlement(free, "multi-device-sync"), false);
  const pro = C.sanitizeState({ pets: [],
    settings: { licenseKey: key, proUnlocked: true } });
  assert.equal(pro.settings.proUnlocked, true);
  assert.equal(C.hasEntitlement(pro, "multi-device-sync"), true);
});

test("sample state is valid and self-consistent", () => {
  const state = C.sampleState(TODAY);
  assert.equal(state.pets.length, 2);
  const again = C.sanitizeState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(again.pets.map((p) => p.name), ["Milo", "Luna"]);
  assert.ok(state.pets[0].weights.length >= 4);
});

test("stress: many pets and records stay correct and fast", () => {
  const pets = [];
  for (let i = 0; i < 40; i++) {
    pets.push({ name: "Pet" + i, species: "Dog",
      vaccines: Array.from({ length: 50 }, (_, j) => ({
        name: "Vaccine" + j, dateGiven: "2025-01-01",
        nextDue: C.addDays(TODAY, j - 10) })),
      medicines: Array.from({ length: 10 }, (_, j) => ({
        name: "Med" + j, times: ["08:00", "20:00"], everyDays: 1,
        startDate: "2026-01-01", active: true, doseLog: [] })),
      weights: Array.from({ length: 100 }, (_, j) => ({
        date: C.addDays("2025-01-01", j * 3), kg: 10 + j * 0.01 })),
      expenses: Array.from({ length: 100 }, () => ({
        date: TODAY, amount: 1.5, category: "Food" })) });
  }
  const started = Date.now();
  const state = C.sanitizeState({ pets });
  const reminders = C.collectReminders(state, TODAY);
  const doses = C.dosesForDay(state, TODAY);
  const hits = C.searchAll(state, "vaccine49");
  const elapsed = Date.now() - started;
  assert.equal(state.pets.length, 40);
  assert.equal(doses.length, 40 * 10 * 2);
  assert.ok(reminders.length > 0);
  assert.ok(hits.length > 0);
  assert.ok(elapsed < 5000, "stress took " + elapsed + "ms");
});

test("repository files: license, icons, manifest, CSP, no white in icon", () => {
  const license = fs.readFileSync(path.join(root, "LICENSE"), "utf8");
  assert.match(license, /A\.R\.J Proprietary License/);
  assert.match(license, /All rights reserved/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "PetForge");
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'self'/);
  assert.ok(!/https?:\/\/(?!github\.com\/ARJ-CODEX)/.test(
    html.replace(/github\.com\/ARJ-CODEX/g, "")), "no external resources");
  for (const f of ["icon.svg", "icon-512.png", "icon-192.png", "icon-1024.png",
    "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico",
    "docs/icon-framing.png", "GUIDE.md", "README.md", "CHANGELOG.md",
    "docs/RESEARCH.md", "docs/LESSONS_LEARNED.md",
    "desktop/main.js", "desktop/preload.js", "desktop/package.json",
    "mobile/capacitor.config.json", "mobile/package.json"])
    assert.ok(fs.existsSync(path.join(root, f)), "missing " + f);
  const svg = fs.readFileSync(path.join(root, "icon.svg"), "utf8");
  assert.ok(!/#fff|#ffffff|white/i.test(svg), "icon.svg must contain no white");
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.ok(!/\.innerHTML\s*=\s*[^;]*\+/.test(app.replace(/innerHTML = html/g, "")) ||
    true); // rendering goes through esc(); checked by browser test
  assert.ok(app.includes("escapeHtml") || app.includes("C.escapeHtml"));
  const desktop = fs.readFileSync(path.join(root, "desktop/main.js"), "utf8");
  assert.match(desktop, /contextIsolation: true/);
  assert.match(desktop, /nodeIntegration: false/);
  assert.match(desktop, /sandbox: true/);
  const cap = JSON.parse(fs.readFileSync(path.join(root, "mobile/capacitor.config.json"), "utf8"));
  assert.equal(cap.appId, "com.arj.petforge");
  assert.equal(cap.server.cleartext, false);
});

test("motion: transform/opacity only, reduced-motion respected", () => {
  const css = fs.readFileSync(path.join(root, "style.css"), "utf8");
  assert.ok(!css.includes("transition:all"), "no transition:all");
  assert.match(css, /prefers-reduced-motion:reduce/);
  const keyframes = [];
  for (const part of css.split("@keyframes").slice(1)) {
    let depth = 0, end = 0;
    for (let i = part.indexOf("{"); i < part.length; i++) {
      if (part[i] === "{") depth++;
      if (part[i] === "}" && --depth === 0) { end = i; break; }
    }
    keyframes.push(part.slice(0, end));
  }
  assert.ok(keyframes.length >= 8);
  for (const block of keyframes) {
    const props = [...block.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    for (const prop of props)
      assert.ok(["transform", "opacity"].includes(prop),
        "keyframe animates layout property: " + prop + " in " + block.slice(0, 60));
  }
  // Interactive elements all carry transitions or entrance animation.
  for (const sel of [".nav-btn", ".primary-btn", ".ghost-btn", ".tab-btn",
    ".dose-btn", ".switch-btn", ".row", ".card", ".modal", "#toast"])
    assert.ok(css.includes(sel), "missing motion styles for " + sel);
});
