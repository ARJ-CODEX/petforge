/* Round-1 Qwen4-Max findings regressions (2026-12-22). Copyright (c) A.R.J.
   Verdict DO NOT SEND: export could exceed the import cap (irreversible
   backup), false success on cancel, storage/multi-tab silent loss.
   Evidence: E1 unit/static here; bridge/share/blob cancel, corrupt-copy
   save block, and unsaved-vs-other-tab behaviour are exercised in real
   Chromium by tests/browser-check.mjs (E2). Real phone NOT TESTED. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));

test("import cap is byte-accurate: multibyte backup over cap is refused", () => {
  const note = "🐾".repeat(4000);
  const pets = Array.from({ length: 60 }, (_, i) => ({
    id: "p" + i, name: "P" + i, notes: note,
    weights: Array.from({ length: 100 }, (_, j) => ({
      id: "w" + j, date: "2026-01-01", kg: 1, notes: note }))
  }));
  const text = Core.exportBackup(Core.sanitizeState({ pets }));
  assert.ok(text.length < Core.LIMITS.importBytes,
    "characters alone are under the cap (the old check passed this)");
  assert.ok(Core.byteLength(text) > Core.LIMITS.importBytes,
    "UTF-8 bytes are over the cap");
  const result = Core.importBackup(text);
  assert.equal(result.ok, false, "own oversized export is refused honestly");
});

test("import refuses a state whose re-export would exceed the cap", () => {
  // Near-cap file with no wrapper/settings: this build's export adds
  // both, so accepting it would trap the only copy of the records.
  const photo = "data:image/jpeg;base64," + "A".repeat(888800);
  const pets = Array.from({ length: 36 }, (_, i) => ({
    id: "p" + i, name: "P" + i, photo }));
  const raw = JSON.stringify({ pets });
  assert.ok(Core.byteLength(raw) <= Core.LIMITS.importBytes,
    "fixture file itself fits the import cap");
  const result = Core.importBackup(raw);
  assert.equal(result.ok, false);
  assert.match(result.error, /too large to restore safely/);
});

test("every accepted import re-exports within the import cap", () => {
  const state = Core.sampleState("2026-12-22");
  const first = Core.importBackup(Core.exportBackup(state));
  assert.equal(first.ok, true);
  assert.ok(Core.backupByteLength(first.state) <= Core.LIMITS.importBytes);
  const second = Core.importBackup(Core.exportBackup(first.state));
  assert.equal(second.ok, true, "round-trip stays re-importable");
  assert.equal(second.petCount, first.petCount);
});

test("import reports dropped photos and log entries, not just records", () => {
  const doseLog = Array.from({ length: 2100 }, (_, i) => ({
    date: "20" + String(20 + Math.floor(i / 365)).padStart(2, "0") +
      "-" + String(1 + Math.floor((i % 365) / 31)).padStart(2, "0") +
      "-" + String(1 + (i % 28)).padStart(2, "0"),
    time: "08:00", status: "given" }));
  const backup = { app: "PetForge", kind: "petforge-backup", version: 1,
    pets: [{ id: "p1", name: "A",
      photo: "data:image/jpeg;base64," + "A".repeat(900001),
      documents: [{ id: "d1", title: "x", photo: "https://example.invalid/x.png" }],
      medicines: [{ id: "m1", name: "M", times: ["08:00"], doseLog }] }] };
  const result = Core.importBackup(JSON.stringify(backup));
  assert.equal(result.ok, true);
  assert.equal(result.droppedPhotos, 2, "oversized + remote photos counted");
  assert.ok(result.droppedLogEntries >= 100,
    "dose-log entries over the cap counted, got " + result.droppedLogEntries);
});

test("newer-version and wrong-kind backups are refused, not stripped", () => {
  const newer = Core.importBackup(JSON.stringify(
    { app: "PetForge", kind: "petforge-backup", version: 99,
      pets: [{ id: "p", name: "A", futureField: 1 }] }));
  assert.equal(newer.ok, false);
  assert.match(newer.error, /newer PetForge version/);
  const wrongKind = Core.importBackup(JSON.stringify(
    { app: "PetForge", kind: "other-backup", version: 1,
      pets: [{ id: "p", name: "A" }] }));
  assert.equal(wrongKind.ok, false);
});

test("cancel paths never claim success (blob, share, stray callback)", () => {
  const app = read("app.js");
  assert.match(app, /Download started for/,
    "blob download only claims it started");
  assert.doesNotMatch(app, /a\.click\(\); a\.remove\(\);[\s\S]{0,200}toast\(done\)/,
    "no success toast right after a blob click the user may cancel");
  assert.match(app, /Share cancelled\. No file was saved/,
    "share cancel is honest");
  assert.doesNotMatch(app, /Nothing was written/,
    "share cancel does not deny the temporary cache copy");
  assert.match(app, /Backup shared\. Keep the shared file somewhere safe\./,
    "completed share is not overstated as a verified save");
  assert.match(app, /if \(!exportBusy\) return; \/\/ stray callback/,
    "stray save callback cannot claim success");
  assert.match(app, /Export result unknown/,
    "bridge timeout reports unknown, not silent clearing");
  assert.match(app, /staleExportCallbacks/,
    "late bridge callback cannot complete a newer export");
});

test("storage/multi-tab guards: preserved copy, unsaved, auto-backup", () => {
  const app = read("app.js");
  assert.match(app, /function preserveRaw\(raw\)/,
    "preserved copy storage is verified, not assumed");
  assert.match(app, /never overwrite an older preserved copy/);
  assert.match(app, /lastSaveFailure = "preserved"/,
    "save refuses to destroy the only unreadable copy");
  assert.match(app, /Discard preserved copy/,
    "explicit escape hatch instead of silent destruction");
  assert.match(app, /unsavedChanges && !force/,
    "other-tab reload cannot discard unsaved changes silently");
  assert.match(app, /Discard unsaved and reload/,
    "user explicitly chooses to discard unsaved changes");
  assert.match(app, /Automatic backup could not be stored/,
    "sample/delete-all warn when the automatic backup failed");
  assert.match(app, /A stale tab must not overwrite the automatic backup/);
  assert.match(app, /!Array\.isArray\(parsed\.state\.pets\)/,
    "damaged automatic backup reads as none, not empty state");
  assert.match(app, /exportBudgetError/,
    "growth past the re-importable backup size is refused up front");
  assert.match(app, /too large to re-import/,
    "oversized legacy export warns instead of claiming success");
  assert.match(app, /const livePet = petById\(pet\.id\)/,
    "forms re-resolve the pet after an other-tab reload");
  assert.match(app, /Your entries are still in this form/,
    "conflict keeps typed form values instead of losing them");
});
