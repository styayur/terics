# Changelog

## [v1.0.1](docs/release-notes-v1.0.1.md) — Maintenance

- The Python CLI help warns that an existing ICS destination is overwritten. It explains how v2 JSON supplies the calendar title and semester start, and how to convert legacy binary XLS files.
- The packaged guides distinguish a workspace backup from a timetable transfer. The extension installation guide points to the stable release and its checksums.
- The browser tests use a fixed sample semester. The package formats, browser permissions and calendar export behavior are unchanged.

## v1.0.0 — 2026-12-11

Equilibrium is the long-term stable baseline. This release closes the local editing loop with direct course-block drag, multi-semester archives and a leaner extension information architecture, then enters maintenance mode.

### Added

- Course-block drag in the week view. A drop maps the pointer to a date and period, preserves UID, `RECURRENCE-ID` and duration, and routes through the same time-edit planner as the non-drag action. Recurring events require an explicit `仅此次` / `整个系列` choice; rules are never silently flattened.
- Misoperation protection: same-position drops, all-day events, invalid dates/periods, cancelled blocks and multi-day durations are rejected with a readable reason. Every successful move is undoable and leaves the moved block selected.
- Multi-semester archive: save the current semester, create a new one, switch, rename, archive/restore, delete with confirmation, and export a complete workspace JSON for each semester. Switching saves the current semester first and aborts on failure instead of overwriting.
- Extension information center (`i`): version, manifest/permission summary, full JSON download, update check with honest unpacked-extension guidance, local data clearing and boundary documentation. Primary surface keeps only `下载本学期 ICS` and `在 terics 中打开`.
- Extension failure classification for unsupported pages, unsupported schemes, missing connectors, changed page structure, invalid messages and generic failures; empty or failed parses cannot export ICS, and partial parses require explicit acknowledgement.
- Boundary tests for cross-year moves, midnight rollover, leap day, duplicate UIDs across sources and invalid drop targets.

### Changed

- Workspace schema is `terics.calendar.document/2` with `meta.createdAt` and a stable `workspaceId`. Legacy `/1` workspaces (v0.7.0-rc.1 and v0.8.0) are validated and migrated in memory; failed migration never writes over the stored record.
- IndexedDB moves to version 2 and adds the `semesters` archive store keyed by `workspaceId`. The existing `workspace/current` record is preserved through the upgrade.
- Version identity is `1.0.0` across Web, extension (`1.0.0.0` numeric), connector runtime, Python metadata and exported `PRODID` (Course Workbench 1.0 / Timetable Bridge 1.0).
- Maintenance policy: the scope is frozen. Only data correctness, security, supported-browser compatibility, supported-SIS adaptation, blocking UX and build/release maintenance are accepted.

### Verification

- TypeScript check, Vitest (183 tests including 8 extension error-helper tests), Playwright Chromium (40 tests including drag, archive and visual/focus flows), production build, extension build/package/verify, pytest (27), Ruff, compileall, cross-language consistency (6 fixtures / 318 events), npm and Python license audits, dependency security tests pass.
- Same-environment performance against v0.8.0: all median gates pass (cold 52 vs 79 ms, sample apply 85 vs 128 ms, stress apply 417 vs 489 ms, undo 47 vs 45 ms, redo 47 vs 46 ms); p95 compared with the baseline median stays within 1.20× (highest 1.196× for redo). Raw runs and the comparison are recorded in `docs/acceptance/v1.0.0/`.
- A repeatable cycle loop returns JS heap to ~8 MB after the 3,840-event stress run; no persistent growth or corruption was observed.
- Windows CI verified the Edge extension. The web suite used bundled Chromium. The release did not verify branded Chrome or the web workbench in branded Edge.
- Public release verification: annotated tag `v1.0.0`, stable GitHub Release, redownloaded assets matching `SHA256SUMS.txt` and GitHub digests, Pages files byte-identical to `terics-web-v1.0.0.zip`, and Live Pages regression 40/40 against `https://styayur.github.io/terics/`. Evidence is recorded in `docs/acceptance/v1.0.0/public-release.json`.

### Known limitations

- Real WHUT login regression, physical mobile devices, third-party calendar web UI and screen-reader walkthroughs remain `NOT_TESTED`/`HISTORICALLY_VERIFIED` and are not release blockers under the project policy.
- Firefox/Safari and Linux/macOS desktop are not claimed as supported.
- Non-weekly recurrence shapes and some `BYDAY` shifts are still warned or blocked rather than rewritten.

## v0.8.0 — 2026-12-10

Cadence stable release. The workbench now covers the full semester editing loop, and native Google Calendar synchronization is retired in favour of exporting standard ICS for import into the user's chosen calendar application.

### Added

