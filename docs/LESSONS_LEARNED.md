# Lessons learned

Recorded during the PetForge 1.0.0 build for reuse in later FORGE apps.

## Decisions

- Keep all domain logic in a pure `core.js` with no DOM access. Schedules,
  reminders, validation, backup, and licensing are then unit-testable in
  Node and identical on Android, Windows, and in tests.
- Schema-driven record forms: one generic modal form renderer plus a field
  schema per record kind produced eight full CRUD editors without eight
  hand-written forms, and kept validation consistent.
- Store weight in kilograms only; convert for display. Unit switching can
  never corrupt records.
- Competitors paywall medicines, weight, and expenses. PetForge keeps the
  full record-keeping set free and reserves Pro for sync/sharing/reports,
  which is both a differentiator and aligned with the brand rules.
- No health scores or symptom interpretation. Recorded facts and dates
  only, with a plain disclaimer; the veterinarian decides schedules.

## Bugs found by tests and fixed

- Clamping numeric input silently turned a negative weight into a tiny
  positive one. Validation now rejects non-positive weights and negative
  expenses instead of clamping them into plausible-looking data.
- Age computed from days/365.25 reported "1 year, 11 months" on a second
  birthday. Calendar arithmetic fixed it; a regression test covers it.
- The maskable icon originally placed the collar tag outside the frame.
  The maskable variant now scales the whole framed icon into the safe
  circle so no launcher mask can crop any part of it.

## Testing notes

- Hostile-data tests (script tags in names, remote/SVG photos, invalid
  times, duplicate IDs, fake license keys) run against the sanitizer, and
  the Chromium check verifies the rendered page contains no injected
  elements and no console errors.
- The stress test (40 pets, thousands of records) guards reminder and
  search performance; keep reminder collection O(records), never
  O(pets x days) beyond the bounded 7-day missed-dose window.
- Icon generation at 2048px supersampling was too slow on shared CPU;
  1024px with small-canvas rotation is visually identical and ~6x faster.

## Reusable patterns

- Paw-trail navigation: icon + label buttons with a rotating paw on hover,
  bottom bar on phones, badge counts for urgent items.
- Dose checklist buttons cycle Given -> Missed -> Skipped -> clear, so a
  mis-tap is always reversible without a dialog.
- Unsaved-changes confirmation only when a form is actually dirty;
  Escape, backdrop, Close, and Android back all share one code path.

## Verification pass (post-1.0.0)

- A `save()` that only toasts on quota failure is silent in practice when the
  caller immediately toasts success over it. Failed saves need a persistent
  banner, and every destructive replace (import, sample, delete-all, delete)
  needs a snapshot, an automatic backup, and Undo.
- Stock must be adjusted on status *transitions*, not on entering a state,
  or cycling a checklist button drains it repeatedly.
- "Unlimited" copy must match enforced caps; a cap that only truncates on
  reload is silent data loss. Enforce caps in the UI and report skipped
  records in the import preview.
- Copying launcher PNGs into `mipmap-anydpi-v26` duplicates the adaptive-icon
  XML resource names and breaks the Android build; density folders only.
- Cache-first service workers mix old and new code after an update.
  Network-first for HTML/JS/CSS with cache fallback avoids version skew.

## Contributor credit policy

- Verified bug reporters may opt in to public credit by chosen display name and GitHub profile.
- Never publish contributor credit without both verification and explicit consent; anonymous and pseudonymous reporting must remain available.
- Keep private data, secrets, and sensitive security details out of public reports and contributor entries.
- Credit is recognition only and does not change A.R.J ownership, copyright, licensing, payment, or decision authority.
