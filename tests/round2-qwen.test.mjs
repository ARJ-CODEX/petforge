/* Round-2 Qwen4-Max audit regressions (2026-12-22). Copyright (c) A.R.J.
   Verdict DO NOT SEND, no Critical, High 1; the reviewer chat text was
   not accessible to this agent, so these pin the verified findings of
   a deep adversarial audit of the round-2 dump source instead.
   Evidence: E1 unit/static here; photo-pending save, settings-dirty
   Back, and share-temp retention are exercised in real Chromium by
   tests/browser-check.mjs (E2). Real phone/Windows NOT TESTED. */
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

test("every script index.html loads is staged, packaged, and cached", () => {
  const index = read("index.html");
  const scripts = [...index.matchAll(/<script src="([^"]+)"/g)]
    .map((m) => m[1]);
  assert.ok(scripts.includes("locale-en.js"), "fixture sanity");
  const stage = read("mobile/scripts/stage-web.mjs");
  const desktop = JSON.parse(read("desktop/package.json"));
  const sw = read("sw.js");
  for (const script of scripts) {
    assert.ok(stage.includes('"' + script + '"'),
      "Android staging copies " + script);
    assert.ok(desktop.build.files.includes("../" + script),
      "Windows package includes " + script);
    assert.ok(sw.includes('"' + script + '"'),
      "offline shell caches " + script);
  }
});

test("backup export never carries the Pro license key", () => {
  const body = "ABCD1234EFGH";
  const key = "PF-ABCD-1234-EFGH-" + Core.licenseChecksum(body);
  const state = Core.sanitizeState({ pets: [{ name: "A" }],
    settings: { licenseKey: key, proUnlocked: true } });
  assert.equal(state.settings.proUnlocked, true, "fixture key is valid");
  const text = Core.exportBackup(state);
  assert.ok(!text.includes(key), "exported backup contains no license key");
  const back = Core.importBackup(text);
  assert.equal(back.ok, true);
  assert.equal(back.state.settings.licenseKey, "");
  assert.equal(back.state.settings.proUnlocked, false);
  // Neighbor: records and other settings still round-trip.
  assert.equal(back.petCount, 1);
  const app = read("app.js");
  assert.match(app, /function keepDeviceLicense\(nextState\)/,
    "import/sample/delete-all keep the on-device license");
  assert.equal((app.match(/keepDeviceLicense\(/g) || []).length, 5,
    "helper plus import, sample, delete-all, and auto-restore callers");
});

test("search cap note is honest at exactly 200 matches", () => {
  const exact = Core.sanitizeState({ pets: [{ name: "A",
    vaccines: Array.from({ length: 200 }, (_, i) => ({ name: "Needle" + i })) }] });
  assert.equal(Core.searchAll(exact, "needle").length, 200);
  const over = Core.sanitizeState({ pets: [{ name: "A",
    vaccines: Array.from({ length: 250 }, (_, i) => ({ name: "Needle" + i })) }] });
  assert.equal(Core.searchAll(over, "needle").length, 201,
    "one extra hit proves more exist");
  const app = read("app.js");
  assert.match(app, /hits\.length > 200/, "note only when truncated");
  assert.match(app, /hits\.slice\(0, 200\)\.map/, "display stays capped");
});

test("emergency summary vaccine list matches its shortening note", () => {
  const pet = Core.sanitizePet({ name: "A",
    vaccines: Array.from({ length: 205 }, (_, i) => ({ name: "V" + i })) });
  const text = Core.emergencySummary(pet, "2026-12-22");
  assert.ok(text.includes("- V199:"), "first 200 vaccines listed");
  assert.ok(!text.includes("- V204:"), "list is actually shortened");
  assert.match(text, /Long lists are shortened here/);
  const small = Core.sanitizePet({ name: "B",
    vaccines: [{ name: "Rabies" }] });
  assert.ok(Core.emergencySummary(small, "2026-12-22").includes("- Rabies:"),
    "neighbor: short lists stay complete");
});

test("import quota retry cannot overwrite another tab or drop the safety copy", () => {
  const app = read("app.js");
  assert.match(app,
    /!saved && backedUp && lastSaveFailure === "quota" &&/,
    "retry without the automatic backup is quota-only");
  assert.doesNotMatch(app,
    /if \(!saved && backedUp &&\s*\n\s*localStorage\.getItem\(STORE_KEY\) === lastKnownRaw\)/,
    "the old retry also fired after a multi-tab conflict");
});

test("photo reduction cannot be saved past or overwritten by a stale pick", () => {
  const app = read("app.js");
  assert.match(app, /let photoPending = false/);
  assert.match(app, /if \(photoPending \|\| attachmentPending > 0\) \{/,
    "submit waits for the chosen photo instead of saving without it");
  assert.match(app, /photo or attachment is still being prepared/);
  assert.match(app, /if \(generation !== photoGeneration\) return;/,
    "a slower earlier pick cannot overwrite a newer one");
  assert.match(app, /photoGeneration\+\+; photoPending = false;/,
    "removing the photo cancels a pending reduction");
});

test("settings-dirty Back asks, feeding log is capped, share temp is kept", () => {
  const app = read("app.js");
  const back = app.slice(app.indexOf('$("#backBtn").addEventListener'));
  assert.match(back.slice(0, 500), /settingsFormDirty\(\)/,
    "the Back button asks before discarding preferences, like nav");
  assert.match(app, /\.slice\(-C\.LIMITS\.doseLogPerMed\);/,
    "feeding log growth is capped like the dose log");
  assert.match(app, /let lastSharedTemp = "";/);
  assert.match(app, /if \(!shareCompleted\)\s*\n\s*fs\.deleteFile/,
    "only a cancelled/failed share deletes its temporary copy");
  assert.match(app, /revokeObjectURL\(url\), 60000\)/,
    "blob URL outlives a slow save dialog");
});

test("form limits match sanitizer caps; times are validated, not dropped", () => {
  const app = read("app.js");
  assert.match(app, /field\.maxlength \|\| 500/);
  for (const needle of ['label: "Name", required: true, maxlength: 80',
      'label: "Microchip number", maxlength: 40',
      'label: "Emergency contact", maxlength: 200',
      'label: "Reason", maxlength: 300'])
    assert.ok(app.includes(needle), "form cap present: " + needle);
  assert.match(app, /Enter at most 8 times per day\./);
  assert.match(app, /Each time may be entered only once\./);
});

test("docs claims match the build: plugins, npm ci, Windows reminders", () => {
  const readme = read("README.md");
  assert.doesNotMatch(readme, /npm install/,
    "install instructions use the lockfiles");
  assert.match(readme, /filesystem, and share plugins/);
  for (const f of ["GUIDE.md", "guide.js"]) {
    const text = read(f);
    assert.doesNotMatch(text, /On Android and Windows, PetForge schedules/,
      f + " does not claim scheduled Windows reminders");
    assert.match(text, /on Windows, it can show a reminder when the app opens/);
    assert.match(text, /not your Pro license key/);
  }
});
