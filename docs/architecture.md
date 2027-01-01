# Architecture

## Entrances

1. **Web** — TypeScript + Vite, static GitHub Pages.
2. **Browser extension** — TypeScript + Manifest V3, Chrome/Edge.
3. **Python desktop** — Python 3.12 + Tkinter + Playwright.

All three consume the same normalized schema and event rules. SIS extraction code is TypeScript and is bundled for both the extension and Python Playwright injection.

## Layered structure

```text
src/
  calendar/             calendar document: parse, project, time editing, merge, serialize, storage
  ui/                   workbench: week grid, grouped list, inspector, dialogs, import flow
  core/                 Legacy file parser and v1 event engine
  connectors/
    sdk/                Connector contracts, HTTP, normalization
    vendors/            Wisedu / Zhengfang / Qiangzhi / Qingguo
    schools/            School profiles
    generic/            DOM fallback
    registry.ts         Detection and extraction orchestration
    page-runtime.ts     Runtime bundle for Python injection
    resolver/           URL validator, school registry, connector registry, drop parser
  extension/            Message contract and opaque extension-to-Web handoff
  v2/                   Schema 2.0 model, event engine, exchange, ICS, removal, UID migration
  main.ts               CSS and UI entry
python/terics/
  parsers/              v0.1 file adapters
  connectors/           Playwright worker + shared runtime manifest
  timetable_v2.py       Python v2 event parity
  gui.py                Tkinter UI
extension/              MV3 manifest/popup/content/service worker source
schema/                 v1 and .terics.json v2 JSON Schema
spec/                   Shared business rules
fixtures/               Shared test data
```

## SIS Connector SDK

- School profile and vendor protocol adapter are separate.
- Adapter descriptors declare status, capabilities, methods and limitations.
- Detection returns confidence/evidence.
- Extraction returns normalized courses/meetings and source metadata.
- Validation runs again before preview/export.
- `activeTab` and manual browser login replace broad host permissions.

## Normalized model 2.0

- `TermContext`: term ID, semester start, teaching weeks, IANA timezone, effective-dated period schedules.
- `CourseV2`: stable course ID, display metadata, one or more meetings.
- `CourseMeeting`: weekday, period range, explicit week array, teacher/room/campus, optional direct times.
- `ScheduleOverride`: cancel/reschedule/makeup/room/teacher/period changes.
- `ValidationReport`: schema, completeness and adjustment availability.

`.terics.json` is the shared exchange artifact for extension → Web/Python.

## Deterministic event UID

```text
SHA-256(termId | courseId | meetingId | date | startPeriod | endPeriod)
```

Display title, teacher and room are not UID inputs. Internal duplicate events are removed by UID.

## Native calendar sync (retired)

Google Calendar native sync, OAuth, Calendar REST clients, sync planners and their runtime dependencies were removed in v0.8.0. The applications make no calendar-provider network requests and ship no OAuth configuration. Standard ICS export remains the interoperability boundary; users import it into the calendar application of their choice. Removal did not change UID, `SEQUENCE`, timezone, recurrence or Schema 2.0 semantics.

## Offline guarantee

All file parsing, editing and ICS generation are local. Web/Python imports and `.terics.json` exchange never require an account or third-party service.

## v0.5.0-rc.2 closeout additions

### WHUT 2026 live adapter

- School adapter is separate from the generic Wisedu vendor adapter.
- `currentUser.do` supplies term code, current teaching week and registrar date.
- The date resolver derives and validates the first teaching Monday with date-only arithmetic.
- `getSections.do` supplies the actual 13-period schedule; fallback defaults are not silently substituted for a successful WHUT response.
- `getMyScheduleDetail.do` is a form POST with `termCode`, `campusCode`, `type=week` and `week`.
- Variable-length bitmaps preserve sparse, alternating and non-contiguous weeks without a fixed upper truncation.
- `arrangedList`, `notArrangeList` and `practiceList` are counted separately; unsupported/partial records become explicit warnings.

