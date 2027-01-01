# Browser Extension

## Purpose

The Chrome/Edge Manifest V3 extension reads a timetable from an already-authenticated school page after explicit user action. It never logs in, bypasses MFA, or reads the browser Cookie database.

## Permissions

```json
{
  "permissions": ["activeTab", "scripting", "storage"],
  "externally_connectable": {
    "matches": ["https://styayur.github.io/terics/*"]
  }
}
```

There are no `host_permissions`, no `<all_urls>`, no cookie permission and no remote code. The verifier rejects unexpected permissions and remote script loading.

## Install from Release

1. From the [latest stable release](https://github.com/styayur/terics/releases/latest), download the extension archive and `SHA256SUMS.txt`. Match the version in the filename to the release tag (for example, `terics-extension-v1.0.1.zip` for `v1.0.1`) and verify its SHA-256 digest.
2. Extract it.
3. Open `edge://extensions` or `chrome://extensions`.
4. Enable Developer mode.
5. Choose **Load unpacked** and select the extracted directory.
6. Confirm the permissions above.

## User flow

1. Open the authenticated timetable page.
2. Click the terics toolbar action. On first use, the popup estimates the semester from today's date and shows **自动识别**. If you see **当前学期**, check whether the popup has restored a previous extraction.
3. Click **提取当前页课表**.
4. Review counts, validation and warnings.
5. Use one of the two primary actions: **下载本学期 ICS** or **在 terics 中打开** (a one-time transfer to the web app).
6. Open the **i** information center for version/manifest details, full `.terics.json` download, update check and clearing local extension data.

Adapter, start date, teaching weeks, academic year, term code and term name are available under advanced options and override the detected defaults.

The extension does not claim extraction success merely because the HTTP status is 200. Detection, schema validation, completeness checks and explicit warning counts are shown.

## Failure states

| State | Behavior |
|---|---|
| Browser-internal page, extension gallery or local file | Explains that read-only injection is unavailable; no extraction attempt |
| Supported page but timetable not loaded / not logged in | Asks the user to open the timetable page and retry |
| No connector matched | Reports the page is not an adapted SIS and keeps extraction available |
| Changed page structure | Reports an incomplete parse and suggests refresh or file import |
| Zero events or `failed` validation | Disables both ICS and Web actions |
| `partial` validation or conflicts | Requires an explicit acknowledgement before enabling actions |
| Download or handoff failure | Shows the concrete error and keeps the popup state intact |

Empty or incomplete calendars are never silently generated.

## Extension → Web handoff

The Web URL is opaque:

```text
#terics-handoff=1&requestId=…&nonce=…&extensionId=…&targetOrigin=…&expiresAt=…
```

The fragment carries the one-time claim details. Keep the link private until the transfer completes. It contains no timetable, school login cookie or school access token.

1. Extension computes canonical payload JSON, byte size and SHA-256.
2. It creates a one-time record with protocol version, extension ID, connector ID, schema 2.0, timestamps, TTL and hash.
3. Record is stored under `tericsPendingHandoff` in `chrome.storage.local`.
4. Extension opens the Pages URL with only opaque parameters.
5. Web calls `chrome.runtime.sendMessage(extensionId, claim)`.
6. Service worker verifies sender origin/path and extension ID.
7. It checks requestId, nonce, expiry, size, hash, Schema and consumed state.
8. The record is marked consumed before returning the payload.
9. Web validates the envelope again and clears the URL fragment.

Replay protections:

- one-time nonce
- 5-minute TTL and 10-minute absolute window
- consumed flag
- in-flight request set
- Web sessionStorage replay key
- sender origin/path allow-list
- extension ID identity check
- payload SHA-256 and size
- Schema 2.0 validation

Payload limit: **2 MiB**. If the timetable is larger, the popup downloads `.terics.json` instead of producing a long URL.

## Build and verify

```powershell
npm run build:extension
npm run package:extension
npm run verify:extension
npm run test:extension-install:edge
```

The Edge smoke test loads the unpacked extension, checks the popup and permissions, creates a pending handoff, verifies that the Web URL contains no payload, claims it from a page whose origin matches `externally_connectable`, and confirms the second claim is rejected as replay.

## Current evidence

- Manifest V3 service worker registers in Edge.
- Popup renders a sanitized fixture.
- Auto-detected current term is prefilled and shown in the popup.
- Effective permissions are exactly `activeTab`, `scripting`, `storage`.
- Handoff creation, external claim and replay rejection have local real-browser smoke coverage.
- Real WHUT extraction in the current session remains `NOT_TESTED`; the historical WHUT acceptance remains recorded separately.
- Check-update uses `chrome.runtime.requestUpdateCheck`; unpacked developer-mode installs are told they must reload the extension directory.

## Store distribution

Chrome Web Store/Edge Add-ons publication is not included. The release artifact is an unpacked extension ZIP, not a store-reviewed package.
