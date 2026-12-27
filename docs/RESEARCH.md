# PetForge research notes

Research completed before implementation. Sources were read in December 2026.
PetForge records and reminds; it never diagnoses, prescribes, or replaces a
veterinarian, and its copy says so plainly.

## Competitor review

Current pet-care apps converge on the same core: medication schedules with
dose checklists, vaccination records with next-due reminders, vet visit
history, weight charts, feeding logs, documents, expenses, and an emergency
card. Common patterns observed across current pet-care record apps include
medication schedules (daily, twice daily, weekly, as needed) with one-tap
dose logging (Given / Missed / Skipped), adherence and refill alerts,
vaccine batch numbers and next-dose reminders, weight charts in kg and lb,
food and feeding logs, health-passport documents and certificates, unified
calendars of vaccines/medicines/visits, emergency cards, expense tracking,
on-device reminders, and explicit "does not replace your veterinarian"
disclaimers. Several comparable apps paywall medicines, weight, or expenses
behind a Pro tier.

Decisions taken from this review:

1. Dose state is a first-class checklist (Given / Missed / Skipped) with
   adherence and stock/refill estimation, matching the strongest comparable apps.
2. Reminder states are explicit and ordered: overdue, due today, due soon,
   with a configurable window.
3. Unlike comparable apps that paywall medicines, weight, and expenses, PetForge
   keeps the complete record-keeping feature set free; Pro is reserved for
   sync, sharing, PDF reports, and support.
4. No health score, symptom interpretation, or AI advice: those cross into
   veterinary judgment. PetForge shows recorded facts and dates only.

## Veterinary guidance context

The WSAVA 2024 vaccination guidelines (Squires et al., Journal of Small
Animal Practice) describe core vaccines, puppy/kitten series timing, and
adult revaccination intervals that vary by species, lifestyle, region, and
product. Because the correct schedule is the veterinarian's decision,
PetForge does not generate vaccination schedules; it records the dates the
owner was given and reminds before the next due date.

- https://tailplan.vet/resources/wsava-vaccination-guidelines
- https://allears.vet/en/blog/dog-and-cat-vaccination-wsava-2024/

## Platform standards

- Capacitor: keep core, CLI, Android platform, and plugin versions aligned
  (this project pins the 7.x line); HTTPS Android scheme, no cleartext,
  minimal plugins (app lifecycle, local notifications, filesystem and share for user-started exports), handle the Android
  back button and pause/resume, and schedule reminders on-device.
  https://capgo.app/blog/capacitor-electron-desktop-app/
- Electron: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`, a narrow validated preload IPC surface, navigation and
  window-open restrictions, single-instance behavior, and clean shutdown
  with no orphaned timers or processes.
  https://capgo.app/blog/electron-vs-tauri-capacitor/
- Web platform: strict Content Security Policy, escaped rendering of all
  user text, validated storage/imports, WCAG-oriented focus visibility,
  large touch targets, `prefers-reduced-motion`, and an offline service
  worker shell with install metadata (192/512/maskable icons).

## Technical limits stated honestly

- Reminders are local. If the operating system kills the app or the user
  denies notification permission, in-app reminders still work but system
  notifications may not arrive.
- Data is on-device only in this version; moving devices requires the
  backup export/import flow. Sync is a planned Pro feature, not present.
- Android release signing and Windows code signing require the owner's
  certificates; Android CI signs the release APK from secrets and fails
  rather than publishing unsigned, and generates SHA256SUMS. Windows
  installer/portable builds remain unsigned until a certificate exists.
