# Data Flow

## Web workspace import

```text
Local file(s)
  -> browser File API
  -> security caps + content sniffing
  -> ICS raw tree OR CSV/HTML/XLSX/terics JSON conversion
  -> merge plan (duplicate file / duplicate UID / UID conflict)
  -> preview
  -> apply atomically to CalendarDocument
  -> IndexedDB (terics-workbench/current)
  -> week grid / grouped list / inspector
  -> undoable edits, groups, deletion
  -> export all/selected ICS or workspace JSON
```

No file bytes leave the browser. Original bytes are kept in the local workspace and can be downloaded back; export never overwrites them.

## Extension extraction

```text
User opens extension popup
  -> activeTab grants temporary access
  -> bundled content runtime injected
  -> adapter detection
  -> same-origin read-only request or DOM read
  -> normalized .terics.json object
  -> popup preview
  -> chrome.storage.local
  -> JSON / ICS / one-time transfer to the web app
```

Credentials and CSRF values are not included in storage or export.

## Extension to Web handoff

```text
Normalized timetable
  -> SHA-256 + JSON byte size
  -> chrome.storage.local pending record (max 2 MiB)
  -> URL fragment with requestId, nonce, extensionId, targetOrigin and expiresAt
  -> Web chrome.runtime.sendMessage(extensionId)
  -> sender origin/path + request/nonce + TTL + hash + Schema checks
  -> consumed=true / replay protection
  -> Web preview
  -> fragment removed with history.replaceState
```

URL fragments are not part of HTTP requests to the static host. The timetable payload itself is never placed in the URL. Large payloads force a `.terics.json` download fallback.

## Python Playwright extraction

```text
GUI selects school
  -> Playwright private profile
  -> user logs in manually
  -> local Connector runtime injected into page
  -> same-origin read-only request / DOM
  -> normalized schema 2.0 result
  -> Python v2 preview
  -> ICS export
```

## Calendar interoperability

```text
Edited calendar document / normalized events
  -> RFC 5545 serialization (UID, SEQUENCE, RECURRENCE-ID, RRULE, VTIMEZONE preserved)
  -> user downloads .ics
  -> user imports it into Google Calendar / Apple Calendar / Outlook / other application
```

There is no native calendar sync: no managed-event query, no calendar API client and no background synchronization. Import, deduplication and display behavior in third-party applications are outside terics' verification boundary.

## Imported `.terics.json`

```text
JSON parse
  -> schema/credential-field validation
  -> v2 event expansion with overrides and effective period schedules
  -> preview
  -> ICS export
```

Unknown unconfirmed overrides are ignored with warnings; they are never silently applied.
