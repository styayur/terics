# terics v0.6.0-rc.2

Security Release Candidate — 2026-12-03

## Security changes

This release ships the two HTML input fixes merged in PR #25. Imported timetable HTML and dropped HTML pass through the shared allowlisted sanitizer before parsing. The Web build, extension and Python connector runtime include the applicable corrected paths. Existing browser regressions cover malicious HTML and normal timetable imports.

Dependency security updates merged since RC.1 are included. The committed connector runtime is regenerated from the TypeScript source for this version.

## Downloads

- `terics-web-v0.6.0-rc.2.zip` contains the static Web build.
- `terics-extension-v0.6.0-rc.2.zip` contains the unpacked Chrome/Edge Manifest V3 extension.
- `terics-python-v0.6.0-rc.2.zip` contains the Python 3.12+ Tkinter/Playwright source package.
- `SHA256SUMS.txt` records the hashes of all three packages.

The source is identified by the `v0.6.0-rc.2` tag. The extension uses numeric version `0.6.0.2` and version name `0.6.0-rc.2`. Python package metadata uses `0.6.0rc2`.

Load the extracted extension through Developer mode in `edge://extensions` or `chrome://extensions`. Python installation follows `docs/desktop.md`. Web and extension usage is documented in `docs/user-guide.md`.

## Acceptance scope

The existing CI and release workflows validate TypeScript, unit and browser tests, extension packaging, Windows Edge smoke, Python checks, Web/Python consistency, dependency audits and licenses before this candidate is qualified.

The original Stable gates still require a user-authorized real WHUT login, Google OAuth configuration, a dedicated test calendar, full-semester writes, repeated synchronization, Update/Skip behavior, course removal, preservation of other events and Calendar UI verification. Those real-account conditions remain pending. The original records are in `docs/v0.6.0-calendar-acceptance.md` and `docs/v0.6.0-legacy-debt.md`.

WHUT support retains the documented 2026–2027 first-semester layout scope from the earlier acceptance record. Non-empty real `notArrangeList` and `practiceList` semantics and a dedicated adjustment endpoint still require additional evidence. Extension-store distribution and a signed Windows installer remain outside this candidate's published assets.

## License

MIT. Dependency attribution and fixture provenance are recorded in `THIRD_PARTY_NOTICES.md`.
