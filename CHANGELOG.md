# Changelog

Official downloads: https://github.com/ARJ-CODEX/petforge/releases

All notable changes to PetForge are recorded here. Dates use ISO format.

## [1.2.0] - 2026-12-27

- Vet record PDF is now free: a real full-record PDF generated on the device (profile, allergies, medicines with adherence, vaccinations, weight, feeding, appointments, documents, expenses), with JPEG attachments embedded and any others listed by name. Android uses the native save/share path with honest cancel/failure reporting; a text-only save shell refuses instead of writing a corrupt PDF.
- Care plan templates are free: species and age-stage reminder suggestions on each pet's Overview, added as ordinary appointment reminders with undo. They are suggestions to discuss with a veterinarian, not a medical schedule.
- Scanned/photo attachments on every record: up to 3 per record and 90 per pet, reduced automatically, searchable by name, included in backups, with older document photos migrated automatically. Backup format version 2, so older builds refuse a new backup instead of silently dropping attachments.
- Calendar (.ics) export is free: scheduled appointments and vaccination due dates with reminders, for one pet or all pets, generated on the device.
- Large vet PDFs encode correctly at any size, and the app refuses to save a file it cannot encode instead of reporting success.
- Care template reminders repeat on their interval; marking one done schedules the next occurrence.
- Calendar export event identifiers are collision-proof, and all three A.R.J links open from the Windows app.
- Medicine start dates are never invented: an unknown start date shows as not recorded in the app and the vet PDF, and PDF adherence matches the medicine card exactly.
- A missed recurring appointment occurrence stays visible as overdue beside the next occurrence; the next occurrence carries attachments, and record/attachment limits are reported instead of silently dropping it.
- Editing a record can no longer lose its attachments to the per-pet attachment budget.
- Android CI builds and signs the release APK with the A.R.J release key and publishes SHA256SUMS, failing rather than publishing an unsigned APK.
- No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.1.4] - 2026-12-27

- Removed the "By A.R.J" text from the app interface; the A.R.J link icons and © A.R.J remain. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.1.3] - 2026-12-26

- Added the A.R.J link icons (GitHub, apps home, and coffee donate) in the app. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.1.2] - 2026-12-22

- Old photos over today's size cap are no longer silently lost: loading data whose photos cannot be kept preserves the exact stored copy for download first, and saving stays blocked until that copy is safe or explicitly discarded. Photo decoding is capped at two at a time with a decoded-dimension guard, list photos decode lazily, and saving no longer re-encodes the whole photo state just to measure it.
- The English locale script is now included in the Android staging, the Windows package, and the offline shell cache; previously those builds loaded a missing file and device-locale digits were not normalized.
- Backup files no longer contain the Pro license key, and importing a backup, loading samples, deleting all data, or restoring the automatic backup no longer drops a license already on the device.
- Saving a form while a chosen photo is still being reduced now waits instead of silently saving without the photo, and a slower earlier photo pick can no longer overwrite a newer one.
- An import that fails because another tab saved newer data no longer retries in a way that could overwrite that data or discard the automatic backup; the retry is limited to storage-full failures.
- The Back button now asks before discarding unsaved Settings preferences, like the menu does; feeding logs are capped like dose logs; a completed Android share keeps its temporary file until the next export so the receiving app can finish reading it, while a cancelled share still cleans up.
- Search no longer claims results were shortened when exactly 200 match, the emergency summary vaccine list matches its shortening note, form field limits match the stored limits, and more than 8 or duplicate dose/meal times are reported instead of silently dropped.
- Documentation corrected: Android plugin list, lockfile-based install commands, and Windows reminder behavior.
- Adaptive launcher icon foreground fits the Android safe zone, with density-specific legacy and round icons.

- Android export now uses a real native save/share path (native save bridge or Capacitor Filesystem + Share) instead of a blob download that Android WebView silently drops; the success message appears only after the file is written, and cancelling or a failure is reported plainly. A native shell without a save path refuses honestly instead of pretending the export worked.
- Deleting a pet or record from its edit form now closes the form too, so Save can no longer write to a deleted pet or record and claim success.
- Undo after a newer change asks before discarding that newer change; a multi-tab conflict no longer offers an Undo that would revert the other tab's newer data, and unreadable data from another tab no longer blocks every later save.
- Vaccine reminders are no longer silently capped at the first 200 vaccinations per pet; search states when only the first 200 matches are shown.
- Dialogs lock page scroll and make the background inert; leaving Settings with unsaved preferences asks before discarding them; the notifications button reports the real permission result on Android.
- Reproducible builds: lockfiles for root, mobile, and desktop, `npm ci` in every workflow, browser workflow checks in CI, and a `.gitignore` covering signing material and build output without hiding lockfiles. Desktop navigation and external links are restricted to the app folder and the official A.R.J GitHub page.

## [1.1.1] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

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
