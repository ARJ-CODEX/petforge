/* MiniMax DO NOT SEND round: large-PDF base64 truncation, footer NaN,
   ICS UID collision, template recurrence, Windows link allowlist. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../core.js");
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const TODAY = "2026-12-27";
function petWith(extra) {
  return C.sanitizePet(Object.assign({ id: "pet-1", name: "Milo",
    species: "Dog", birthDate: "2024-01-01" }, extra || {}));
}

test("large PDF >32KB: base64 round-trips byte-exact, no mid padding", () => {
  const pet = petWith({ expenses: Array.from({ length: 800 }, (_, i) => ({
    id: "e" + i, date: "2026-01-01", amount: 1, category: "Food",
    description: "x".repeat(200) })) });
  const pdf = C.buildVetPdf(pet, { today: TODAY });
  assert.ok(pdf.byteLength > 32768, "fixture really is large: " + pdf.byteLength);
  assert.equal(pdf.base64.length % 4, 0);
  assert.ok(!pdf.base64.slice(0, -2).includes("="), "no padding mid-string");
  const decoded = Buffer.from(pdf.base64, "base64");
  assert.equal(decoded.length, pdf.byteLength, "decoder does not truncate");
  assert.ok(decoded.toString("latin1").endsWith("%%EOF\n"));
  // Browser btoa path (chunked) must agree with Node Buffer path.
  const bin = decoded.toString("binary");
  globalThis.btoa = (s) => Buffer.from(s, "binary").toString("base64");
  try { assert.equal(C.binaryToBase64(bin), pdf.base64); }
  finally { delete globalThis.btoa; }
  for (const n of [32765, 32766, 32767, 32768, 65532, 65533, 100000]) {
    const raw = "A".repeat(n);
    globalThis.btoa = (s) => Buffer.from(s, "binary").toString("base64");
    try {
      const enc = C.binaryToBase64(raw);
      assert.equal(Buffer.from(enc, "base64").length, n, "size " + n);
    } finally { delete globalThis.btoa; }
  }
});

test("PDF footer shows pet name, never NaN", () => {
  const pdf = C.buildVetPdf(petWith({}), { today: TODAY });
  const text = Buffer.from(pdf.base64, "base64").toString("latin1");
  assert.ok(!text.includes("NaN"));
  assert.ok(text.includes("PetForge - Milo - page 1 of"));
});

test("app refuses corrupt base64 before any save/share (no false success)", () => {
  const app = read("app.js");
  assert.ok(app.includes("text.length % 4 !== 0"));
  assert.ok(app.includes("nothing was saved"));
});

test("ICS UIDs cannot collide across hyphen-ambiguous ids", () => {
  const p1 = C.sanitizePet({ id: "a-b", name: "A", appointments: [
    { id: "c", title: "X", date: "2027-01-01", status: "scheduled" }] });
  const p2 = C.sanitizePet({ id: "a", name: "B", appointments: [
    { id: "b-c", title: "Y", date: "2027-01-02", status: "scheduled" }],
    vaccines: [{ id: "b", name: "Rabies", nextDue: "2027-02-01" }] });
  const uids = C.buildIcs([p1, p2], {}).text.match(/UID:[^\r]+/g);
  assert.equal(uids.length, 3);
  assert.equal(new Set(uids).size, 3, "all UIDs distinct: " + uids);
});

test("template recurrence: repeatDays stored, RRULE, roll-forward, next on done", () => {
  const pet = petWith({});
  const rec = C.buildTemplateAppointment(pet, "annual-check", TODAY);
  assert.equal(rec.repeatDays, 365);
  pet.appointments.push(rec);
  const ics = C.buildIcs([pet], {});
  assert.ok(ics.text.includes("RRULE:FREQ=DAILY;INTERVAL=365"));
  // Overdue recurring occurrence rolls to next cycle, not permanent.
  const overdue = Object.assign({}, rec, { date: "2024-01-10" });
  assert.equal(C.nextOccurrenceDate(overdue, TODAY), "2027-01-09");
  const state = { pets: [petWith({ appointments: [overdue] })],
    settings: { reminderSoonDays: 14 } };
  const reminders = C.collectReminders(state, TODAY);
  // Exactly one missed occurrence stays visible; older cycles do not pile up.
  assert.equal(reminders.filter((r) => r.state === "overdue" &&
    r.recordId === overdue.id).length, 1);
  // Planned check counts an overdue scheduled template (no duplicates).
  const tpl = C.careTemplates(state.pets[0], TODAY)
    .find((t) => t.id === "annual-check");
  assert.equal(tpl.planned, true);
  // Marking done creates next occurrence from completion date.
  const next = C.nextRecurringAppointment(
    Object.assign({}, rec, { date: "2026-12-20" }), TODAY);
  assert.equal(next.date, "2027-12-27");
  assert.equal(next.status, "scheduled");
  assert.notEqual(next.id, rec.id);
  assert.equal(C.nextRecurringAppointment({ repeatDays: 0 }, TODAY), null);
  // repeatDays survives sanitize/backup round-trip, hostile clamped.
  const rt = petWith({ appointments: [{ id: "a1", title: "Check",
    date: "2027-01-01", status: "scheduled", repeatDays: 90 }] });
  assert.equal(rt.appointments[0].repeatDays, 90);
  const hostile = petWith({ appointments: [{ id: "a2", title: "Check",
    date: "2027-01-01", repeatDays: 99999 }] });
  assert.equal(hostile.appointments[0].repeatDays, 0);
  const app = read("app.js");
  assert.ok(app.includes("nextRecurringAppointment(clean"));
  assert.ok(app.includes("Next reminder scheduled for"));
});

test("Windows desktop allowlist covers all three A.R.J links only", () => {
  const main = read("desktop/main.js");
  for (const host of ["github\\.com\\/ARJ-CODEX", "arj-apps\\.pages\\.dev",
    "arj-donate\\.pages\\.dev"])
    assert.ok(main.includes(host), host + " allowed");
  assert.ok(main.includes("setWindowOpenHandler"));
  assert.ok(!/openExternal\(url\)\s*;\s*return \{ action: "allow"/.test(main));
});