### Timetable-first interface

- Web uses a teaching-week ruler and seven-day grid as the primary preview.
- Extension uses a compact week ruler and agenda.
- Python Tkinter uses week buttons and a Canvas timetable preview.
- Source adapter, term, extraction time and validation are presented as a provenance ledger rather than generic metric cards.
- Cancellation, reschedule, makeup and conflict states use geometry/text in addition to color.

The shared schema remains 2.0. WHUT verification is school- and term-specific; the generic Wisedu adapter remains Experimental.

## v0.6 URL-first additions

### Resolver pipeline

```text
Dropped/pasted URL
  → validatePortalUrl
  → URL normalization and safety warnings
  → exact school registry match
  → Connector Registry vendor fingerprint fallback
  → confidence/status/evidence/nextAction
  → user opens authenticated portal
```

The resolver never fetches the input URL. Unknown systems fall back to explicit Generic DOM or file guidance.

### Extension handoff

```text
Extension extraction
  → Chrome storage pending record
  → opaque URL: requestId + nonce + extensionId + targetOrigin + expiresAt
  → chrome.runtime.sendMessage(extensionId, ...)
  → external sender origin/path check
  → request/nonce identity check
  → TTL + SHA-256 + Schema validation
  → consumed=true
  → Web preview
```

Only `https://styayur.github.io/terics/*` is externally connectable. The opaque handoff URL carries no timetable, cookie or token. Older `#terics-data=` fragments embed timetable data and must be kept private. Payloads over 2 MiB force JSON download fallback.

### Whole-course removal

- Course identity is exact `courseId`; titles are never deletion identity.
- JSON removal copies, removes course/overrides, updates validation, and writes a new file.
- ICS removal matches only `X-TERICS-COURSE-ID`, preserves VTIMEZONE/other UIDs, and rejects empty output.
- Calendar removal filters by target calendar, term, managed marker and exact courseId.
- Local and Calendar results are independent and may be partial success.

### XLSX security layer

The ZIP central directory is validated before workbook parsing. TypeScript and Python apply equivalent entry, size, ratio, path, encryption, sheet/row/column and XML-depth quotas.

## v0.7 calendar document

The Web application is now a document editor built on a raw-preserving ICS tree.

```text
CalendarDocument (terics.calendar.document/1)
  settings
  sources[]  originalText · IcsComponent tree · hash/originHash · backup · stats
  groups[]   X-TERICS-GROUP / X-TERICS-GROUP-DEF
        │
        ├─ project.ts    recurrence expansion (WKST-aware) + exceptions + conflicts → Occurrence[] + warnings
        ├─ time.ts       scope-aware time edit, cancel, makeup, semester migration, period recompute, source restore
        ├─ week.ts       teaching-week grid, lanes, all-day strip
        ├─ list.ts       source/group/series list
        ├─ edit.ts       planEdit/applyEdit, planDeletion/applyDeletion
        ├─ merge.ts      semantic fingerprint duplicate / UID-conflict planning and apply
        ├─ serialize.ts  lossless export (raw lines, VTIMEZONE equivalence/conflict policy, selected/all)
        └─ storage.ts    IndexedDB persistence and workspace JSON validation
```

### Invariants

