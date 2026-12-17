# Terics · 课序

Turn a university timetable into an iCalendar file. Check each teaching week, move a class and export the result without uploading your schedule.

[Open Terics](https://styayur.github.io/terics/) · [Downloads](https://github.com/styayur/terics/releases/latest) · [简体中文](https://github.com/styayur/terics/blob/main/README.zh-CN.md)

[![CI](https://github.com/styayur/terics/actions/workflows/ci.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/ci.yml)
[![Latest stable](https://img.shields.io/github/v/release/styayur/terics?label=stable&color=315b50)](https://github.com/styayur/terics/releases/latest)

![Week three in Terics, with fictional courses](docs/assets/showcase/hero.webp)

## Try a timetable

1. Open the [sample timetable](docs/showcase/fixtures/showcase-autumn.ics) and download the raw file, or use your own ICS, CSV/TSV, HTML, XLSX or `.terics.json`.
2. Review duplicates and UID conflicts before merging. Switch to a teaching week and drag a class to another period.
3. Choose **this occurrence** or **the whole series** for recurring classes. Undo a move if needed.
4. Export all or selected events as `.ics` (RFC 5545). Import the file yourself in your calendar app. Terics has no live calendar sync.

[Watch the workflow](docs/assets/showcase/workflow.gif) · [File limits](docs/formats.md) · [Recurrence rules](docs/ics-editing.md)

## Keep a backup

Terics uses IndexedDB in the current browser profile. Clearing site data can erase saved semesters. Export a [workspace backup](docs/backup-recovery.md) first. It can include the original timetable, so keep it private. There are no accounts or telemetry.

## Choose a client

[v1.0.0](https://github.com/styayur/terics/releases/tag/v1.0.0) is in [maintenance mode](docs/maintenance.md). Downloads include SHA256SUMS.txt.

- **Web** runs in desktop Chromium. An offline web package is also available.
- **[Browser extension](docs/browser-extension.md)** reads the active tab on request with `activeTab`, `scripting` and `storage`. Edge loading was tested on Windows. Branded Chrome was untested for this release. Live extraction was verified only for the WHUT 2026–2027-1 layout.
- **[Desktop](docs/desktop.md)** runs from source on Windows 10/11 with Python 3.12. No signed executable is provided.

See [compatibility](docs/compatibility.md), [privacy](docs/privacy.md) and the [threat model](docs/threat-model.md) before using real student data.

## Run the web app locally

With Node.js 22.12 or later, run these commands from the repository root.

```sh
npm ci
npm run build
npm run preview
```

[Documentation in Chinese](docs/README.md) · [Architecture](docs/architecture.md) · [Tests](docs/testing.md) · [Security](SECURITY.md)

[MIT](LICENSE) © styayur · [Third-party notices](THIRD_PARTY_NOTICES.md)
