import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../core.js");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const ci = readFileSync(new URL("../.github/workflows/android.yml", import.meta.url), "utf8");
const TODAY = "2026-12-27";
const photo = "data:image/jpeg;base64," + Buffer.from([0xff,0xd8,0xff,0xd9]).toString("base64");

test("medicine startDate is never fabricated; PDF says not recorded", () => {
  const pet = C.sanitizePet({ name: "Rex", medicines: [
    { name: "M", times: ["08:00"], doseLog: [] },
    { name: "N", times: ["08:00"], startDate: "bogus", doseLog: [] }] });
  assert.equal(pet.medicines[0].startDate, "");
  assert.equal(pet.medicines[1].startDate, "");
  const lines = C.vetRecordLines(pet, TODAY, {}, "09:00")
    .find((x) => x.title === "Medicines").lines.join("\n");
  assert.match(lines, /start date not recorded/);
  assert.doesNotMatch(lines, new RegExp("from " + TODAY));
  assert.equal(C.adherence(pet.medicines[0], TODAY, 30, "09:00").percent, null);
});
test("PDF adherence matches card: dose later today not yet counted", () => {
  const med = { name: "M", dose: "1", times: ["08:00", "20:00"], everyDays: 1,
    startDate: TODAY, endDate: "", active: true, stock: "",
    doseLog: [{ date: TODAY, time: "08:00", status: "given" }], attachments: [] };
  const card = C.adherence(med, TODAY, 30, "09:00");
  assert.deepEqual([card.given, card.scheduled, card.percent], [1, 1, 100]);
  const pet = C.sanitizePet({ name: "Rex", medicines: [med] });
  const lines = C.vetRecordLines(pet, TODAY, {}, "09:00")
    .find((x) => x.title === "Medicines").lines.join("\n");
  assert.match(lines, /adherence 30 days 100% \(1\/1\)/);
});
test("missed recurring occurrence stays overdue beside next", () => {
  const state = C.sanitizeState({ pets: [{ name: "Rex", appointments: [
    { title: "Check", date: "2026-12-01", status: "scheduled", repeatDays: 30 }] }] });
  const items = C.collectReminders(state, TODAY, 14)
    .filter((i) => i.kind === "appointment");
  assert.ok(items.some((i) => i.state === "overdue" && /missed occurrence/.test(i.title)));
  assert.ok(items.some((i) => i.date === "2026-12-31"));
});
test("next occurrence carries attachments; cap warns instead of silent", () => {
  const next = C.nextRecurringAppointment({ title: "Check", date: TODAY,
    status: "done", repeatDays: 30,
    attachments: [{ id: "a1", name: "x.jpg", photo }] }, TODAY);
  assert.equal(next.attachments.length, 1);
  assert.notEqual(next.attachments[0].id, "a1");
  assert.match(app, /Next occurrence was NOT scheduled/);
  assert.match(app, /attachments were not copied/);
});
test("C1: editing a record cannot lose attachments to pet budget trim", () => {
  const rec = C.sanitizeRecord("expenses", { date: TODAY, amount: 5,
    category: "Other", attachments: [{ id: "a1", name: "x.jpg", photo }] });
  assert.equal(rec.attachments.length, 1);
  
  assert.match(app, /C\.sanitizeRecord\(kind, data\)/);
});
test("C5: CI signs release APK and generates SHA256SUMS, never unsigned", () => {
  assert.match(ci, /APKSIGNER.*sign/);
  assert.match(ci, /sha256sum "PetForge-\$\(node -p .*version.*\)-android\.apk" > SHA256SUMS/);
  assert.match(ci, /refusing to publish an unsigned APK/);
  assert.doesNotMatch(ci, /assembleDebug/);
});
