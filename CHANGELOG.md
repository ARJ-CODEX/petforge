# Changelog

Official downloads: https://github.com/ARJ-CODEX/petforge/releases

All notable changes to PetForge are recorded here. Dates use ISO format.

## [1.1.1] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

## Unreleased

## 1.1.0 — 2026-12-16

- Completeness audit: smallest UI text raised to a readable 12 px minimum; Pro copy no longer repeats the pet limit.

- Added a prominent Download section near the top of the README and guide with the current version, honest platform availability, official GitHub Releases link, install steps, checksum guidance, signing status, and changelog link.


- Added an opt-in contributor-credit policy for verified bug reporters, with consent, privacy, and anti-spam safeguards.
- Re-review hardening: multi-tab edits can no longer silently overwrite
  newer data (the other tab's data is reloaded and the conflict is
  explained); corrupt saved data of the wrong shape is preserved with a
  downloadable copy instead of crashing or being discarded; a failed
  storage-full save never shows a success message and Undo stays
  available; restoring the automatic backup rolls it back if the restore
  cannot be saved; an import retries without the automatic copy if that
  copy itself pushed storage over quota. The service worker (v3) now
  installs even if a binary icon is missing. Long lists and charts are
  capped/sampled for rendering with an honest note, and adherence and
  reminder scans use an indexed dose lookup.

- Data-safety hardening: persistent storage-full warning that a success
  message cannot hide, unreadable saved data preserved instead of discarded,
  import preview with counts and skipped-record reporting, one automatic
  on-device backup before import/sample/delete-all with restore in Settings,
  and Undo after import, sample load, delete-all, and pet/record deletion.
- Fixes: medicine stock now follows dose-status transitions exactly once;
  adherence keeps history while paused and ignores doses not yet due today;
  weight loss shows a minus sign and small weights show grams; expense
  rounding is decimal-safe; duplicate dose/feeding log slots are deduped;
  photos can be removed and are reduced to a bounded storage budget;
  relationship validation for dates and intervals; pet/record caps are
  enforced in the UI and stated honestly instead of "unlimited".
- Service worker v2 is network-first for code so updates never mix old and
  new files; Android launcher-icon step no longer copies PNGs into the
  adaptive-icon XML folder; notifications cancel all stale ids, warn the
  day before when possible, and reschedule after changes.
- Heavy stress tests: 60 pets, 57,600 records, 180 photos, hostile imports,
  cap truncation, and a 20,000-mutation long session with timing budgets.

## 1.0.0 — 2026-12-16

Initial release by A.R.J.

- Multiple pet profiles with photos, species, breed, birth/adoption dates,
  microchip, veterinarian, and emergency contact.
- Vaccinations with next-due tracking; medicine schedules with dose
  checklists (Given / Missed / Skipped), adherence, stock and supply
  estimates; weight history with chart and kg/lb units; food and feeding
  plans with fed logging; vet appointments; allergies and conditions;
  documents and notes with optional photos; expenses with category totals.
- Today dashboard and cross-pet reminders (overdue, due today, coming up,
  missed doses, low medicine supply) with configurable reminder window and
  optional local notifications.
- Search across all pets and records; printable emergency summary with copy
  and download; validated JSON backup export/import.
- Complete in-app guide and `GUIDE.md`; factual no-diagnosis disclaimer.
- PetForge Pro entitlement and license-key architecture; free version is
  complete for record keeping; no payment processing in this build.
- Distinct FORGE paw-and-heart icon in SVG, PNG (192/512/1024, maskable,
  Apple touch), and ICO formats, with launcher-mask framing proof.
- Capacitor Android configuration and secure Electron Windows NSIS
  installer + portable configuration, with GitHub Actions workflows.
- Heavy automated tests plus Chromium mobile/desktop workflow checks.
