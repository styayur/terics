# Security Policy

terics processes potentially sensitive timetable data and optional authenticated school sessions.

## Security invariants

- The project does not request or store school passwords.
- It does not bypass CAPTCHA, MFA or access controls.
- It does not read the browser Cookie database.
- Extension access uses `activeTab`, not `<all_urls>`.
- SIS requests are same-origin, read-only and user-triggered.
- HTML/XLSX parsing is local; file size is capped at 10 MiB.
- `.terics.json` rejects password/Cookie/Token/Session/CSRF fields.
- The apps do not connect to Google Calendar or any third-party calendar API, and ship no OAuth client or token flow.
- No background synchronization or monitoring is implemented.

## Reporting

Use GitHub's private security advisory flow:

<https://github.com/styayur/terics/security/advisories/new>

Do not submit real timetables, student identifiers, cookies, tokens, credentials or authenticated page captures in a public issue.

## Scope

Security fixes target the [latest stable release](https://github.com/styayur/terics/releases/latest).

See [docs/threat-model.md](docs/threat-model.md) and [docs/privacy.md](docs/privacy.md).
