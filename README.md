<h1 align="center">
    <a href="https://github.com/noam-isaac/dib-it">🗓️ Dib It — Noam's fork</a>
    <br />
    <img src="https://img.shields.io/badge/updated-2026-purple.svg">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg">
</h1>

<p align="center">
    <b>A schedule planning website for Tel Aviv University built with <a href="https://react.dev">React</a>, <a href="https://mantine.dev">Mantine</a> and <a href="https://firebase.google.com">Firebase</a></b>
</p>

This is Noam Isaac's independently maintained fork of [Dib It by Arazim Project](https://github.com/arazimproject/dib-it), not the original Arazim deployment. Course catalogs come from our TAU Tools feed; linked academic tools remain provided by Arazim Project. The original [MIT license and copyright notice](LICENSE.md) are preserved.

This fork adds multiple saved schedules, exam-date search, Word registration forms, improved Hebrew search, academic-program shortcuts, hidden tabs, corrected calendar export, and backup restore previews. A Hebrew introduction opens on the first visit and can be reopened from the existing footer. Report fork issues [here](https://github.com/noam-isaac/dib-it/issues).

<p align="center">
    📖 <a href="#usage">Usage</a>
    &nbsp;&middot&nbsp;
    💻 <a href="#developing">Developing</a>
    &nbsp;&middot&nbsp;
    🚗 <a href="#roadmap">Roadmap</a>
</p>

# Usage

The website should be pretty straight-forward.
To export your schedule to Google Calendar, click: "<span dir="rtl">ייצוא ל-Apple/Google Calendar</span>".
You will download an ICS file, which you can import to [Google calendar](https://support.google.com/calendar/answer/37118?hl=en&co=GENIE.Platform%3DDesktop), [Apple calendar](https://support.apple.com/en-il/guide/calendar/icl1023/mac) (or most other calendars as well).

# Developing

**Bun is this project's package manager. `bun.lock` is the only dependency lockfile.**

| Tool | Role here |
| --- | --- |
| Bun | Installs project dependencies, runs package scripts, and runs unit tests through `bun:test`. Use 1.4.2 to match the CI baseline. |
| Node.js | Runs the Playwright browser scripts and Firebase integration scripts. CI uses Node 22. |
| Java 21+ | Runs the local Firestore emulator for integration tests. The website itself does not need Java. |

Install Bun once for your user account using the [official installer](https://bun.com/docs/installation):

```sh
curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.2"
```

Open a new terminal and check `bun --version` reports `1.4.2`. Bun and `bunx`
should resolve from `~/.bun/bin`. The version is recorded in `package.json`;
GitHub Actions reads that same version.

After cloning, use:

```sh
bun install --frozen-lockfile
bun run dev
```

For validation, install the browser once with `bunx playwright install chromium`,
then run `bun run check`. Run `bun run test:firebase` separately when Java is available.

Use `bunx` to launch standalone tools such as Vercel and Firebase.
Do not run `pnpm install`, `pnpm add`, or `npm install` in this checkout, or add a
second lockfile. To intentionally change dependencies, use `bun add`/`bun update`
and review `package.json` and `bun.lock` together. Routine setup, CI, and Vercel use
`bun install --frozen-lockfile` to retain the reviewed versions. If another package
manager has replaced `node_modules`, remove that generated directory and reinstall
with the frozen Bun command before testing.

By default, schedules are saved locally in the browser. File backup, restore, and
calendar export are available without signing in.

You are **highly encouraged** to send pull requests or feature requests!

# Roadmap

- [x] Schedule view
- [x] Google sync
- [x] Export to Google/Apple calendar
- [x] Show exam list/calendar
- [x] Show difference between exam dates
- [x] Suggest courses based on exam date

## Exams

The personal exam list, practice list, exam-spacing suggestions, and calendar export include only courses with a selected group that exists in the current semester. Adding a course to the sidebar alone does not schedule it.

The **מבחנים** tab keeps the original personal exam list, spacing indicator, and calendar. Click **חיפוש קורסים לפי תאריך בחינה**, or a day in the calendar, to discover exams across the selected semester. Choose a single date or an inclusive range using the date fields. Course and faculty filters are under **סינון לפי קורס או פקולטה**. Add a matching course to the sidebar to choose its groups. All exam sittings are included; entries without a valid date are skipped.

Annual groups are marked **שנתי** and selections synchronize between semesters within the same saved schedule. Official groups are verified against [TAU's course search](https://www.ims.tau.ac.il/Tal/KR/Search_P.aspx), using its annual-only filter (`ckSem=0`), rather than inferred from matching names, lecturers, or exams. TAU Tools publishes the verified groups and retrieval dates in `/data/annual-groups.json` (2026 means 2025/26). Unknown years are not inferred. Local/custom courses must explicitly mark a lesson as `שנתי`.

Annual exams use the selected group's TAU snapshot in both semester views and ICS
exports. Exam search includes all groups. Confirmed empty results remove canceled
exams; unavailable results remain unknown, and failed refreshes show a warning
while retaining the last verified dates. Snapshot age alone does not warn. Local/custom
course data keeps precedence.

Annual classification updates through the same static feed as the catalogs. TAU Tools owns the weekly refresh and publication. The app caches validated data for offline use; without cached data, classification remains unknown until the feed is available. Missing years preserve pending edits; Settings shows verification dates and provides refresh/retry. Activation and maintenance are documented in [MAINTAINING.md](MAINTAINING.md).

## Saved schedules

Open the three-dot menu next to the semester and choose **מערכות שעות** to view the active schedule and switch schedules. The active name also appears in the registration export dialog. The dialog also creates, duplicates, renames, or deletes a schedule. Deletion requires confirmation, and the final schedule cannot be deleted. Each schedule keeps independent course/group selections, colors, and degree settings across all semesters. Theme, custom course catalogs, and exam practice history are shared.

Existing schedules and older backups become the first plan automatically. Local JSON backups and the Google working copy include every plan and the active selection. Calendar and registration exports use only the active plan and selected semester. File restore lists the incoming schedules and identifies which one will open. Google sync updates unchanged devices automatically and preserves local navigation. The file-restore dialog explains that confirming replaces every local plan and shared settings, and offers a download of the current workspace before proceeding. Cancel leaves the workspace unchanged. To recover afterward, restore that downloaded `dibit-before-restore.json` file. A success message appears only after the replacement is saved; restored custom catalogs appear immediately.

In the **תוכנית** tab, choose a degree start year and search programs across all faculties; each result includes its faculty. Click **שמירה למעבר מהיר** to bookmark the selected program. Save additional programs, then use **מעבר מהיר בין תוכניות** to restore their faculty and program without changing your courses or degree start year. Remove the selected shortcut with the × beside the quick-access selector; this preserves the active program and courses. These shortcuts are kept with each schedule and included in backups. Course cards with zero scheduled hours use a neutral background, dashed border, and **ללא שעות במערכת** label; selecting a timed group restores their course color.

The study plan keeps each category in its original order until you choose exam-fit sorting. Green badges mark courses in your schedule, taken previously or planned for another semester, and courses with no published exam dates. A neutral badge identifies courses unavailable this semester, even if another offering is listed. Missing prerequisites and unavoidable lesson clashes are red. A chevron or dotted underline marks details available on hover, focus or touch. Each clock badge shows one exam comparison and counts any additional comparisons in its own details.

Courses that fit carry no lesson badge. A course fits when groups of every lesson type can be chosen, for it and for every course in the schedule, without any overlap. The groups already chosen do not count, because the plan is for deciding what to add; for the same reason, hours are checked only for courses that are not in the schedule yet. If scheduled courses cannot be combined even among themselves, the course is compared with each of them alone. Groups with missing or contradictory times are reported as uncheckable, and so are courses where only personal guidance, or one of a lecture and a seminar, is blocked, or whose own lesson types always overlap, because the source does not say which types are required.

For first–first and first–second pairs in either order, a gap of 0–3 days is a conflict (red) and 4–6 days is a warning (yellow). Two second sittings conflict at 0–1 days and trigger a warning at 2–3 days. Sorting gives first–first and mixed pairs equal priority at the same distance. Exam details show every conflict and warning, plus the nearest pair of first sittings even when far apart. They omit other gaps and all special sittings. Same-day special sittings still break ties in exam-fit sorting. A home exam counts until its submission date. A separate badge shows the nearest positive first-sitting gap. For courses already scheduled, gaps of seven days or more appear on the course name. Each badge leads with its most serious comparison. Hover, focus or touch a badge to see which exams, courses and times are involved. Annual courses are marked and checked in both semesters, since their meeting times can differ. A notice above the list names scheduled courses without full published times, and says when the annual course list or the other semester could not be loaded.

## Timetable PDF and images

In the **מערכת** tab, **פעולות → ייצוא ל־PDF או לתמונה** opens a choice of PDF,
copying an image to the clipboard, or saving a PNG. Copying never downloads a file;
if the browser denies clipboard access, you can retry or explicitly choose saving.
The image uses a wider DOM copy of the existing timetable and expands its hour
spacing to fit overlapping lesson text, without changing the on-screen schedule.
It preserves the current theme and right-side hours. Exports are created locally
in the browser. Other tabs retain native portrait printing.

## Registration forms

Under the sidebar's **פעולות** menu, choose **יצירת טופס רישום ב-Word**. Enter your name and nine-digit ID, preview the selected courses, and download a genuine `.doc` directly from the browser. It fills a prepared copy of the supplied original registration form, retaining its logos, typography, digit boxes, tables, page setup and printed תשפ״ז heading. It does not reconstruct a DOCX or use a local helper, server-side document conversion, or Microsoft Word at export time.

A separate form is filled for each registering department, including its code and name. Department codes come from course-number prefixes, and names come from the course catalog’s faculty/department field. Course details, semester and form defaults are filled automatically. Missing or conflicting department names and other missing catalog text stay blank; complete or correct them in Word after downloading. The original form has 14 course rows; additional rows continue in another original form. Multiple forms download together as a ZIP. Leading zeroes are preserved. Unselected or stale groups are excluded. The year/semester digit boxes use the selected semester; the original printed heading is retained, so check that the supplied תשפ״ז form is appropriate for your registration. Student details remain in the dialog and downloaded files only; they are not stored in localStorage or Google backup.

The browser verifies the prepared template's SHA256 and changes only its allocated UTF-16 text bytes. It leaves every other byte unchanged and rejects values that exceed the allocated slots or would corrupt the document. Unused slot capacity contains invisible zero-width spaces, so Word's character counts include that padding. Long course names may wrap as they do when typed into the original form; review the downloaded document before submission.

The export module and template load only when requested. See [template provenance and maintenance](templates/README.md) for the untouched source, preparation process, and fidelity checks.

## Google compatibility

The three-dot menu separates **file backups** from **Google sync**. A downloaded JSON file is a saved version you can return to. Google holds the current shared copy, including deletions; it does not keep a history of edits. File restore previews the replacement, offers a backup of the current workspace, and propagates to other devices if automatic sync is enabled.

Automatic sync is off by default and remembers your choice in this browser. Once enabled, all plans and shared settings sync through the existing private Firebase document. Edits wait for a one-second pause; cloud changes arrive through a realtime listener. The selected tab, semester and active plan stay local. Offline edits remain local and retry on reconnect, focus, or after 30 seconds following an error. A blank new device loads the shared copy; absent cloud data is created only after a successful server read.

Matching copies, one-sided changes, and safe independent edits sync automatically.
Only incompatible choices show a small notice. Opening it asks about the actual
competing values; other changes are included automatically. There is no merge-mode
selector, full-copy preview, or manual Google upload/download. Answers survive
unrelated updates and connection retries, and are revalidated before saving. A
changed alternative needs a new answer. Copies without usable shared history, or
coupled custom catalogs, require a one-time choice of which schedules to continue
with; that replacement is explicitly scoped and checked against current contents.

A quiet status beside the signed-in account distinguishes sync off, waiting, and up to date. New edits show as waiting immediately, including before the upload starts. Connection failures retry without opening a decision prompt; details and retry are available from the status.
Submitting choices resumes synchronization without another approval. New edits,
transaction retries, stopped uploads, and failed local acknowledgement writes retain
their overwrite protections. File backup/restore remains the independent recovery
flow; it is never required before normal syncing.

Google uploads are limited to one Firestore document (1 MiB, including field names,
UTF-8 text and map overhead), field names of at most 1,500 bytes, and at most 20
nested map/array levels. Manual and automatic uploads check these limits first.
Oversized or unsupported payloads stay local and can still be downloaded as file
backups. Automatic retries pause until local data changes or you explicitly retry;
reduce custom catalogs or unused plans after saving a file backup. A failed realtime
listener reconnects after 30 seconds or on focus/network recovery, and successful
writes do not hide a failed listener. See [Firestore storage sizing](https://firebase.google.com/docs/firestore/storage-size)
and [limits](https://firebase.google.com/docs/firestore/quotas).

Calendar export works without sign-in. It downloads an ICS file for manual import into Google Calendar on a computer or Apple Calendar. Lessons use Jerusalem wall time, including minutes and daylight-saving transitions, and exams are all-day entries. Each weekly lesson is exported as individual dated events through the end of the semester; holidays and cancellations are not inferred. This is a snapshot, not automatic calendar synchronization. See [Google's import instructions](https://support.google.com/calendar/answer/37118).

For Google sign-in and schedule backup, copy `.env.example` to `.env.local` and supply the four Firebase web app values. Complete configuration enables Google sign-in and backup controls; automatic sync is a separate user choice. `VITE_ENABLE_GOOGLE_SYNC=false` explicitly disables it. The original ignored `src/firebase.json` format is also supported, with environment values taking precedence. Without complete configuration, the site continues in local mode. Enable the Google provider in Firebase Authentication and authorize the deployment domain (and localhost for development). See [Firebase's Google sign-in setup](https://firebase.google.com/docs/auth/web/google-signin).

The Firebase project must allow authenticated users to read and write only their own `users/{uid}` document. Backups replace that document so deleted courses do not reappear; restore checks the payload and keeps the current semester and tab. Using a different Firebase project does not migrate backups from the old site's project; use file backup/restore to transfer them.

`firestore.rules` permits access only to the signed-in user's own backup. Collection listing, other users' backups, and subcollections are denied. Run `bun run test:firebase` with Java 21 or newer to verify this against a local emulator. The suite uses the `demo-dibit` project and refuses to run without the expected localhost emulator address.

Deploy the updated Firestore rules before this client. New writes use protocol 3
to preserve custom-catalog source precedence across devices. Existing protocol-2
copies remain readable; once upgraded, older clients must refresh and cannot
overwrite the newer format. Local JSON backups keep their existing format.

For this fork, Google backup uses an unbilled **Spark** project with one free-tier Standard database in Tel Aviv (`me-west1`), as specified in `firebase.json`. Local Google sign-in uses `http://127.0.0.1:5175`. Do not link a billing account, activate trial credits, upgrade to Blaze, or add paid services. On Spark, quota exhaustion can interrupt backup; do not resolve it by enabling billing. Local storage, file backup, and calendar export remain available. See [Firebase's pricing-plan documentation](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). The local emulator tests neither create nor configure a cloud project.

## Validation and Vercel

`bun run check` runs unit tests, lint, the production build, all Chromium browser suites,
and exports across simulated deployments. The `Validate` GitHub workflow runs it with the frozen
Bun lockfile on pull requests and pushes to `main`. The `validate` job is required by
branch protection. Firestore emulator tests remain a separate optional command. `bun run deploy` also runs `check` before
publishing. Visual approval remains part of release review.

Run `bun test`, `bun run lint`, and `bun run build`. For browser regressions, install Chromium once with `bunx playwright install chromium`, then run `bun run test:browser`. For Firefox/WebKit print-layout checks, install them with `bunx playwright install firefox webkit` and run `bun run test:print:browsers`; native OS print dialogs require an interactive check. This checks desktop and mobile layouts in Los Angeles and Jerusalem timezones using synthetic schedules and intercepted catalogs. Set `DIBIT_TEST_URL=https://your-deployment.example` to check a deployment instead of starting a local Vite server.

Deploy with `bun run deploy` after linking the checkout to your Vercel project. Vercel uses its managed Bun installation (1.3.14 at the last verified deployment) with `bun install --frozen-lockfile`. Its Bun version is managed by Vercel; the committed lockfile keeps dependency versions aligned with local development and CI.

Use [preview.dib-it.noam-isaac.com](https://preview.dib-it.noam-isaac.com) as the permanent testing address. Firebase authorizes this hostname once; reuse it instead of adding each generated deployment hostname. It is bound to the current review branch, so production deployments do not replace it. For each release, deploy the reviewed branch as a preview, then update its branch binding and alias:

```sh
bunx vercel api /v9/projects/dib-it/domains/preview.dib-it.noam-isaac.com -X PATCH -F gitBranch=<review-branch>
bunx vercel alias set <ready-preview-url> preview.dib-it.noam-isaac.com
```

Keep Vercel preview protection enabled. Share a temporary Vercel access link when needed. Preview currently uses the same Firebase project as production: signed-in schedule edits affect that account's cloud data. Use synthetic accounts with the emulator for automated tests.

See the Google compatibility section above for optional Firebase configuration.

TypeScript standards: `bun run typecheck` checks the application and Vite configuration with strict optional-property and indexed-access checks. `bun run lint` rejects explicit `any` in TypeScript files and unsafe `any` usage in application code. Both run as part of `bun run build`; `bun run check` also runs the existing unit and browser suites.

Use Zod schemas in `src/schemas.ts` when reading stored data or fetching JSON. Workspace validation retains saved plans, pending annual changes, and custom metadata. Invalid workspace data stays available for recovery; malformed display preferences use their existing defaults.
