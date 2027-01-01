# terics v1.0.0 — Equilibrium

Terics v1.0.0 is the **Long-term Stable Baseline** of the local-first timetable workbench. It completes the local editing loop and then enters maintenance mode: no account system, no upload, no telemetry, no calendar-provider sync.

## Highlights

### Drag to reschedule

- Drag a course block to another day or period in the teaching-week grid.
- UID, `RECURRENCE-ID`, duration and recurrence rules are preserved.
- Recurring courses ask explicitly: **仅此次** (one exception) or **整个系列** (shift the series). Rules are never silently flattened.
- Same-position drops, all-day events, cancelled blocks, invalid periods and multi-day durations are rejected with a reason. Every move is undoable.

### Multi-semester archive

- Save the current semester, create a new one, switch, rename, archive/restore, delete with confirmation, and export a complete workspace JSON.
- Switching saves the current semester first and aborts if saving fails. No overlap between semesters.
- Archive records are keyed by stable workspace identity and survive reloads.

### Safer local data

- Workspace schema `terics.calendar.document/2` with `meta.createdAt` and `workspaceId`.
- v0.7.0-rc.1 and v0.8.0 `/1` workspaces are read and validated; migration failures never overwrite the stored record.
- IndexedDB v2 adds the archive store while preserving the current workspace record.
- Original imported files remain available for per-source restore.

### Leaner extension

- Primary actions remain **下载本学期 ICS** and **在 terics 中打开（一次性 handoff）**.
- Version, manifest/permissions, full JSON export, update check, local-data clearing and safety boundaries move into the `i` information center.
- Empty or failed parses cannot produce an ICS; partial parses and conflicts require explicit acknowledgement.
- Distinct recovery paths for unsupported pages, timetable not loaded, unknown term, no courses, changed page structure, incomplete parse, download failure and handoff failure.

## Compatibility

- Microsoft Edge desktop extension (unpacked), bundled Chromium smoke and Chromium Web workbench: tested. Branded Chrome command-line unpacked installation is `NOT_TESTED` because the browser policy blocks it.
- Web workbench in branded Edge: `NOT_TESTED`; the Edge extension smoke does not count as Web-suite evidence.
- Firefox/Safari, physical mobile devices and Linux/macOS desktop: `NOT_TESTED`.
- Real WHUT login: `HISTORICALLY_VERIFIED` (2026-11-06); future SIS changes require revalidation.
- Google Calendar sync: `OUT_OF_SCOPE`; standard ICS export is the interoperability boundary.
- Third-party calendar web UI import display: `NOT_TESTED`.

See [compatibility.md](compatibility.md), [support-matrix.md](support-matrix.md), [backup-recovery.md](backup-recovery.md) and [maintenance.md](maintenance.md).

## Assets

- `terics-web-v1.0.0.zip` — static Web build
- `terics-extension-v1.0.0.zip` — unpacked MV3 extension for Chrome/Edge
- `terics-python-v1.0.0.zip` — Python source desktop app
- `SHA256SUMS.txt` — SHA-256 checksums for the three ZIP files

## Verification

Automated gates cover TypeScript, Vitest, Playwright, Python, Ruff, compileall, cross-language consistency, extension build/package/verify, license audits, dependency security, CodeQL, performance/memory against v0.8.0, and public release verification. Raw evidence is recorded under `docs/acceptance/v1.0.0/` and explained in `docs/v1.0.0-acceptance.md`.

## Maintenance

v1.0.0 is in maintenance mode. Accepted work is limited to data correctness, security, supported-browser compatibility, supported-SIS adaptation, blocking UX and build/release maintenance. Published tags and assets are never moved or silently replaced.
