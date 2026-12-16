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

**Current version:** 1.0.0 (development version on `main`)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/petforge/releases)

No GitHub Release has been published for this app yet, so there is no official installer to download from that page today. The link is kept here so the first official release is easy to find.

| Platform | Availability | Install |
| --- | --- | --- |
| Android | APK build configured; not published as a GitHub Release | When published, download the official APK, open it, and allow installation from that source if Android asks. |
| Windows | NSIS installer and portable builds configured; not published as a GitHub Release | When published, run the installer or portable executable from the official release. |
| Linux | No dedicated Linux package | No Linux installer is currently offered; do not use unofficial packages claiming to be this app. |

### Verify before installing

- Download only from the official GitHub Releases page above.
- When release assets are published, verify the SHA-256 checksum if a checksum file is provided with that release. No checksum is claimed here for an unpublished or older asset.
- Android release signing and Windows code signing require owner signing material. Until a release explicitly states otherwise, treat Android builds as debug-signed or unsigned and Windows builds as unsigned; operating-system warnings may appear.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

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
- **Documents and notes** — certificates, insurance, lab results, with an
  optional photo.
- **Expenses** — by category, with this-month, this-year, and all-time totals
  in your chosen currency.
- **Reminders** — overdue, due today, and coming up, across all pets, with a
  configurable reminder window and optional local notifications.
- **Search** — across every pet and record.
- **Emergency summary** — copy, download, or print a one-page summary for a
  pet sitter, boarding kennel, or emergency clinic.
- **Backup** — export and import one validated JSON backup file, with an
  import preview, an automatic on-device backup before replacing data, and
  undo after import, sample load, delete-all, and record or pet deletion.
- **Guide** — a complete user guide inside the app and in `GUIDE.md`.
- **PetForge Pro** — entitlement and license-key architecture is built in.
  The free version is complete for record keeping. Pro is planned to add
  multi-device sync, family sharing, vet-ready PDF reports, and priority
  support through official A.R.J channels. This build contains no payment
  processing and never asks for card details.

## Install

- **Android:** build the APK with the GitHub Actions workflow in
  `.github/workflows/android.yml` (Capacitor), or locally with
  `cd mobile && npm install && npm run stage && npx cap add android &&
  npx cap sync android`, then build in Android Studio or with Gradle.
  The debug APK is installable directly; a
  release build requires your own signing key.
- **Windows:** build the NSIS installer and portable executable with
  `.github/workflows/windows.yml` (Electron + electron-builder), or locally:

  ```sh
  cd desktop && npm install && npm run dist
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
  and only the local-notifications and app-lifecycle plugins.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Application interface |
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
