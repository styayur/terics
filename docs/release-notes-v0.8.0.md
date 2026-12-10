# terics v0.8.0 — Cadence

**Stable release** · 2026-12-10

Cadence completes the semester editing loop. The workbench can now change one occurrence or a whole series, adjust time, cancel, create makeup events, migrate a semester, edit the period schedule and restore original imports. Native Google Calendar synchronization is retired: terics exports standard ICS, and users import it into the calendar application they choose.

## Assets

| Asset | Contents |
|---|---|
| `terics-web-v0.8.0.zip` | Static Web build |
| `terics-extension-v0.8.0.zip` | Manifest V3 extension (Chrome/Edge developer mode) |
| `terics-python-v0.8.0.zip` | Python Desktop source package |
| `SHA256SUMS.txt` | SHA-256 for all three assets |

## Highlights

- **Scope-aware recurring edits**: `仅此次发生` creates a `RECURRENCE-ID` exception; `整个重复系列` updates the master and existing exceptions.
- **Time operations**: date, day shift, start/end time, and `按作息重算`; series shifts move `RRULE`/`RDATE`/`EXDATE` and exceptions together.
- **Cancel and makeup**: cancellation writes `STATUS:CANCELLED` without deleting; makeup creates a new event with a fresh UID.
- **Deletion semantics**: generated instances are excluded with `EXDATE` and do not resurrect on export; series deletion cascades by UID.
- **Semester migration**: shifts every event, rule and exception to a new semester start while preserving relative week offsets.
- **Editable period schedule**: 1–30 periods with overlap validation; drives week rows and period recompute without rewriting timezones.
- **Original-data recovery**: rebuild one source from its import text, with undo support.
- **Extension cadence**: auto-detected current term, primary `下载本学期 ICS` and opaque Web handoff; advanced overrides remain available.
- **Accessibility**: labelled dialogs, landmarks, skip-link focus, tab/toolbar semantics and expanded/pressed states; automated checks in Playwright.

## Google native sync retired

- Web and Python Desktop no longer expose a sync entry, OAuth flow, Calendar API client, sync planner, OAuth environment variables or keyring/Google runtime dependencies.
- No unusable OAuth button, disabled sync menu or “not configured” placeholder remains.
- Standard ICS compatibility, UID/`SEQUENCE`/timezone/recurrence semantics, Schema 2.0 and Extension Handoff are unchanged.
- Historical commits, releases and acceptance records remain in the repository as history.

Google-native-sync gates in the v0.8.0 acceptance report are `OUT_OF_SCOPE`, not `PASS`.

## Release policy change

v0.8.0 changes the Stable policy: manual real-environment gates for WHUT login, Google OAuth/Calendar UI, physical mobile devices and screen-reader walkthroughs are no longer release blockers. Automated engineering verification and public release verification are the Stable gates. This is a voluntary scope reduction, not evidence that previously unverified items passed. Historical WHUT acceptance is retained as `HISTORICALLY_VERIFIED`; it is not a new real-environment regression run.

## Verification

Local release-candidate verification:

- TypeScript typecheck passed.
- Vitest: 164 tests passed.
- Playwright Chromium: 31 tests passed, including Cadence editing, keyboard/touch simulation and accessibility assertions.
- Python pytest: 27 passed; Ruff and compileall passed.
- Cross-language consistency: 6 fixtures / 318 events.
- Extension build, package and verification passed; Windows Edge smoke runs on the Windows CI job.
- npm and Python license audits passed; dependency security test passed.
- Production build passed.
- Performance/memory recorded in `docs/acceptance/v0.8.0/perf.json`.
- CodeQL code scanning provided by GitHub default setup for JavaScript/TypeScript, Python and Actions.

Public release verification (release commit `33a931d`): CI 48502999953, CodeQL 48502999840, Pages 48502999875 and Release 48503039788 succeeded; the annotated `v0.8.0` tag points at the release commit and the GitHub Release is stable. All assets re-download and match `SHA256SUMS.txt`; live Pages files are byte-identical to `terics-web-v0.8.0.zip`; Live Pages regression 48568446744 passed 31/31 Chromium E2E tests. Machine-readable evidence: `docs/acceptance/v0.8.0/public-release.json`; report: `docs/v0.8.0-acceptance.md`.

## Upgrading

- Existing workspaces remain compatible; document schema is unchanged. Settings gain a `periods` field and older workspaces receive the default 12-period schedule.
- No re-import is required. Stale Google sync environment variables or settings are no longer read because the feature no longer exists.
- Version identity: Web, extension `version_name`, connector runtime and Python metadata are `0.8.0`; extension numeric version is `0.8.0.0`.

## Known limitations

- Third-party calendar applications' import UI, deduplication and account synchronization are `NOT_TESTED`.
- Physical devices, virtual keyboards and screen-reader walkthroughs are `NOT_TESTED`; automated touch/viewport and DOM accessibility checks are not physical or assistive-technology acceptance.
- Unsupported recurrence shapes block or warn instead of being rewritten.
- No signed EXE, store package or OLE `.xls` support.

## Links

- [Acceptance report](v0.8.0-acceptance.md)
- [Changelog](../CHANGELOG.md)
- [Testing](testing.md)
- [Google Calendar retirement](google-calendar.md)
- [Windows Desktop](desktop.md) · [Browser extension](browser-extension.md)
