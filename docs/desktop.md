# Python Desktop

`main.pyw` remains the Windows entry point. v1.0.0 preserves the Playwright-backed SIS browser, schema 2.0, file import and ICS export paths. Google native sync, OAuth and Calendar API dependencies were retired; the desktop app no longer contains a sync entry point, environment configuration or keyring credential store.

## Install

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m playwright install chromium
python main.pyw
```

For later launches, open PowerShell in the extracted project folder and run `.\.venv\Scripts\python.exe main.pyw`. This uses the environment where you installed the dependencies. Double-clicking a `.pyw` file may select a different interpreter.

If startup fails, run the command above and check the error in the terminal. When Tkinter is available, the launcher can also show a dialog for a missing module. To reinstall the dependencies in this environment, run `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`.

## File import

The desktop app still accepts HTML, CSV/TSV, XLSX and `.terics.json`.

- Legacy HTML/CSV/XLSX conversion uses the original v0.1.0 pipeline.
- `.terics.json` and connector output use the v2 course/meeting/override engine.
- The preview includes a teaching-week ruler, Canvas timetable grid and detailed occurrence table.
- Export produces a standards-compliant ICS in both cases.

## Direct SIS extraction

1. Choose a school profile.
2. Click **打开教务浏览器**.
3. Complete login manually in the independent Playwright browser.
4. Navigate to the personal timetable.
5. Return to terics and click **从浏览器提取**.

The browser uses a dedicated persistent profile under `%LOCALAPPDATA%\terics\browser-profile`. It never copies the user’s daily Chrome/Edge profile. It does not read cookies from disk. Same-origin page requests run inside the authenticated browser context only after the user triggers extraction.

WHUT `2026-2027-1` has been accepted against a real page in the extension/browser flow. The desktop application uses the same bundled connector runtime and schema 2.0 normalization.

## Clear login state

The **清除登录状态** button asks for confirmation, closes the independent browser and removes the dedicated profile directory. Daily browser data is untouched.

## Calendar export

Export produces a standard `.ics` file from the preview. Import that file into the calendar application of your choice; the desktop app does not connect to Google Calendar or any third-party calendar API. Historical native-sync notes are kept in [google-calendar.md](google-calendar.md) as a retirement record.

## CLI

```powershell
$env:PYTHONPATH = "python"
python -m terics.cli timetable.xlsx --start 2026-08-31 -o timetable.ics
```

Before running the command, choose a new output filename or back up the existing file. The CLI replaces the destination without asking. If you omit `-o`, it uses the input path with the extension changed to `.ics`.

For a terics v2 JSON file the title and semester start come from the file. The `--title` and `--start` options apply to CSV, HTML and XLSX inputs. Convert a binary XLS file to XLSX or CSV first.

## Packaging status

`main.pyw` and the source ZIP are the supported Python deliverables. A PyInstaller executable is not included because no signed/tested Windows binary was produced for this release.
