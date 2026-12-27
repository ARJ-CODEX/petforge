import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../core.js");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("ICS cap keeps newest events, drops older", () => {
  const pet = { id: "p1", name: "Rex", appointments: [], vaccines: [] };
  for (let i = 0; i < 5; i++)
    pet.appointments.push({ id: "a" + i, title: "Visit" + i,
      date: "2026-01-0" + (i + 1), time: "", status: "scheduled" });
  const ics = C.buildIcs([pet], { cap: 2 });
  assert.equal(ics.count, 2); assert.equal(ics.truncated, 3);
  assert.match(ics.text, /Visit4/); assert.match(ics.text, /Visit3/);
  assert.doesNotMatch(ics.text, /Visit0/);
});
test("vaccination date given is not fabricated as today", () => {
  assert.match(app, /dateGiven: ""/);
  assert.doesNotMatch(app, /dateGiven: today/);
});
test("export callback ambiguity unblocks instead of permanent busy", () => {
  assert.match(app, /Ambiguous: this may be the timed-out/);
  assert.match(app, /exportBusy = false; pendingExportMessage = "";/);
});
test("storage import guards localStorage access", () => {
  assert.match(app, /try \{ storedNow = localStorage\.getItem\(STORE_KEY\); \}/);
});
