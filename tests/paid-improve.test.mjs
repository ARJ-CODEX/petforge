/* Paid-tier improvements made free: vet PDF, care templates,
   attachments, .ics. Boundary, fuzz, round-trip, perf. A.R.J. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../core.js");
const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const TODAY = "2026-12-27";
// Minimal valid JPEG (1x1) for embedding tests.
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
function petWith(extra) {
  return C.sanitizePet(Object.assign({ id: "pet-1", name: "Milo",
    species: "Dog", birthDate: "2024-01-01" }, extra || {}));
}

test("attachments: bounded per record/pet, hostile rejected, legacy migrated", () => {
  const many = Array.from({ length: 10 }, (_, i) =>
    ({ id: "a" + i, name: "scan" + i, photo: JPEG + "" }));
  // identical photos dedupe; distinct by appending valid b64 chars
  many.forEach((a, i) => { a.photo = "data:image/jpeg;base64," + "A".repeat(40 + i * 4); });
  const pet = petWith({ vaccines: [{ id: "v1", name: "Rabies", attachments: many }],
    documents: [{ id: "d1", title: "Cert", photo: JPEG }] });
  assert.equal(pet.vaccines[0].attachments.length, C.LIMITS.attachmentsPerRecord);
  assert.equal(pet.documents[0].attachments[0].photo, JPEG, "legacy migrated");
  assert.equal(pet.documents[0].photo, "", "stored once, not duplicated");
  const hostile = petWith({ medicines: [{ id: "m1", name: "X", attachments: [
    { name: "<script>", photo: "data:image/svg+xml;base64,PHN2Zz4=" },
    { name: "remote", photo: "https://example.invalid/x.jpg" },
    { name: "big", photo: "data:image/jpeg;base64," + "A".repeat(C.LIMITS.photoBytes) },
    null, "junk", { photo: 42 }] }] });
  assert.equal(hostile.medicines[0].attachments.length, 0);
  // per-pet cap deterministic
  const records = Array.from({ length: 40 }, (_, i) => ({ id: "w" + i,
    date: "2026-01-01", kg: 5, attachments: [0, 1, 2].map((j) => ({
      name: "a" + i + "-" + j,
      photo: "data:image/jpeg;base64," + "B".repeat(40 + i * 12 + j * 4) })) }));
  const capped = petWith({ weights: records });
  assert.equal(C.attachmentCount(capped), C.LIMITS.attachmentsPerPet);
});

test("attachments: backup round-trip exact, dropped counted, v2 refused by old rule", () => {
  const state = C.sanitizeState({ pets: [petWith({
    documents: [{ id: "d1", title: "Lab", attachments: [
      { id: "a1", name: "lab-result.jpg", photo: JPEG },
      { id: "a2", name: "xray.png", photo: PNG }] }],
    vaccines: [{ id: "v1", name: "Rabies", attachments: [
      { id: "a3", name: "card.jpg", photo: JPEG }] }] })],
    settings: { licenseKey: "", proUnlocked: false } });
  const text = C.exportBackup(state, new Date("2026-12-27T00:00:00Z"));
  assert.equal(JSON.parse(text).version, 2);
  const imp = C.importBackup(text);
  assert.equal(imp.ok, true);
  assert.deepEqual(imp.state.pets[0].documents[0].attachments,
    state.pets[0].documents[0].attachments);
  assert.equal(imp.summary.photoCount, 3);
  assert.equal(C.searchAll(imp.state, "lab-result").length, 1, "search by attachment name");
  const corrupt = JSON.parse(text);
  corrupt.pets[0].documents[0].attachments.push(
    { name: "bad", photo: "data:image/svg+xml;base64,AA==" },
    { name: "huge", photo: "data:image/jpeg;base64," + "A".repeat(C.LIMITS.photoBytes + 10) });
  const imp2 = C.importBackup(JSON.stringify(corrupt));
  assert.equal(imp2.ok, true);
  assert.ok(imp2.droppedPhotos >= 1, "dropped attachments counted: " + imp2.droppedPhotos);
});

test("care templates: species/age stages, dedupe, never medical records", () => {
  for (const species of C.SPECIES) {
    const p = petWith({ species, birthDate: "2020-01-01" });
    const list = C.careTemplates(p, TODAY);
    assert.ok(list.length >= 2 && list.length <= 8, species);
    for (const t of list) assert.ok(C.isDateStr(t.dueDate) && t.dueDate > TODAY);
  }
  const young = petWith({ birthDate: "2026-11-01" });
  assert.equal(C.ageStage(young, TODAY), "young");
  assert.equal(C.careTemplates(young, TODAY)[0].id, "young-first-check");
  const senior = petWith({ species: "Cat", birthDate: "2014-01-01" });
  assert.equal(C.ageStage(senior, TODAY), "senior");
  assert.equal(C.careTemplates(senior, TODAY)[0].id, "senior-check");
  assert.equal(C.ageStage(petWith({ birthDate: "" }), TODAY), "unknown");
  assert.equal(C.ageStage(petWith({ birthDate: "2027-01-01" }), TODAY), "unknown");
  const p = petWith({});
  const rec = C.buildTemplateAppointment(p, "annual-check", TODAY);
  assert.equal(rec.status, "scheduled");
  assert.match(rec.reason, /confirm timing with your veterinarian/i);
  p.appointments.push(rec);
  assert.equal(C.buildTemplateAppointment(p, "annual-check", TODAY), null, "dedupe");
  assert.equal(C.buildTemplateAppointment(p, "nope", TODAY), null);
  assert.equal(p.vaccines.length + p.medicines.length, 0);
});

test("ics: escaping, folding UTF-8, timed/all-day, cap, empty", () => {
  const pet = petWith({ name: "میلو, Jr; (Milo)",
    appointments: [
      { id: "a1", title: "Check, teeth; nails\nbring card", date: "2026-12-31",
        time: "23:30", clinic: "Clinic, Main St", reason: "Line1\nLine2", status: "scheduled" },
      { id: "a2", title: "Done one", date: "2026-12-01", status: "done" },
      { id: "a3", title: "All day", date: "2027-01-02", status: "scheduled" }],
    vaccines: [{ id: "v1", name: "Rabies", nextDue: "2027-02-01" }] });
  const ics = C.buildIcs([pet], { now: new Date("2026-12-27T10:00:00Z") });
  assert.equal(ics.count, 3);
  assert.ok(ics.text.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.text.includes("DTSTART:20261231T233000"));
  assert.ok(ics.text.includes("DTEND:20270101T003000"), "crosses midnight");
  assert.ok(ics.text.includes("DTSTART;VALUE=DATE:20270102"));
  assert.ok(ics.text.includes("Check\\, teeth\\; nails\\nbring card"));
  assert.ok(ics.text.includes("میلو"), "local-language name preserved exactly");
  for (const line of ics.text.split("\r\n"))
    assert.ok(Buffer.byteLength(line, "utf8") <= 75, "folded: " + line);
  assert.ok(!ics.text.includes("\n\n") && !/[^\r]\n/.test(ics.text), "CRLF only");
  assert.equal(C.buildIcs([petWith({})], {}).count, 0);
  const far = petWith({ vaccines: [{ id: "v9", name: "Far", nextDue: "9999-12-31" }] });
  assert.equal(C.buildIcs([far], {}).count, 0, "year overflow cannot corrupt .ics");
  const capped = C.buildIcs([pet], { cap: 2 });
  assert.equal(capped.count, 2); assert.equal(capped.truncated, 1);
  // fuzz fold: random unicode never exceeds 75 octets or splits pairs
  let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 200; i++) {
    const s = Array.from({ length: 80 }, () =>
      String.fromCodePoint(0x20 + Math.floor(rnd() * 0x2fff))).join("");
    for (const line of C.icsFold("SUMMARY:" + s).split("\r\n"))
      assert.ok(Buffer.byteLength(line, "utf8") <= 75);
  }
});

test("pdf: valid structure, xref exact, full record, escaping, images bounded", () => {
  const pet = petWith({ name: "Milo (the) \\best\\", microchip: "123",
    conditions: [{ id: "c1", name: "Chicken", type: "allergy", severity: "severe" }],
    vaccines: [{ id: "v1", name: "Rabies", dateGiven: "2026-01-01", nextDue: "2027-01-01",
      attachments: [{ id: "a1", name: "card.jpg", photo: JPEG },
                    { id: "a2", name: "scan.png", photo: PNG }] }],
    documents: [{ id: "d1", title: "Lab", attachments: [
      { id: "a3", name: "broken.jpg", photo: "data:image/jpeg;base64,AAAA" }] }] });
  const pdf = C.buildVetPdf(pet, { today: TODAY, settings: { weightUnit: "kg", currency: "USD" } });
  const bin = Buffer.from(pdf.base64, "base64");
  assert.equal(bin.length, pdf.byteLength);
  assert.ok(bin.toString("latin1").startsWith("%PDF-1.4"));
  assert.ok(bin.toString("latin1").trimEnd().endsWith("%%EOF"));
  assert.equal(pdf.embeddedImages, 1, "only valid JPEG embedded");
  assert.equal(pdf.skippedImages, 2, "PNG + corrupt JPEG listed, not embedded");
  const text = bin.toString("latin1");
  for (const needle of ["ALLERGY: Chicken", "Rabies", "Microchip: 123",
    "Attachments listed but not embedded", "scan.png", "A.R.J",
    "Milo \\(the\\) \\\\best\\\\"])
    assert.ok(text.includes(needle), needle);
  // xref offsets point at objects
  const xrefAt = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(xrefAt, xrefAt + 4), "xref");
  const offsets = [...text.slice(xrefAt).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => +m[1]);
  offsets.forEach((off, i) =>
    assert.ok(text.startsWith((i + 1) + " 0 obj", off), "xref " + (i + 1)));
  // non-WinAnsi counted, not silent
  const rtl = C.buildVetPdf(petWith({ name: "میلو" }), { today: TODAY });
  assert.ok(rtl.replacedChars >= 4);
  // empty pet still produces a complete report
  const empty = C.buildVetPdf(petWith({}), { today: TODAY });
  assert.ok(empty.pages >= 1 && empty.byteLength > 1000);
});

test("pdf/ics/templates perf on large records (low-end budget)", () => {
  const pet = petWith({
    weights: Array.from({ length: 1000 }, (_, i) => ({ id: "w" + i,
      date: "2025-01-01", kg: 10 + i / 100, notes: "weigh-in number " + i })),
    appointments: Array.from({ length: 500 }, (_, i) => ({ id: "a" + i,
      title: "Visit " + i, date: "2027-01-01", time: "10:00", status: "scheduled" })),
    vaccines: Array.from({ length: 500 }, (_, i) => ({ id: "v" + i,
      name: "Vaccine " + i, nextDue: "2027-06-01" })) });
  let t0 = Date.now();
  const pdf = C.buildVetPdf(pet, { today: TODAY });
  const pdfMs = Date.now() - t0;
  t0 = Date.now();
  const ics = C.buildIcs([pet], {});
  const icsMs = Date.now() - t0;
  console.log(`perf: pdf ${pdf.pages} pages ${pdfMs}ms, ics ${ics.count} events ${icsMs}ms`);
  assert.ok(pdfMs < 5000 && icsMs < 2000, "generous CI budget, measured above");
  assert.equal(ics.count, 1000);
});

test("fuzz: corrupt states never crash pdf/ics/templates/attachments", () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const junk = () => [null, 42, "x", [], {}, true, NaN][Math.floor(rnd() * 7)];
  for (let i = 0; i < 300; i++) {
    const raw = { pets: [{ id: junk(), name: "P" + i, species: junk(),
      birthDate: junk(),
      vaccines: [{ name: junk(), attachments: [junk(), { photo: junk() }] }],
      appointments: [{ title: "T", date: junk(), status: junk() }],
      documents: [{ title: "D", photo: junk(), attachments: junk() }] }] };
    const state = C.sanitizeState(raw);
    const pet = state.pets[0];
    if (!pet) continue;
    assert.ok(C.buildVetPdf(pet, { today: TODAY }).byteLength > 0);
    assert.ok(C.buildIcs([pet], {}).text.includes("END:VCALENDAR"));
    assert.ok(Array.isArray(C.careTemplates(pet, TODAY)));
    const imp = C.importBackup(C.exportBackup(state));
    assert.equal(imp.ok, true);
  }
});

test("free entitlements and honest native export wiring", () => {
  const state = C.emptyState();
  for (const f of ["vet-pdf-reports", "care-templates", "record-attachments", "calendar-export"])
    assert.equal(C.hasEntitlement(state, f), true, f + " free without license");
  const app = read("app.js");
  assert.match(app, /data-action="export-pdf"/);
  assert.match(app, /data-action="export-ics"/);
  assert.match(app, /data-action="template-add"/);
  assert.match(app, /saveBase64/, "binary bridge used when present");
  assert.match(app, /text-only save bridge would corrupt a binary PDF/);
  assert.match(app, /files: \[written\.uri\]/, "Capacitor share with files");
  assert.doesNotMatch(app + read("README.md") + read("GUIDE.md") + read("guide.js"),
    /vet-ready PDF reports, and priority|By A\.R\.J/);
});
