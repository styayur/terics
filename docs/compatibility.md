# Compatibility Matrix (v1.0.0)

Status values follow the project acceptance vocabulary: `PASS`, `FAIL`, `NOT_TESTED`, `HISTORICALLY_VERIFIED`, `OUT_OF_SCOPE`. `PASS` means a repeatable automated check ran for this release line in the stated environment. A browser or platform is never marked supported from a different engine.

## Web Workbench

| Environment | Status | Evidence | Limits |
|---|---|---|---|
| Chromium desktop (Windows, Playwright) | `PASS` | Full Playwright suite, local and production URL runs | Primary supported browser |
| Chromium desktop (Linux CI) | `PASS` | CI `web` job | Headless Chromium |
| Microsoft Edge desktop | `NOT_TESTED` | — | Edge extension smoke does not exercise the Web workbench in Edge; shared engine is not counted as a PASS |
| Firefox desktop | `NOT_TESTED` | — | Not claimed as supported |
| Safari / iOS browsers | `NOT_TESTED` | — | Not claimed as supported |
| Simulated narrow/mobile viewport | `PASS` | Playwright mobile viewport checks | Layout only; not a physical device |
| Physical Android / iOS device | `NOT_TESTED` | — | Not a release blocker |

## Browser Extension (Manifest V3)

| Environment | Status | Evidence | Limits |
|---|---|---|---|
| Chrome desktop, unpacked | `NOT_TESTED` | — | Branded Chrome 159 blocks command-line unpacked loading; developer-mode load was not exercised for v1.0.0 |
| Edge desktop, unpacked | `PASS` | `npm run test:extension-install:edge` (Windows CI) | Store publication is `OUT_OF_SCOPE` |
| Bundled Chromium, unpacked | `PASS` | `TERICS_EXTENSION_BROWSER=chromium npm run test:extension-install:edge` | Engine smoke, not branded-browser acceptance |
| Firefox | `NOT_TESTED` | — | MV3 API differences are not adapted |
| Real WHUT authenticated session | `HISTORICALLY_VERIFIED` | 2026-11-06 session and de-identified fixtures | Future account/API changes require revalidation |

## Python Desktop

| Environment | Status | Evidence | Limits |
|---|---|---|---|
| Windows 10/11, Python 3.12 | `PASS` | `pytest`, Tkinter smoke | Source ZIP is the supported deliverable |
| Linux/macOS desktop | `NOT_TESTED` | — | Tkinter/Playwright profile paths are Windows-specific |
| Signed executable | `OUT_OF_SCOPE` | — | No signed binary is produced |

## Data and Interoperability

| Format / Contract | Status | Evidence |
|---|---|---|
| ICS RFC 5545 round trip (UID, RRULE, RECURRENCE-ID, EXDATE, TZID, VALARM, unknown properties) | `PASS` | Vitest + ical.js + Python `icalendar` differential tests |
| Workspace schema `terics.calendar.document/2` | `PASS` | Unit and E2E tests |
| Legacy workspace schema `/1` (v0.7.0-rc.1 and v0.8.0) | `PASS` | Historical fixture, in-memory migration, E2E upgrade |
| IndexedDB v1 → v2 upgrade (adds archive store) | `PASS` | Playwright DB upgrade scenario |
| Third-party calendar web UI import display | `NOT_TESTED` | Outside automated scope |
| Google Calendar native sync | `OUT_OF_SCOPE` | Retired in v0.8.0; standard ICS export remains |

## Out of Scope

Accounts, cloud sync, collaboration, CalDAV serving, a universal web-calendar crawler, AI/model APIs and store-published extensions are outside the v1.0.0 boundary.
