import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import ICAL from "ical.js";
import { encodeTericsFragment, parseTericsJson } from "../../src/v2/exchange";
import { createPendingHandoff } from "../../src/extension/handoff";
import {
  appBaseURL,
  confirmImport,
  gotoApp,
  gotoAutumnFixture,
  importRich,
  importSample,
  setFiles,
  trackErrors,
} from "./helpers";

test.describe("import and merge", () => {
  test("renders recurrence exceptions, all-day events and conflicts without auto-classifying", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await importRich(page);

    await expect(page.locator("#doc-meta")).toContainText("1 个来源 · 8 个发生事件 · 0 个课程组");
    await expect(page.locator("#conflict-banner")).toBeVisible();
    await expect(page.locator("#conflict-text")).toHaveText("检测到 1 组时间冲突");

    await page.locator('.week-notch[aria-label="第 2 周"]').click();
    await expect(page.locator("#week-host .event-block")).toHaveCount(3);
    await expect(page.locator("#week-host .day-chip", { hasText: "学术讲座" })).toBeVisible();
    await expect(page.locator("#week-host .event-block", { hasText: "冲突课程 A" })).toBeVisible();
    await expect(page.locator("#week-host .event-block", { hasText: "冲突课程 B" })).toBeVisible();

    await page.locator('.week-notch[aria-label="第 3 周"]').click();
    await expect(page.locator("#week-host .event-block", { hasText: "算法设计（调课）" })).toBeVisible();
    await expect(page.locator("#week-host .event-flag", { hasText: "调课" })).toBeVisible();

    await page.locator('.week-notch[aria-label="第 4 周"]').click();
    await expect(page.locator("#week-host .event-block.is-cancelled")).toBeVisible();
    await expect(page.locator("#week-host .event-flag", { hasText: "已取消" })).toBeVisible();

    await page.click("#view-list");
    await expect(page.locator(".list-section")).toHaveCount(1);
    await expect(page.locator(".series")).toHaveCount(5);
    await expect(page.locator(".list-section-head", { hasText: "未分组事件" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("imports multiple ICS files as separate sources in one preview", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    const second = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//terics test//EN",
      "BEGIN:VEVENT",
      "UID:second-ics-1@example.test",
      "DTSTAMP:20260901T000000Z",
      "DTSTART:20260908T100000Z",
      "DTEND:20260908T110000Z",
      "SUMMARY:第二份 ICS",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    await setFiles(page, [
      { name: "rich.ics", mimeType: "text/calendar", buffer: await readFile("tests/fixtures/rich.ics") },
      { name: "second.ics", mimeType: "text/calendar", buffer: Buffer.from(second) },
    ]);
    await expect(page.locator("#dialog-root")).toContainText("待导入文件rich.ics、second.ics");
    await expect(page.locator("#dialog-root")).toContainText(/预计新增\s*6/);
    await confirmImport(page);
    await expect(page.locator("#doc-meta")).toContainText("2 个来源 · 9 个发生事件");
    await page.click("#view-list");
    await expect(page.locator(".series", { hasText: "第二份 ICS" })).toBeVisible();
    await expect(page.locator(".list-section-head", { hasText: "未分组事件" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("round-trips recurrence, alarms, custom fields and non-course components", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await importRich(page);

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.click("#menu-export-all");
    const download = await downloadPromise;
    const path = await download.path();
    const ics = await readFile(path!, "utf8");

    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=MO");
    expect(ics).toContain("RECURRENCE-ID;TZID=Asia/Shanghai:20260914T090000");
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("X-CUSTOM-FIELD:keep me");
    expect(ics).toContain("DTSTART:20261001T010000Z");
    expect(ics).toContain("BEGIN:VTODO");
    expect(ics).toContain("BEGIN:VJOURNAL");
    expect(ics).toContain("TZID:Asia/Shanghai");

    const calendar = new ICAL.Component(ICAL.parse(ics));
    expect(calendar.getAllSubcomponents("vevent")).toHaveLength(7);
    expect(calendar.getAllSubcomponents("vtodo")).toHaveLength(1);
    expect(calendar.getAllSubcomponents("vjournal")).toHaveLength(1);
    expect(calendar.getAllSubcomponents("vtimezone")).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("keeps unstructured descriptions read-only and isolates same-name events", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await importRich(page);

    await page.locator('.week-notch[aria-label="第 2 周"]').click();
    await page.locator("#week-host .event-block", { hasText: "冲突课程 A" }).dblclick();
    await expect(page.locator("#inspector")).toBeVisible();
    await expect(page.locator("#inspector-summary")).toHaveValue("冲突课程 A");
    await expect(page.locator("#inspector-teacher")).toBeDisabled();
    await expect(page.locator("#inspector-note")).toBeDisabled();
    await expect(page.locator("#inspector")).toContainText("不是 terics 结构化格式");

    const external = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//external//EN",
      "BEGIN:VEVENT",
      "UID:same-name-a@example.com",
      "DTSTAMP:20260801T000000Z",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T090000",
      "SUMMARY:同名课程",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:same-name-b@example.com",
      "DTSTAMP:20260801T000000Z",
      "DTSTART;TZID=Asia/Shanghai:20260908T080000",
      "DTEND;TZID=Asia/Shanghai:20260908T090000",
      "SUMMARY:同名课程",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    const context = page.context();
    const fresh = await context.browser()!.newContext({ baseURL: appBaseURL(page) });
    const page2 = await fresh.newPage();
    await gotoApp(page2);
    await setFiles(page2, { name: "same-name.ics", mimeType: "text/calendar", buffer: Buffer.from(external) });
    await confirmImport(page2);
    await expect(page2.locator("#doc-meta")).toContainText("2 个发生事件 · 0 个课程组");
    await page2.click("#view-list");
    await expect(page2.locator(".series")).toHaveCount(2);
    await expect(page2.locator(".series-title", { hasText: "同名课程" })).toHaveCount(2);
    await fresh.close();
    expect(errors).toEqual([]);
  });

  test("skips duplicate imports and refuses to silently overwrite UID conflicts", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    await importSample(page);

    await setFiles(page, "fixtures/csv/terics_sample.csv");
    const dialog = page.locator("#dialog-root");
    await expect(dialog).toContainText("内容相同，将跳过");
    await expect(dialog).toContainText("导入 0 个新事件");
    await page.locator("#dialog-root .primary-button").click();
    await expect(page.locator("#toast")).toContainText("没有新增事件");
    await expect(page.locator("#doc-meta")).toContainText("1 个来源 · 62 个发生事件");

    const rich = await readFile("tests/fixtures/rich.ics", "utf8");
    const shifted = rich
      .replace("DTSTART;VALUE=DATE:20260910", "DTSTART;VALUE=DATE:20260917")
      .replace("DTEND;VALUE=DATE:20260911", "DTEND;VALUE=DATE:20260918");
    const context = page.context();
    const fresh = await context.browser()!.newContext({ baseURL: appBaseURL(page) });
    const page2 = await fresh.newPage();
    await gotoAutumnFixture(page2);
    await importRich(page2);
    await setFiles(page2, { name: "rich-shifted.ics", mimeType: "text/calendar", buffer: Buffer.from(shifted) });
    await expect(page2.locator("#dialog-root")).toContainText("UID 冲突（1 个）");
    await expect(page2.locator("#merge-resolution")).toHaveValue("skip");
    await page2.locator("#dialog-root .primary-button").click();
    await expect(page2.locator("#toast")).toContainText("没有新增事件");
    await expect(page2.locator("#doc-meta")).toContainText("1 个来源 · 8 个发生事件");

    await setFiles(page2, { name: "rich-shifted.ics", mimeType: "text/calendar", buffer: Buffer.from(shifted) });
    await page2.locator("#merge-resolution").selectOption("rename");
    await page2.locator("#dialog-root .primary-button").click();
    await expect(page2.locator("#toast")).toContainText("已导入 1 个事件");
    await expect(page2.locator("#doc-meta")).toContainText("2 个来源 · 9 个发生事件");
    await fresh.close();
    expect(errors).toEqual([]);
  });

  test("imports CSV, HTML and XLSX in one preview", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    await setFiles(page, [
      "fixtures/csv/terics_sample.csv",
      "fixtures/html/qingguo_list_sample.xls",
      "fixtures/xlsx/wakeup_schedule_template.xlsx",
    ]);
    const dialog = page.locator("#dialog-root");
    await expect(dialog).toContainText("terics_sample.csv");
    await expect(dialog).toContainText("qingguo_list_sample.xls");
    await expect(dialog).toContainText("wakeup_schedule_template.xlsx");
    await confirmImport(page);
    await expect(page.locator("#doc-meta")).toContainText("3 个来源");
    await page.click("#view-list");
    await expect(page.locator(".series").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("saves and reopens the workspace with source backups", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await importRich(page);

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.click("#menu-save-workspace");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain("-workspace.json");
    const workspaceText = await readFile((await download.path())!, "utf8");

    const browser = page.context().browser()!;
    const fresh = await browser.newContext({ baseURL: appBaseURL(page) });
    const page2 = await fresh.newPage();
    // A saved workspace must retain its own semester when opened in a later term.
    await page2.clock.setFixedTime(new Date("2027-03-09T04:00:00Z"));
    await gotoApp(page2);
    await page2.locator("#file-input").setInputFiles({
      name: "saved-workspace.json",
      mimeType: "application/json",
      buffer: Buffer.from(workspaceText),
    });
    await expect(page2.locator("#dialog-root")).toContainText("打开工作区文件？");
    await page2.locator("#dialog-root .primary-button").click();
    await expect(page2.locator("#workbench-view")).toBeVisible();
    await expect(page2.locator("#doc-meta")).toContainText("8 个发生事件");
    await expect(page2.locator("#conflict-banner")).toBeVisible();
    await fresh.close();
    expect(errors).toEqual([]);
  });

  test("accepts extension handoff fragments and opaque claims without uploads", async ({ page }) => {
    const fixtureText = await readFile("fixtures/exchange/terics-example.terics.json", "utf8");
    const fragment = encodeTericsFragment(parseTericsJson(fixtureText));
    await gotoApp(page, `#${fragment}`);
    await expect(page.locator("#dialog-root")).toBeVisible();
    await expect(page.locator("#dialog-root")).toContainText("extension-handoff");
    await page.locator("#dialog-root .primary-button").click();
    await expect(page.locator("#workbench-view")).toBeVisible();
    await expect(page.locator("#doc-meta")).toContainText("11 个发生事件");
    expect(new URL(page.url()).hash).toBe("");

    const timetable = parseTericsJson(fixtureText);
    const handoff = await createPendingHandoff({
      timetable,
      extensionId: "a".repeat(32),
      now: new Date(),
    });
    const handoffPage = await page.context().newPage();
    await handoffPage.addInitScript(`
      Object.defineProperty(window, "chrome", {
        configurable: true,
        value: {
          runtime: {
            lastError: undefined,
            sendMessage: function (_extensionId, _message, callback) {
              callback({ ok: true, envelope: ${JSON.stringify(handoff.record.envelope)} });
            }
          }
        }
      });
    `);
    await handoffPage.goto(`./#${new URL(handoff.url).hash.slice(1)}`, { waitUntil: "networkidle" });
    await expect(handoffPage.locator("#dialog-root")).toContainText("extension-handoff");
    await handoffPage.locator("#dialog-root .primary-button").click();
    await expect(handoffPage.locator("#doc-meta")).toContainText("11 个发生事件");
    expect(new URL(handoffPage.url()).hash).toBe("");
    await handoffPage.close();
  });
});
