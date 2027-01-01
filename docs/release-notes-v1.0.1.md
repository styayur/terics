# Terics v1.0.1

## Protect an existing calendar export

Before converting a timetable, choose a new filename with `-o` or back up the previous export. The Python CLI overwrites an existing destination without asking. By default, it replaces the input filename extension with `.ics`.

The updated help explains that terics v2 JSON supplies the calendar title and semester start. For CSV, HTML and XLSX files, you can set them with `--title` and `--start`. Save legacy binary XLS files as XLSX or CSV first.

## Install and verify

Download `SHA256SUMS.txt` and the ZIP for your client from the same release. Check the ZIP's SHA-256 digest before extracting it.

- `terics-web-v1.0.1.zip` contains the static web workbench.
- `terics-extension-v1.0.1.zip` contains the unpacked Chrome and Edge extension. Its numeric manifest version is `1.0.1.0`.
- `terics-python-v1.0.1.zip` contains the Windows launcher, Python source and guides. Run `python main.pyw` in the configured Python 3.12 environment. This archive has no signed executable.

Back up each semester with **保存工作区 JSON** before migrating a browser profile. A timetable transfer file cannot restore the complete workspace.

This maintenance patch keeps the workspace format, calendar identifiers, browser permissions and export behavior unchanged. It includes dependency maintenance since v1.0.0. Automated fixtures do not establish current access to a school account or confirm how third-party calendar apps display events.
