# PetForge

PetForge is an installable Android and Windows application by A.R.J for keeping
complete pet care records on your own device: profiles and photos, vaccinations,
medicine schedules and dose checklists, weight history with a chart, food and
feeding plans, vet appointments, allergies and conditions, documents and notes,
expenses, due and overdue reminders, search, backup import and export, and a
one-page emergency summary.

PetForge works fully offline. Records are stored only on the device. There is
no account, no tracking, and no advertising.

**Important:** PetForge is a record-keeping tool. It does not diagnose or treat
animals and does not replace a veterinarian. Always follow your veterinarian's
advice for vaccination schedules, medicines, doses, and diet.

<!-- download-status:start -->
## Download

**Current version:** 1.2.0 (2026-12-27)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/petforge/releases) (tag `v1.2.0`)

Version 1.2.0 is a native Android release. Download `PetForge-1.2.0-android.apk` from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.

### Verify before installing

- Download only from the official GitHub Releases page above.
- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.
- No Pro checkout is configured in this release, and no payment is taken in the app. To support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## Back button and exiting

Back inside PetForge works immediately: it closes the open panel, sheet, or view and returns to the previous screen. Back on the main (root) screen does not exit silently; it asks **Stay** or **Exit** first. If unsaved changes or a running operation would be lost, the prompt says so clearly, and unsaved edits ask **Discard** or **Keep editing** instead of being lost silently.

## Features

- **Multiple pet profiles** — photo, species, breed, sex, birth and adoption
  dates, color, microchip number, neutered status, veterinarian, and emergency
  contact. Up to 60 pets in the free version.
- **Today** — overdue and due items first, today's medicine dose checklist
  (Given / Missed / Skipped), today's feedings, and what is coming up.
- **Vaccinations** — date given, next due date, clinic, and batch number, with
  due-soon and overdue status.
- **Medicines** — dose, times of day, repeat interval (daily, every N days),
  start and end dates, remaining stock with supply estimate, 30-day adherence,
  and missed-dose reminders.
- **Weight history** — weigh-ins, chart, latest weight, change since previous,
  total change, kilograms or pounds.
- **Food and feeding** — food, amount per meal, meal times, and fed logging.
- **Vet appointments** — title, date, time, clinic, reason, and status.
- **Allergies and conditions** — type, severity, and notes; allergies are
  highlighted on the profile and in the emergency summary.
- **Documents and notes** — certificates, insurance, lab results, with
  scanned/photo attachments.
- **Expenses** — by category, with this-month, this-year, and all-time totals
  in your chosen currency.
- **Reminders** — overdue, due today, and coming up, across all pets, with a
  configurable reminder window and optional local notifications.
- **Search** — across every pet and record.
- **Emergency summary** — copy, download, or print a one-page summary for a
  pet sitter, boarding kennel, or emergency clinic.
- **Vet record PDF (free)** — one tap on a pet or the Emergency view exports
  the full record as a real PDF generated on the device: profile and
  microchip, allergies and conditions, medicines with adherence, vaccinations,
  weight history, feeding, appointments, documents, and expenses, with JPEG
  attachments embedded (up to 12; others are listed by name). On Android it
  uses the native save/share path and reports cancel or failure plainly.
- **Care plan templates (free)** — species and age (young, adult, senior)
  reminder suggestions on each pet's Overview. Adding one creates a normal
  appointment reminder to discuss with your veterinarian; it is not a medical
  schedule and never creates a vaccination or medicine record.
- **Record attachments (free)** — up to 3 scanned/photo attachments on every
  record (90 per pet), reduced automatically, searchable by name, and
  included in backups. Older document photos migrate automatically.
- **Calendar export (free)** — scheduled appointments and vaccination due
  dates as a standard `.ics` file with reminders, for one pet or all pets
  (Settings), generated on the device.
- **Backup** — export and import one validated JSON backup file, with an
  import preview, an automatic on-device backup before replacing data, and
  undo after import, sample load, delete-all, and record or pet deletion.
- **Guide** — a complete user guide inside the app and in `GUIDE.md`.
- **PetForge Pro** — entitlement and license-key architecture is built in.
  The free version is complete for record keeping. Pro is planned to add
  multi-device sync, family sharing, and priority support through official
  A.R.J channels. The vet record PDF, care templates, attachments, and
  calendar export are free, with no paywall. No Pro checkout is configured;
  this build contains no payment processing and never asks for card details.
  To support A.R.J, use the coffee (donate) icon in the app or the official
  donate page: https://arj-donate.pages.dev.

## Install

- **Android:** build the APK with the GitHub Actions workflow in
  `.github/workflows/android.yml` (Capacitor), or locally with
  `cd mobile && npm ci && npm run stage && npx cap add android &&
  npx cap sync android`, then build in Android Studio or with Gradle.
  The workflow builds the release APK, signs it with the A.R.J Android
  release key from CI secrets (failing rather than publishing unsigned),
  and publishes SHA256SUMS beside it.
- **Windows:** build the NSIS installer and portable executable with
  `.github/workflows/windows.yml` (Electron + electron-builder), or locally:

  ```sh
  cd desktop && npm ci && npm run dist
  ```

- **Development:** the shared application code is plain HTML, CSS, and
  JavaScript with no runtime dependencies and no build step.

  ```sh
  node --test "tests/*.test.mjs"   # automated tests
  node tests/browser-check.mjs     # Chromium workflow + screenshot check
  ```

## Privacy and safety

- All data stays on the device in local storage; exports happen only when you
  choose them.
- Imported and stored data is validated record by record; hostile markup,
  remote images, and SVG payloads are rejected, and all user text is rendered
  escaped under a strict Content Security Policy.
- The Windows build uses Electron sandboxing, context isolation, no Node
  integration, navigation restrictions, and one narrow validated IPC channel
  for notifications.
- The Android build uses Capacitor with HTTPS scheme, no cleartext traffic,
  and only the app-lifecycle, local-notifications, filesystem, and share plugins (the last two only for the export you start).

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html`, `style.css`, `app.js`, `locale-en.js` | Application interface |
| `core.js` | Pure domain logic (validation, schedules, reminders, backup, licensing) |
| `guide.js` | In-app user guide |
| `sw.js`, `manifest.webmanifest` | Offline shell and install metadata |
| `icon.svg`, `icon-*.png`, `favicon.ico` | Brand icon in all formats |
| `mobile/` | Capacitor Android project configuration |
| `desktop/` | Electron Windows installer and portable configuration |
| `tests/` | Automated and Chromium browser tests |
| `docs/` | Research, lessons learned, icon framing proof, screenshots |
| `tools/make_icons.py` | Reproducible icon generator |

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary A.R.J License. Copyright (c) A.R.J. All rights reserved. See
`LICENSE`. Official home: https://github.com/ARJ-CODEX

Because the license is proprietary, PetForge is not eligible for the main
F-Droid repository, which requires free and open-source licensing; no
F-Droid metadata is shipped, to avoid implying otherwise.