- Scoped editing for recurring events: `仅此次发生` creates a `RECURRENCE-ID` exception, `整个重复系列` updates the master and existing exceptions together.
- Context and selection actions: adjust date/time or shift days, cancel one occurrence (`STATUS:CANCELLED`), create a makeup event with a fresh UID, and delete either one occurrence (`EXDATE` for generated instances) or the whole series.
- Semester migration that shifts event dates, recurrence rules and exceptions to a new semester start.
- Editable period schedule (up to 30 periods with overlap validation) used by the week grid and by `按作息重算` for structured events.
- Original-import recovery per source, with every operation remaining undoable/redoable.
- Extension popup now auto-detects the current term and presents two primary actions: `下载本学期 ICS` and `在 Web 中打开（一次性 handoff）`; adapter and term overrides sit under advanced options.
- CodeQL code scanning via GitHub default setup for JavaScript/TypeScript, Python and Actions; automated accessibility Playwright spec and Cadence editing Playwright spec.

### Changed

- **Retired Google native sync** in Web and Python Desktop: removed the sync entry points, OAuth flow, Calendar REST/planner modules, keyring/OAuth dependencies, `VITE_GOOGLE_CLIENT_ID` build parameter and related workflow environment. Standard ICS compatibility, UID/`SEQUENCE`/timezone/recurrence semantics, Schema 2.0 and Extension Handoff are unchanged.
- Retired-sync tests were removed with this reason: `tests/google/client.test.ts`, `tests/google/planner.test.ts` and `python/tests/test_google_sync.py` only exercised deleted modules. The former Google OAuth e2e case now asserts that every navigation stays local and makes no external request.
- Version identity is `0.8.0` across Web, extension (`0.8.0.0` numeric), connector runtime, Python metadata and exported `PRODID`.
- Stable release policy: manual real-environment gates for WHUT login, Google OAuth/Calendar UI, physical devices and screen-reader walkthroughs are no longer release blockers. Cancelled gates are recorded as `OUT_OF_SCOPE`, not `PASS`; the historical WHUT acceptance fact is preserved without being re-labelled as a new regression run.

### Verification

- TypeScript check, Vitest (164 tests), Playwright Chromium (31 tests, including Cadence editing, keyboard/touch simulation and accessibility assertions), production build, pytest (27), Ruff, compileall, cross-language consistency (6 fixtures / 318 events), extension build/package/verify, npm and Python license audits, and dependency security tests pass.
- Public release verification passes on release commit `33a931d`: CI run 48502999953, CodeQL 48502999840, Pages 48502999875 and Release 48503039788 all succeeded; annotated tag `v0.8.0` (tag object `634ff46`) points at the release commit and the GitHub Release is stable (`isPrerelease=false`). All four re-downloaded assets match `SHA256SUMS.txt` and GitHub's recorded digests, all nine live Pages files are byte-identical to the web zip, and Live Pages regression run 48568446744 passed 31/31 Chromium E2E tests against `https://styayur.github.io/terics/`. Details in `docs/acceptance/v0.8.0/public-release.json`.
- Performance/memory run recorded in `docs/acceptance/v0.8.0/perf.json`: cold empty view median 53 ms; sample import apply 82 ms; 3,840-event stress preview 254 ms / apply 377 ms; undo/redo medians 40/36 ms; stress peak JS heap 56.7 MB.
- Dialog lifecycle regression fixed: closing a dialog and immediately opening a confirmation no longer lets the previous native `close` event erase the new dialog.
- Recurrence identity is protected by tests for exception materialization, `EXDATE` non-resurrection, series deletion, cancel/makeup identity, time shifting, period recompute, semester migration and source restore.

### Known limitations

- Third-party calendar applications' import UI, deduplication and account synchronization are `NOT_TESTED`; only standard ICS output is verified.
- Physical mobile devices, virtual keyboards and screen-reader walkthroughs are `NOT_TESTED`; automated coverage uses Chromium touch/viewport simulation and DOM accessibility assertions.
- Non-weekly recurrence shapes and some `BYDAY` series shifts are explicitly blocked or warned rather than rewritten.
- No signed EXE, no extension-store package, no OLE `.xls` support.

## v0.7.0-rc.2 — 2026-12-06

Refinement release candidate for v0.7.0. No new feature scope: the empty state is decluttered, ICS merging is made semantically correct with explicit conflict handling, timezone/WKST safety is enforced, rc.1 workspaces are verified, and import performance is improved by an order of magnitude. Stable remains blocked by the same external Google/WHUT gates.

### Added

