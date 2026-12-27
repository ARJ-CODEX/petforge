/* PetForge in-app guide. Copyright (c) A.R.J. All rights reserved. */
"use strict";
(function (global) {
  global.PetForgeGuide = [
    { title: "Back button and exiting", body: ["Back inside the app returns to the previous screen or closes the open dialog immediately. If a form has unsaved changes, or an operation is running, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work or a running operation would be lost."] },
    { title: "Download", body: ["Current version: 1.2.0 (2026-12-27)", "Official downloads: GitHub Releases: https://github.com/ARJ-CODEX/petforge/releases (tag v1.2.0)", "Version 1.2.0 is a native Android release. Download PetForge-1.2.0-android.apk from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.", "Verify before installing", "Download only from the official GitHub Releases page above. Verify the SHA-256 checksum of every downloaded asset against SHA256SUMS published with this release before installing; checksum verification does not replace code signing. No Pro checkout is configured in this release, and no payment is taken in the app. To support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete. See CHANGELOG.md for version history and update notes. Back up or export your data before updating when the app provides an export option."] },
    { title: "Welcome to PetForge", body: [
      "PetForge keeps every pet's records in one private place on your device: profiles and photos, vaccinations, medicine schedules and doses, weight history, food and feeding, vet appointments, allergies and conditions, documents and notes, expenses, reminders, and an emergency summary you can show or print.",
      "Everything works offline. Your records are stored only on this device unless you export a backup yourself. There is no account and no tracking.",
      "PetForge is a record-keeping tool. It does not diagnose, treat, or replace a veterinarian. Always follow your veterinarian's advice for vaccination schedules, medicines, doses, and diet."
    ]},
    { title: "Adding your first pet", body: [
      "Tap + Add pet. Only the name is required; add species, breed, birth date, microchip number, photo, veterinarian, and emergency contact whenever you like.",
      "Use the pet switcher chips at the top of Today and the pet page to move between pets. You can keep many pets; the free version keeps up to 60 pets.",
      "Open a pet, then use the tabs: Overview, Vaccines, Medicine, Weight, Food, Appointments, Health, Documents, and Expenses. Every tab has its own Add button, and every record can be edited or deleted."
    ]},
    { title: "Today and reminders", body: [
      "Today shows what needs attention: overdue and due items first, today's medicine doses as a checklist, upcoming appointments, and feedings.",
      "Tap a dose button to mark it Given, tap again for Missed, again for Skipped, and once more to clear it. Missed doses from the last seven days appear in Reminders so nothing is silently forgotten.",
      "Reminders collects overdue vaccines, appointments whose date has passed, unrecorded doses, low medicine supply, and items due within your reminder window (Settings). Red means overdue, amber means due today, gold means due soon.",
      "In Settings you can enable notifications. On Android, PetForge schedules local reminders on the device; on Windows, it can show a reminder when the app opens. Nothing is sent to a server."
    ]},
    { title: "Vaccinations", body: [
      "Record each vaccination with the date given, next due date, clinic, and batch number from the vaccination card. PetForge warns you before the next due date and marks it overdue afterwards.",
      "Ask your veterinarian which vaccines and intervals are right for your pet, species, age, lifestyle, and region. PetForge only tracks the dates you enter."
    ]},
    { title: "Medicine schedules and doses", body: [
      "Add a medicine with its dose, the times of day, and how often it repeats (daily, every 2 days, weekly, and so on), plus start and optional end dates.",
      "Enter the remaining stock and PetForge estimates how many days of supply are left and warns you before it runs out.",
      "The medicine card shows adherence for the last 30 days: how many scheduled doses were marked Given. Pause a medicine by turning off Active instead of deleting its history."
    ]},
    { title: "Weight history and chart", body: [
      "Log each weigh-in with its date. The Weight tab draws a chart, shows the latest weight, the change since the previous weigh-in, and the total change.",
      "Switch between kilograms and pounds in Settings; records are stored in kilograms and converted for display, so switching never corrupts data.",
      "A sudden weight change can matter. If you notice one, contact your veterinarian; PetForge does not judge whether a weight is healthy."
    ]},
    { title: "Food and feeding", body: [
      "Create a feeding plan per food: amount per meal and the meal times. Tap Fed on Today or in the Food tab to log each meal.",
      "Note allergies in the Health tab so anyone feeding your pet can see what to avoid, including in the emergency summary."
    ]},
    { title: "Appointments, health, documents, expenses", body: [
      "Appointments: title, date, time, clinic, and reason. Mark them Done or Cancelled afterwards; scheduled appointments appear in Today and Reminders.",
      "Health: record allergies (with severity) and ongoing conditions. These appear at the top of the emergency summary.",
      "Documents: keep notes about certificates, insurance, lab results, and similar papers, with an optional photo of the document. Keep originals safe; a photo is a convenience copy.",
      "Expenses: log costs by category. PetForge totals this month, this year, all time, and per category. Choose your currency in Settings."
    ]},
    { title: "Emergency summary", body: [
      "The Emergency view builds a one-page summary for one pet: identity, microchip, latest weight, allergies and conditions, current medicines, vaccinations, and contacts.",
      "Copy it, download it as a text file, or print it for a pet sitter, boarding kennel, or emergency clinic. Keep the underlying records up to date so the summary is trustworthy."
    ]},
    { title: "Search", body: [
      "Search looks across every pet and record: names, breeds, microchip numbers, vaccines, medicines, appointments, conditions, documents, foods, and expenses. Tap a result to open that pet."
    ]},
    { title: "Backup, import, and data safety", body: [
      "Settings, then Export backup, creates one JSON file with all pets and records. On Android, choose where to save or share the file; PetForge confirms only after the save or share completes, and says plainly if you cancel. In a browser or on desktop, a download starts instead; if you cancel the save dialog, no file is saved. A backup that would be too large to re-import is refused while adding records, and PetForge warns instead of claiming success if an older oversized backup is exported. Store the file somewhere safe; it contains your pet records and photos, but not your Pro license key, which stays on this device when a backup is imported.",
      "Import backup reads a PetForge backup file, validates every record, and shows a preview (pets, records, photos, and anything invalid that will be skipped) before replacing current data. Invalid or hostile records are dropped, never executed. Before an import, sample load, or delete-all, PetForge keeps one automatic backup of the previous data on the device (Settings, Restore automatic backup) and warns if that copy could not be stored; you can undo right after importing or deleting a pet or record.",
      "Because data lives on the device, export a backup before changing phones or reinstalling. Clearing the app's storage deletes local records."
    ]},
    { title: "Vet record PDF, care templates, attachments, and calendar", body: [
      "All four are free and work fully offline, with no account and no upload. On a pet page or the Emergency view, tap Vet record PDF: PetForge builds a real PDF on the device with the full record (profile, allergies, medicines, vaccinations, weight, feeding, appointments, documents, expenses) and embeds JPEG attachments, up to 12 image pages; any others are listed by name. On Android, choose where to save or share it; PetForge confirms only after the save or share completes and says plainly if you cancel.",
      "Care plan templates on each pet's Overview suggest reminders for its species and age stage. Adding one creates an ordinary appointment reminder (with undo) to discuss with your veterinarian; it is not a medical schedule and never creates a vaccination or medicine record. Template reminders repeat on their interval: marking one done schedules the next, and calendar export carries the repeat rule.",
      "Every record form accepts up to 3 scanned/photo attachments (90 per pet), reduced automatically, searchable by file name, and included in backups. An older document photo becomes its first attachment automatically.",
      "Calendar export creates a standard .ics file of scheduled appointments and vaccination due dates with reminders, for one pet or all pets (Settings), in your local time. If there is nothing to export, PetForge says so instead of creating an empty file."
    ]},
    { title: "PetForge Pro", body: [
      "The free version is complete for record keeping: up to 60 pets, vaccines, medicines, weight, feeding, appointments, health, documents, expenses, reminders, search, backup, emergency summaries, vet record PDF, care templates, record attachments, and calendar export.",
      "The vet record PDF, care templates, attachments, and calendar export are free, with no paywall. Pro is planned to add multi-device sync, family sharing, and priority support. When Pro is available through official A.R.J channels, you activate it in Settings with the license key you receive. No Pro checkout is configured; this build contains no payment processing and will never ask for card details. To support A.R.J, use the coffee (donate) icon at the top of Settings on phones, or in the side menu on larger screens, which opens the official donate page: https://arj-donate.pages.dev. Only trust donation details on that official page."
    ]},
    { title: "Navigation and accessibility", body: [
      "Every screen has a clear Back button where one is needed. Dialogs close with the Close button, the Escape key, or tapping outside. If you have typed into a form and try to close it, PetForge asks before discarding your changes; otherwise it never interrupts you.",
      "PetForge supports keyboard navigation, visible focus, large touch targets, and reduced-motion settings from your operating system."
    ]},
    { title: "Troubleshooting", body: [
      "A reminder looks wrong: check the next due date on the vaccine, the appointment status, and the medicine start date and repeat interval.",
      "A photo will not attach: use a JPG, PNG, WebP, or GIF image. Very large photos are reduced automatically and can be removed from the edit form; if storage is full, PetForge shows a persistent warning, so export a backup and remove old document photos. Settings shows how much on-device storage is in use.",
      "Data seems missing after an update: import your most recent backup from Settings. If you never exported one, check whether the app data was cleared by the operating system.",
      "Notifications do not arrive: allow notifications for PetForge in your device settings, and open the app once so reminders can be scheduled."
    ]},
    { title: "About", body: [
      "PetForge is a FORGE application. Official home: github.com/ARJ-CODEX. Proprietary A.R.J License; all rights reserved."
    ]},
    { title: "Bug reports and contributor credit", body: ["A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the chosen display name and GitHub profile may be listed in CONTRIBUTORS.md and linked from the README or guide.", "Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.", "Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See CONTRIBUTING.md for the reporting and opt-in process."] }
  ];
})(typeof window !== "undefined" ? window : globalThis);
