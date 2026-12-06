# Changelog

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
