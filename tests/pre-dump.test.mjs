/* Pre-dump hardening regressions (2026-12-22). Copyright (c) A.R.J.
   Evidence: E1 unit/static here; the export bridge, delete-form, Undo
   interim, corrupt-tab recovery, modal inert/scroll-lock, and settings
   dirty-nav behaviours are exercised in real Chromium by
   tests/browser-check.mjs (E2). Real-phone export stays NOT TESTED. */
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

test("lockfiles beside every manifest, versions coherent", () => {
  for (const dir of [".", "mobile", "desktop"]) {
    const pkg = JSON.parse(read(path.join(dir, "package.json")));
    const lock = JSON.parse(read(path.join(dir, "package-lock.json")));
    assert.equal(lock.name, pkg.name, dir + " lockfile name");
    assert.equal(lock.version, pkg.version, dir + " lockfile version");
    assert.equal(lock.packages[""].version, pkg.version, dir + " root entry");
    for (const dep of Object.keys(pkg.dependencies || {}))
      assert.ok(lock.packages["node_modules/" + dep],
        dir + " lockfile pins " + dep);
    for (const dep of Object.keys(pkg.devDependencies || {}))
      assert.ok(lock.packages["node_modules/" + dep],
        dir + " lockfile pins dev " + dep);
  }
});

test("workflows install from lockfiles, browser checks wired into CI", () => {
  for (const wf of ["test.yml", "android.yml", "windows.yml"]) {
    const text = read(".github/workflows/" + wf);
    assert.match(text, /npm ci/, wf + " uses npm ci");
    assert.doesNotMatch(text, /npm install/, wf + " has no floating install");
    assert.match(text, /cache-dependency-path: .*package-lock\.json/,
      wf + " cache key points at a real lockfile");
  }
  assert.match(read(".github/workflows/test.yml"), /browser-check\.mjs/,
    "browser suite runs in CI, not manual only");
});

test(".gitignore covers signing/build output, never lockfiles or source", () => {
  const lines = read(".gitignore").split("\n").map((l) => l.trim());
  for (const need of ["node_modules/", "*.keystore", "*.jks", ".env",
      "mobile/android/", "desktop/dist/"])
    assert.ok(lines.includes(need), ".gitignore covers " + need);
  assert.ok(!lines.some((l) => /package-lock/.test(l)),
    "lockfiles must stay committable");
  assert.ok(!lines.some((l) => l === "*.js" || l === "app.js"),
    "source must stay committable");
});

test("Android export: native save/share path, no blob-only or file:// share", () => {
  const app = read("app.js");
  const mobile = JSON.parse(read("mobile/package.json"));
  assert.ok(mobile.dependencies["@capacitor/filesystem"],
    "Filesystem plugin declared");
  assert.ok(mobile.dependencies["@capacitor/share"], "Share plugin declared");
  assert.match(app, /PetForgeNative/, "native save bridge used");
  assert.match(app, /__petforgeSaved/, "save result callback handled");
  assert.match(app, /files: \[written\.uri\]/,
    "Share receives files:[uri]");
  assert.doesNotMatch(app, /share\(\{[^}]*url:/,
    "Share.share with a url (incl. file://) is forbidden");
  assert.doesNotMatch(app, /toast\("Backup exported\."\)\s*;\s*\}/,
    "no immediate success toast after starting an export");
  assert.match(app, /no file was saved/,
    "native shell without a save path refuses honestly");
});

test("vaccine reminders are not silently capped at 200 per pet", () => {
  const state = Core.sampleState("2026-12-22");
  const pet = state.pets[0];
  pet.vaccines = Array.from({ length: 250 }, (_, i) => ({
    id: "vac-" + i, name: "V" + i, dateGiven: "2026-01-01",
    nextDue: i === 249 ? "2026-12-20" : "2027-06-01",
    clinic: "", batch: "", notes: ""
  }));
  const reminders = Core.collectReminders(
    { pets: [pet], settings: state.settings }, "2026-12-22");
  assert.ok(reminders.some((r) => r.title === "V249 vaccine"),
    "the 250th vaccine still produces its overdue reminder");
});

test("desktop shell restricts navigation and external links", () => {
  const main = read("desktop/main.js");
  assert.match(main, /will-navigate/);
  assert.match(main, /appDirUrl/, "navigation limited to the app folder");
  assert.match(main, /github\\\.com\\\/ARJ-CODEX/,
    "external links limited to the official A.R.J page");
  assert.doesNotMatch(main, /startsWith\("file:\/\/"\)/,
    "any local file must not be navigable");
});