- Schema 2.0 remains the exchange format; third-party ICS is never forced into it.
- Unedited properties are written back from `IcsProperty.raw`; edited fields rewrite only that line and bump `SEQUENCE`.
- Unknown components (`VTODO`, `VJOURNAL`, `VFREEBUSY`, `X-*`) and `VALARM` are preserved.
- Source comparison uses `originHash` when available and otherwise the hash of the imported ICS text. CSV, HTML and XLSX imports hash the input bytes before conversion.
- Duplicate detection uses a semantic fingerprint that ignores `SEQUENCE`, `DTSTAMP`, `LAST-MODIFIED`, `X-TERICS-*` and property order.
- Duplicate UIDs with a different start time or different location/teacher/description require an explicit skip/replace/rename decision, both against the document and within one import batch.
- A series and its exceptions form one conflict unit; rename keeps the series UID mapping.
- Same-name courses are never auto-merged or bulk-deleted.
- Teacher/note edits are blocked unless `DESCRIPTION` is terics-structured; descriptions are never guessed or overwritten.
- Batch edits resolve every target before writing; any failure cancels the whole batch.
- History is clone-on-commit, so undo/redo restores a complete document.
- Time zones are displayed, not rewritten. Equivalent `VTIMEZONE` definitions merge; true conflicts block export until the user chooses per-source export or first-definition export.
- Weekly rules honor `WKST`; invalid `WKST` and WEEKLY ordinal `BYDAY` are rejected as a whole rule and surfaced through the warning banner.
- ICS line folding uses a byte-accurate, surrogate-safe implementation (ASCII fast path); folding never changes property semantics.

### Limits

`ICS_MAX_BYTES` 10 MiB · `DOC_MAX_BYTES` 24 MiB · `DOC_MAX_SOURCES` 8 · `DOC_MAX_COMPONENTS` 20,000 · `DOC_MAX_OCCURRENCES` 12,000 · `SERIES_MAX_OCCURRENCES` 500 · `ICS_MAX_DEPTH` 8 · `ICS_MAX_UNFOLDED_LINE` 64 KiB.

### UI shell

- App bar: brand, transient save flash, undo/redo, import, info (i), grouped 更多 menu.
- Empty view: one centered import zone (click/drag/keyboard/touch) and one format line; no hero, principles or version label.
- Info dialog: circle **i** → native dialog with 当前工作区 / 使用 / 关于 tabs; ARIA tab keyboard model; `textContent`-only rendering.
- Workbench: document heading, week/list tabs, week navigation, filter, conflict/warning banners, week ruler, grid or list, selection bar.
- Inspector: right panel on desktop, bottom sheet at 390px; native `<dialog>` for previews, settings, conflicts and destructive confirmations.
- No permanent process sidebar; URL resolver, semester migration, period recompute, restore, sample timetable and settings are demand-driven menus.

## v0.8 Cadence editing

- `calendar/time.ts` plans and applies every time operation against the raw ICS tree:
  - instance edits materialize a `RECURRENCE-ID` exception while leaving the master intact;
  - series edits shift `DTSTART`, `RRULE`, `RDATE`, `EXDATE` and existing exceptions together;
  - generated-instance deletion writes `EXDATE`; deleting an explicit exception removes it and its exclusion;
  - cancellation writes `STATUS:CANCELLED`; makeup events receive a fresh deterministic UID;
  - semester migration shifts every VEVENT by the delta between semester starts and preserves relative week offsets;
  - restore rebuilds one source from its original import text.
- `DocumentSettings.periods` stores an editable period schedule (1–30 periods, validated non-overlap). It drives week-grid rows and `按作息重算` for structured events; it never rewrites event timezones.
- Structural edits are clone-on-commit and remain undoable; blocked or unsupported recurrence shapes are reported instead of silently rewritten.
- The Web inspector exposes `仅此次发生 / 整个重复系列`; the context menu exposes time adjustment, cancel, makeup, instance/series deletion.
- Extension popup: automatic current-term detection, primary ICS download, opaque Web handoff; adapter/term details are advanced options.

### Persistence

The workspace is stored under IndexedDB database `terics-workbench`, object store `workspace`, key `current`. Load validation rejects incompatible schema, malformed sources, invalid settings and oversized documents without overwriting the existing database. Workspace files use the same validation path.

## Workspace backups in v1.0.0

**Save workspace JSON** downloads `*-workspace.json` with a `terics.calendar.document/2` record. The reader also accepts legacy `/1` records. The `semesters` object store holds separate snapshots keyed by workspace ID. Export each semester individually. The extension's `.terics.json` exchange format follows the timetable schema above and goes through a separate import path.
