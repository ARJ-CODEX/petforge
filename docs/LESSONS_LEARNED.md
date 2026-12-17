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

## Back law (2026-12-17)

- Root-exit prompt was missing: Android Back / desktop close exited silently. The shipped Android shell is the manual WebView shell in `native-build/build-android-shells.py`, not Capacitor, so Capacitor `backButton` listeners never fire in the APK; the shell now delegates Back to `window.__arjBack()` and the web layer asks Stay/Exit at root, with stronger wording for unsaved data or running operations. Desktop close asks through `window.__arjRequestExit()`.
- Lesson: verify which native shell actually ships before trusting framework back handlers; test root Back, dirty-form Back, and window close on a real device/desktop before release.

## Permanent-test audit group B (2026-12-17)

- DEFECT FIXED: 17 inline `style="..."` attributes in app.js templates were silently dropped under CSP `style-src 'self'` (computed font-size 16px instead of 28px in Chromium, E2). Replaced with CSS classes in style.css; pet detail now computes 28px/flex/gap 18px with zero CSP errors.
- DEFECT FIXED: mobile bottom nav overflowed 360px (Settings right edge 363px). `.nav-btn{flex:1 1 0;min-width:0}` in the <=820px media query; right edge now 352px.
- Maskable icon regenerated opaque full-bleed (glossy black) with artwork fitted to the 66/108 safe-circle width; previously transparent corners and/or artwork beyond the safe circle (Canvas excepted, see its note).
- Permanent regression tests: `tests/permanent-tests.test.mjs` (CSP/no inline styles, maskable opacity/safe circle, back-law presence, staged-APK dex completeness incl. inner classes + round icon + launcher inset, adversarial core inputs). E1 static/unit; Chromium CSP/overflow/back-dialog checks were E2 in the audit; real-phone install/launch/icon/back remains E4-pending and untested.
- Root Back verified in Chromium: single `__arjBack()` opens Stay/Exit, Back while dialog = Stay (single dialog, no stacking).

## Desktop overflow audit Group 7 (2026-12-17)
- Electron/Xvfb at 800x600, 1024x768, 1280x800, default + 22px root font: a saved pet with a long unbroken name/breed/notes overflowed .pet-name, .pet-card headings, .stat-val and the toast (document scrollWidth 1413px in a 1024px window). Fixed in style.css (overflow-wrap:anywhere, min-width:0, toast wrap, overflow-x:clip); SW cache petforge-v5, test pins updated. Re-test 56/56 checks pass, suite 36/36. Real Windows desktop untested.
