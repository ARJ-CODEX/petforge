/* Round-3 Qwen audit regressions (2026-12-22). Copyright (c) A.R.J.
   Verdict split GO/NO-GO = not SEND, Critical 0. Findings verified
   against source before fixing:
   (1) old-photo loss: save() itself trims nothing, but sanitizing
       stored data silently dropped photos over today's cap, and the
       next routine save then destroyed the only copy.
   (2) heavy sync save: every action re-serialized the whole photo
       state and TextEncoder-encoded it just to measure it; quota
       failure was already reported honestly and stays pinned here.
       No save happens per keystroke (form input only marks dirty).
   (3) decode concurrency: photo picks decoded with no limit and no
       decoded-dimension guard.
   Evidence: E1 unit/behavioral here. Real phone/Windows NOT TESTED. */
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

const photo = (chars) =>
  "data:image/jpeg;base64," + "A".repeat(chars);

test("autosave path preserves old photos: dropped-on-load photos are counted and preserved", () => {
  const oldPhoto = photo(Core.LIMITS.photoBytes + 1000); // over today's cap
  const keptPhoto = photo(1000);
  const raw = { app: "PetForge", version: 1, pets: [
    { id: "pet-a", name: "Old", photo: oldPhoto,
      documents: [{ id: "doc-a", title: "Cert", photo: oldPhoto },
        { id: "doc-b", title: "Card", photo: keptPhoto }] },
    { id: "pet-b", name: "New", photo: keptPhoto }
  ], settings: {} };
  const clean = Core.sanitizeState(raw);
  assert.equal(Core.droppedPhotoCount(raw, clean), 2,
    "both oversized old photos are reported, kept ones are not");
  assert.equal(clean.pets[0].photo, "", "oversized photo not kept in state");
  assert.equal(clean.pets[1].photo, keptPhoto, "neighbor: valid photo kept");
  assert.equal(clean.pets[0].documents[1].attachments[0].photo, keptPhoto, "legacy document photo migrated to first attachment");
  assert.equal(Core.droppedPhotoCount(clean, clean), 0,
    "already-clean state drops nothing on the next save");
  // A routine save serializes the whole state and trims no photos.
  const serialized = JSON.stringify(clean);
  assert.ok(serialized.includes(keptPhoto),
    "save serialization keeps every photo still in state");
  const app = read("app.js");
  assert.match(app, /const droppedPhotos = C\.droppedPhotoCount\(parsed, clean\);/);
  assert.match(app, /preserveRaw\(raw\);[\s\S]{0,400}saved photo\(s\) could not be kept/,
    "exact stored bytes are preserved before any save can overwrite them");
  assert.match(app, /if \(preservedRaw && !preservedStored && current === preservedRaw\)/,
    "save stays blocked until the preserved copy is safe or discarded");
  assert.match(app, /Download preserved copy/,
    "the user can download the preserved old photos");
});

test("save size guard is exact without encoding the whole state, quota stays honest", () => {
  for (const text of ["", "abc", "é".repeat(50), "🐾".repeat(50),
      "aé🐾".repeat(40), photo(5000)]) {
    for (const limit of [0, 1, 10, 100, 1000, 100000]) {
      assert.equal(Core.exceedsByteLimit(text, limit),
        Core.byteLength(text) > limit,
        "exceedsByteLimit matches byteLength at limit " + limit);
    }
  }
  const app = read("app.js");
  assert.match(app,
    /C\.exceedsByteLimit\(serialized, C\.LIMITS\.importBytes - 1024\)/,
    "save() no longer TextEncoder-encodes the whole photo state");
  assert.doesNotMatch(app, /C\.byteLength\(serialized\)/,
    "the full-state encode on every save is gone");
  assert.match(app, /const base = \(!unsavedChanges && lastKnownRaw\)/,
    "budget check reuses stored bytes instead of re-serializing state");
  // Quota/error honesty (pre-existing, pinned against regression):
  assert.match(app, /lastSaveFailure = "quota";\s*\n\s*unsavedChanges = true;/);
  assert.match(app, /Storage is full, so the latest change is NOT saved/);
  assert.match(app, /if \(unsavedChanges \|\| dirtyForm\)/,
    "closing with unsaved changes still warns instead of losing data");
  assert.doesNotMatch(app, /addEventListener\("input"[^)]*save\(\)/,
    "no save per keystroke");
});

test("photo decode concurrency is capped at two, FIFO, with a dimension guard", async () => {
  const run = Core.createConcurrencyLimiter(2);
  let active = 0, peak = 0;
  const started = [], finished = [];
  await Promise.all([0, 1, 2, 3, 4].map((i) => new Promise((resolve) => {
    run((release) => {
      active++; peak = Math.max(peak, active); started.push(i);
      setTimeout(() => {
        active--; finished.push(i); release(); resolve();
      }, 5 + i);
    });
  })));
  assert.equal(peak, 2, "never more than two decodes at once");
  assert.deepEqual(started, [0, 1, 2, 3, 4], "queued decodes start FIFO");
  assert.deepEqual(finished.slice().sort(), [0, 1, 2, 3, 4],
    "every queued decode eventually runs");
  // Double release must not admit extra jobs.
  const run1 = Core.createConcurrencyLimiter(1);
  let active1 = 0, peak1 = 0;
  await Promise.all([0, 1].map(() => new Promise((resolve) => {
    run1((release) => {
      active1++; peak1 = Math.max(peak1, active1);
      setTimeout(() => { active1--; release(); release(); resolve(); }, 5);
    });
  })));
  assert.equal(peak1, 1, "double release cannot break the cap");

  assert.equal(Core.photoDimensionsOk(8064, 6048), true,
    "current phone-camera photos still work");
  assert.equal(Core.photoDimensionsOk(20000, 5000), true, "100 MP boundary");
  assert.equal(Core.photoDimensionsOk(20001, 10), false, "absurd width refused");
  assert.equal(Core.photoDimensionsOk(12000, 12000), false,
    "decompression-bomb pixel count refused");
  assert.equal(Core.photoDimensionsOk(0, 100), false);
  assert.equal(Core.photoDimensionsOk(NaN, 100), false);

  const app = read("app.js");
  assert.match(app, /const photoDecodeGate = C\.createConcurrencyLimiter\(2\);/);
  assert.match(app, /photoDecodeGate\(\(release\) => \{/);
  assert.match(app, /if \(!C\.photoDimensionsOk\(img\.width, img\.height\)\)/);
  assert.match(app, /That image's dimensions are too large\./);
  assert.equal((app.match(/loading="lazy" decoding="async"/g) || []).length, 4,
    "pet, switcher, document, and attachment photos decode lazily and async");
});