- Info dialog (circle **i** in the app bar) with three native tabs — 当前工作区 / 使用 / 关于 — rendered with `textContent` only; ArrowLeft/ArrowRight/Home/End, Escape and focus restoration.
- Warning banner in the workbench that surfaces unsupported recurrence rules (e.g. invalid `WKST`, ordinal `BYDAY`) and links to the full warning list; previously these were only in the source ledger.
- Explicit timezone-conflict export dialog with two safe choices (export each source separately, or keep the first definition) instead of silent output.
- Tests: semantic merge/conflict matrix, timezone block, WKST handling, genuine rc.1 workspace upgrade, batch atomicity, fold regression, adapter period/section preservation, empty-state interactions (click/drag/keyboard), info-dialog keyboard navigation.

### Changed

- Empty workspace reduced to a single centered import zone (click, multi-file drag, Enter/Space, touch) with one low-contrast format line; brand tag, version/status, "本地优先 · 不上传", hero copy and principles removed.
- Loaded workbench is timetable-dominant: high-frequency actions stay as toolbar icons; open/save workspace, sample timetable, URL resolver and Google sync moved into the 更多 menu.
- Save state is a transient confirmation instead of a permanent label; the version is visible only in the about tab and tests.
- Merge comparison now uses a semantic fingerprint that ignores `SEQUENCE`, `DTSTAMP`, `LAST-MODIFIED`, `X-TERICS-*` and property order. Same UID with a different location/teacher/description is a content conflict requiring skip/replace/rename; a series and its exceptions are a single conflict unit; rename keeps the series UID mapping.
- `VTIMEZONE` definitions are compared for equivalence; true conflicts block export until the user chooses explicitly.
- `WKST` is honored for weekly rules and `COUNT` expansion; invalid `WKST` and WEEKLY ordinal `BYDAY` are rejected as a whole rule (DTSTART-only occurrence plus a projection warning), never silently degraded.
- ICS line folding rewritten: ASCII fast path, byte widths by code point, no surrogate-pair splitting. Stress preview (3,840 events) dropped from 2,645 ms to 267 ms on the same machine; the resulting document is byte-equivalent to rc.1 output for the fixtures.
- Version identity advanced to `0.7.0-rc.2` across Web, extension, connector runtime and Python; extension numeric version is `0.7.0.2`.
- Python license audit script no longer imports an unused symbol (Ruff clean).

### Verification

- `tsc --noEmit`, Vitest (156 tests / 30 files), Playwright (27 tests), production build, pytest (33), Ruff, extension package verification and cross-language consistency (6 fixtures / 318 events) pass.
- Same-machine rc.1 → rc.2 comparison: first paint FCP 60 → 44 ms; sample import 80 → 56 ms; 3,840-event stress preview 2,645 → 267 ms and apply 490 → 373 ms; stress peak JS heap 133.7 → 55.5 MB.
- Compatibility proven against real rc.1 artifacts: rc.1 IndexedDB workspace, rc.1 `.terics.json` and legacy Schema 2.0 files open with groups, raw text and backups intact.
- Safety regressions still pass: HTML/ICS injection sanitization, hostile text in the info dialog, 10 MiB limit, Google-unconfigured disabled state and zero external requests in local-only flows.

### Known limitations

- Real WHUT semester login regression, real Google OAuth authorization, Calendar write/update/skip/delete UI verification remain Blocked by missing external accounts.
- Physical mobile devices and screen readers were not manually accepted; mobile checks use device viewports.
- Complex recurrence editing (single occurrence, by-week changes, semester migration) stays deferred to v0.8.0.
- The per-source timezone fallback cannot merge two different definitions into one calendar; the user must choose per export.
- No signed EXE, no extension-store package, no OLE `.xls` support.

## v0.7.0-rc.1 — 2026-12-06

Syllabus（课序）release candidate. The Web app is repositioned as a timetable-first, local-first ICS editing workbench. Stable remains blocked by the same external Google/WHUT account gates.

### Added

- Calendar document model (`terics.calendar.document/1`) with raw-preserving ICS line tree, original files, SHA-256 hashes, warnings, stats and source backups.
- Multi-file import with merge preview: duplicate-file skip, duplicate-event skip, and explicit skip/replace/rename for UID conflicts.
- Object-centric workbench: single/multi-select, context menu, batch edit, pre-save impact, atomic apply and document-level undo/redo.
- Teaching-week ruler, 12-period seven-day grid with overlap lanes and all-day strip, grouped list, conflict banner and weekly overview.
- Course groups with explicit user actions; external ICS is never auto-grouped by title.
- IndexedDB workspace persistence plus open/save `.terics.json` workspace files.
- Structured teacher/note editing only for terics-formatted `DESCRIPTION`; third-party descriptions are never guessed or overwritten.
- Source ledger with original-file download, hashes, warnings and removal.
- Dedicated acceptance report, screenshots, metrics and ICS editing/compatibility documentation.

