/* PetForge heavy-volume stress tests. Copyright (c) A.R.J. All rights reserved.
   Many pets/records/photos, hostile imports, long-session mutation loops,
   serialization size (quota proxy), and timing budgets. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../core.js");
const TODAY = "2026-12-16";
const photo = (kb) => "data:image/jpeg;base64," + "A".repeat(kb * 1024);

function bigPet(i, perKind) {
  const list = (make) => Array.from({ length: perKind }, (_, j) => make(j));
  return {
    id: "pet-" + i, name: "Pet " + i + " " + "Longname".repeat(4),
    species: "Dog", breed: "Breed " + i, birthDate: "2020-01-01",
    photo: photo(8),
    vaccines: list((j) => ({ id: `v${i}-${j}`, name: "Vaccine " + j,
      dateGiven: "2025-01-01", nextDue: C.addDays(TODAY, (j % 60) - 20) })),
    medicines: list((j) => ({ id: `m${i}-${j}`, name: "Med " + j,
      times: ["08:00", "20:00"], everyDays: (j % 7) + 1,
      startDate: "2026-01-01", stock: j, active: j % 5 !== 0,
      doseLog: Array.from({ length: 30 }, (_, k) => ({
        date: C.addDays(TODAY, -k), time: "08:00",
        status: k % 3 ? "given" : "missed" })) })),
    weights: list((j) => ({ id: `w${i}-${j}`,
      date: C.addDays("2024-01-01", j * 2), kg: 5 + j * 0.01 })),
    feedings: list((j) => ({ id: `f${i}-${j}`, food: "Food " + j,
      amount: "100 g", times: ["07:30", "18:30"], log: [] })),
    appointments: list((j) => ({ id: `a${i}-${j}`, title: "Visit " + j,
      date: C.addDays(TODAY, (j % 90) - 30), time: "10:30",
      status: j % 4 ? "scheduled" : "done" })),
    conditions: list((j) => ({ id: `c${i}-${j}`, name: "Condition " + j,
      type: j % 2 ? "allergy" : "condition", severity: "moderate" })),
    documents: list((j) => ({ id: `d${i}-${j}`, title: "Doc " + j,
      type: "Certificate", date: "2025-06-01", photo: j % 10 ? "" : photo(8) })),
    expenses: list((j) => ({ id: `e${i}-${j}`,
      date: C.addDays(TODAY, -(j % 365)), amount: 1.005 + j / 100,
      category: "Food", description: "Expense " + j }))
  };
}

test("stress: 60 pets x 8 kinds x 120 records stay correct and fast", () => {
  const started = Date.now();
  const state = C.sanitizeState({ pets:
    Array.from({ length: 60 }, (_, i) => bigPet(i, 120)) });
  const sanitizeMs = Date.now() - started;
  assert.equal(state.pets.length, 60);
  const summary = C.stateSummary(state);
  assert.equal(summary.totalRecords, 60 * 8 * 120);
  assert.ok(summary.photoCount >= 60);

  let t = Date.now();
  const reminders = C.collectReminders(state, TODAY);
  const remindersMs = Date.now() - t;
  assert.ok(reminders.length > 0);
  const rank = { overdue: 0, due: 1, soon: 2 };
  for (let i = 1; i < reminders.length; i++)
    assert.ok(rank[reminders[i - 1].state] <= rank[reminders[i].state]);

  t = Date.now();
  const doses = C.dosesForDay(state, TODAY);
  const hits = C.searchAll(state, "vaccine 119");
  const searchMs = Date.now() - t;
  assert.ok(doses.length > 0);
  assert.ok(hits.length > 0 && hits.length <= 200);

  t = Date.now();
  for (const pet of state.pets) {
    assert.ok(C.weightStats(pet));
    assert.ok(C.expenseSummary(pet, TODAY).total > 0);
    assert.ok(C.emergencySummary(pet, TODAY).includes(pet.name));
    for (const med of pet.medicines.slice(0, 5))
      assert.ok(C.adherence(med, TODAY, 30, "12:00").scheduled >= 0);
  }
  const statsMs = Date.now() - t;

  t = Date.now();
  const text = C.exportBackup(state);
  const back = C.importBackup(text);
  const roundTripMs = Date.now() - t;
  assert.equal(back.ok, true);
  assert.equal(back.summary.totalRecords, summary.totalRecords);
  console.log(`stress timings ms: sanitize=${sanitizeMs} reminders=${remindersMs} ` +
    `doses+search=${searchMs} stats=${statsMs} export+import=${roundTripMs} ` +
    `backupMB=${(text.length / 1048576).toFixed(2)} reminders=${reminders.length}`);
  assert.ok(sanitizeMs < 60000, "sanitize " + sanitizeMs);
  assert.ok(remindersMs < 60000, "reminders " + remindersMs);
  assert.ok(roundTripMs < 60000, "round trip " + roundTripMs);
});

test("stress: caps truncate imports predictably and report drops", () => {
  const pets = Array.from({ length: 90 }, (_, i) => ({
    name: "Pet " + i,
    vaccines: Array.from({ length: 5000 }, (_, j) => ({ name: "V" + j })) }));
  const result = C.importBackup(JSON.stringify({ app: "PetForge", pets }));
  assert.equal(result.ok, true);
  assert.equal(result.petCount, C.LIMITS.pets);
  assert.equal(result.dropped, 30);
  assert.equal(result.state.pets[0].vaccines.length, C.LIMITS.recordsPerPet);
  assert.ok(result.droppedRecords > 0);
});

test("stress: hostile import payloads are neutralized at volume", () => {
  const evil = {
    app: "PetForge",
    pets: Array.from({ length: 200 }, (_, i) => ({
      id: 'x"><script>alert(1)</script>' + i,
      name: "<img src=x onerror=alert(1)> " + i,
      photo: i % 3 ? "https://evil.example/x.png"
        : "data:image/svg+xml;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
      vaccines: [{ name: "<script>alert(1)</script>", nextDue: "2026-12-01" }],
      documents: [{ title: "Doc", photo: "data:text/html;base64,PHNjcmlwdD4=" }],
      medicines: [{ name: "M", times: ["99:99", "08:00"], everyDays: -1,
        stock: "lots", doseLog: [{ date: TODAY, time: "08:00", status: "hacked" }] }],
      weights: [{ date: TODAY, kg: "1e309" }, { date: TODAY, kg: 4 }],
      expenses: [{ date: TODAY, amount: "NaN" }, { date: TODAY, amount: 2.675 }]
    })),
    settings: { proUnlocked: true, licenseKey: "fake", currency: "x" }
  };
  const result = C.importBackup(JSON.stringify(evil));
  assert.equal(result.ok, true);
  assert.equal(result.petCount, 60);
  for (const pet of result.state.pets) {
    assert.match(pet.id, /^[A-Za-z0-9_-]+$/);
    assert.equal(pet.photo, "");
    assert.equal(pet.documents[0].photo, "");
    assert.equal(pet.weights.length, 1);
    assert.equal(pet.expenses[0].amount, 2.68);
    assert.ok(!C.escapeHtml(pet.name).includes("<img"));
  }
  assert.equal(result.state.settings.proUnlocked, false);
  // Oversized, malformed, and wrong-app files fail closed.
  assert.equal(C.importBackup("{".repeat(100000)).ok, false);
  assert.equal(C.importBackup(JSON.stringify({ app: "Other", pets: [] })).ok, false);
  assert.equal(C.importBackup("x".repeat(C.LIMITS.importBytes + 1)).ok, false);
});

test("stress: many photos, serialization size, and quota proxy", () => {
  // 60 pet photos + 120 document photos at the app's stored-photo budget.
  const pets = Array.from({ length: 60 }, (_, i) => ({
    name: "PhotoPet " + i, photo: photo(120),
    documents: [0, 1].map((j) => ({ title: "Doc " + j, photo: photo(120) }))
  }));
  const state = C.sanitizeState({ pets });
  const summary = C.stateSummary(state);
  assert.equal(summary.photoCount, 180);
  const serialized = JSON.stringify(state);
  console.log(`photo stress: photos=${summary.photoCount} ` +
    `photoMB=${(summary.photoBytes / 1048576).toFixed(2)} ` +
    `serializedMB=${(serialized.length / 1048576).toFixed(2)} ` +
    `(typical localStorage quota is about 5 MB, so the app warns and ` +
    `keeps a persistent export prompt when a save fails)`);
  // A photo above the per-photo cap is rejected, not stored.
  const tooBig = C.sanitizeState({ pets: [{ name: "Big", photo: photo(1000) }] });
  assert.equal(tooBig.pets[0].photo, "");
});

test("stress: long session of dose/feeding mutations stays bounded", () => {
  const state = C.sampleState(TODAY);
  const med = state.pets[0].medicines[0];
  const started = Date.now();
  for (let i = 0; i < 60000; i++) {
    const day = C.addDays(TODAY, -(i % 400));
    C.setDose(med, day, i % 2 ? "08:00" : "20:00",
      ["given", "missed", "skipped", ""][i % 4]);
    if (i % 1000 === 0) {
      C.collectReminders(state, TODAY);
      C.searchAll(state, "milo");
      JSON.stringify(state);
    }
  }
  const elapsed = Date.now() - started;
  assert.ok(med.doseLog.length <= C.LIMITS.doseLogPerMed);
  const clean = C.sanitizeState(JSON.parse(JSON.stringify(state)));
  assert.equal(clean.pets.length, 2);
  console.log(`long-session: 20000 dose mutations in ${elapsed} ms, ` +
    `doseLog=${med.doseLog.length}`);
  assert.ok(elapsed < 60000, "long session " + elapsed);
});