### Changed

- The Web home is a single import action; URL resolver, Google sync and settings moved to demand-driven menus.
- The permanent process sidebar, large export rail and black/orange v0.6 visual system were removed in favor of the light low-saturation workbench.
- Export now preserves unedited properties verbatim, all source VTIMEZONEs, VALARM, SEQUENCE, `X-*`, VTODO/VJOURNAL and unknown components; selected-only export reports omitted non-event components.
- Re-importing the same source file is idempotent through original-byte hashing.
- Version identity advanced to `0.7.0-rc.1` across Web, extension, connector runtime and Python; extension numeric version is `0.7.0.1`.

### Verification

- TypeScript check and production build pass.
- Vitest and Playwright suites cover import/merge, editing, undo/redo, deletion, recurrence/exceptions, round-trip preservation, timezone/all-day, duplicate and UID-conflict handling, HTML/ICS injection, oversized input, Google-unconfigured state and mobile/touch behavior.
- Large-import benchmark: 240 courses × 16 weeks, 3,840 preview events, 3,902 document occurrences, no console errors.
- Python, extension package and cross-language consistency checks are included in the release gate.

### Known limitations

- Complex recurrence editing (single occurrence, by-week changes, reschedule pruning, semester migration) is deferred to v0.8.0; the UI states that a series edit changes the whole series.
- Real WHUT login regression, real Google OAuth, complete-semester Calendar writes, repeat sync, live Update/Skip, deletion and Calendar UI verification remain blocked by missing external accounts.
- `.xls` OLE binaries are unsupported; HTML-in-`.xls` is accepted by content.
- No signed EXE or extension-store package is provided.

## v0.6.0-rc.2 — 2026-12-03

- Ship the HTML import and dropped-HTML XSS fixes from PR #25 through the shared allowlisted sanitizer.
- Include the regenerated connector runtime in the extension and Python package, and the sanitized import paths in the Web build.
- Include dependency security fixes merged since RC.1, with the existing integrity and regression checks.
- Advance the Web, extension and Python version identities together and publish SHA-256 checksums for all three packages.
- Continue the Release Candidate scope while real WHUT and Google Calendar acceptance remains pending.

## v0.6.0-rc.1 — 2026-11-06

URL-first integration, exact whole-course removal, UID migration and resource-hardening release candidate. Stable release is intentionally blocked pending real WHUT and Google Calendar account UI acceptance.

### Added

- URL Drop Zone with `text/uri-list`, `text/plain` and safe `text/html` link extraction.
- Local URL validator and School Resolver with IDN normalization, private-network rejection, redirect warnings and exact-domain matching.
- Connector Registry declarations for all six adapters, including WHUT priority over generic Wisedu.
- Opaque extension-to-Web handoff using local extension storage, one-time nonce, request ID, TTL, Schema 2.0, payload size and SHA-256 validation.
- `externally_connectable` restricted to `https://styayur.github.io/terics/*`.
- Explicit whole-course removal for `.terics.json`, ICS and Google Calendar, with same-title/shared-teacher tests, course/override cleanup, empty-result protection and partial failure reporting.
- UID migration preview/apply module and `npm run migrate:uid` CLI with dry-run and explicit confirmation.
- XLSX ZIP/XML resource guards in TypeScript and Python: entry count, expanded size, compression ratio, ZIP Slip, duplicates, encryption, sheet/row/column and XML depth/DTD checks.
- Google Calendar camelCase identity properties with legacy snake_case compatibility, deterministic event IDs, rendered-field hashes, duplicate detection and manual-edit conflict protection.
- Target calendar display/selection for primary, existing or custom `calendarId`.
- User guide, UID migration guide and v0.6 legacy-debt gate report.

### Changed

- Web home is now URL-first while retaining all file import paths.
- Google Web scopes now include `calendar.events` for primary/existing calendar support while continuing to use GIS Token Model on the static SPA.
- Python installed-app OAuth uses the same Calendar scopes and updated managed-event property model.
- GitHub Actions moved to Node 24-era majors: checkout v7, setup-node v7, setup-python v7, configure-pages v6, upload-pages-artifact v5 and deploy-pages v5.
- Extension numeric version is `0.6.0`; `version_name` and package version are `0.6.0-rc.1`.

### Verification

- TypeScript unit/integration tests include resolver, handoff, removal, UID migration, XLSX security and Google planner cases.
- Python tests include XLSX resource guards, Google identity/legacy properties and exact course removal.
- Playwright E2E covers URL-first UI, HTML drag safety, opaque handoff, file fallback and whole-course local removal.
- Windows Edge smoke creates a pending handoff, claims it through `externally_connectable`, and rejects replay.
