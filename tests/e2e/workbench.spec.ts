import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import ICAL from "ical.js";
import { confirmImport, expectEmptyState, gotoApp, gotoAutumnFixture, importSample, trackErrors } from "./helpers";

test.describe("workbench", () => {
  test("imports the sample, edits a block, undoes, deletes and restores", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    await expectEmptyState(page);

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    await page.click("#menu-sample");
    await expect(page.locator("#dialog-root")).toContainText("事件总数");
    await confirmImport(page);

    await expect(page.locator("#doc-title")).toHaveText("csv-sample 课表");
    await expect(page.locator("#doc-meta")).toContainText("1 个来源 · 62 个发生事件 · 6 个课程组");
    await expect(page.locator("#week-ruler .week-notch")).toHaveCount(20);
    // The current teaching week can be empty late in the sample semester.
    await page.locator("#week-ruler .week-notch.has-events").first().click();
    const blocks = page.locator("#week-host .event-block");
    await expect(blocks.first()).toBeVisible();

    await blocks.first().click();
    await expect(page.locator("#selection-bar")).toBeVisible();
    await expect(page.locator("#selection-count")).toHaveText("已选 1 个事件");
    await page.click("#selection-edit");
    await expect(page.locator("#inspector")).toBeVisible();
    await expect(page.locator("#inspector-summary")).toBeVisible();

    await page.locator("#inspector-location").fill("TEST-101");
    await page.click("#inspector-save");
    await expect(page.locator("#toast")).toHaveText("已更新 1 个事件（可撤销）");
    await expect(page.locator("#week-host .event-block", { hasText: "TEST-101" })).toHaveCount(1);
    await expect(page.locator("#undo-button")).toBeEnabled();

    await page.keyboard.press("Control+z");
    await expect(page.locator("#toast")).toHaveText("已撤销");
    await expect(page.locator("#week-host .event-block", { hasText: "TEST-101" })).toHaveCount(0);

    await page.click("#redo-button");
    await expect(page.locator("#toast")).toHaveText("已重做");
    await expect(page.locator("#week-host .event-block", { hasText: "TEST-101" })).toHaveCount(1);

    await page.locator("#week-host .event-block").first().click();
    await page.keyboard.press("Delete");
    await expect(page.locator("#dialog-root")).toContainText("删除选中事件");
    await expect(page.locator("#dialog-root")).toContainText("将执行 1 条删除或排除操作");
    await page.locator("#dialog-root .danger-button").click();
    await expect(page.locator("#toast")).toContainText("已删除 1 个事件");
    await expect(page.locator("#doc-meta")).toContainText("61 个发生事件");

    await page.keyboard.press("Control+z");
    await expect(page.locator("#doc-meta")).toContainText("62 个发生事件");

    expect(errors).toEqual([]);
  });

  test("exports a valid ICS and restores the document after reload", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await importSample(page);
    await expect(page.locator("#save-state")).toContainText("已保存");

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.click("#menu-export-all");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-2026-08-31\.ics$/);
    const path = await download.path();
    const ics = await readFile(path!, "utf8");
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("PRODID:-//terics//Course Workbench 1.0//ZH-CN");
    const calendar = new ICAL.Component(ICAL.parse(ics));
    expect(calendar.getAllSubcomponents("vevent")).toHaveLength(62);
    expect(calendar.getAllSubcomponents("vtimezone").length).toBeGreaterThanOrEqual(1);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#workbench-view")).toBeVisible();
    await expect(page.locator("#doc-title")).toHaveText("csv-sample 课表");
    await expect(page.locator("#doc-meta")).toContainText("62 个发生事件");
    expect(errors).toEqual([]);
  });

  test("exports the sample with the next spring semester start", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-03-09T04:00:00Z"));
    await gotoApp(page);
    await importSample(page);
    await page.click("#menu-button");
    const download = page.waitForEvent("download");
    await page.click("#menu-export-all");
    expect((await download).suggestedFilename()).toMatch(/-2027-03-01\.ics$/);
  });

  test("filters, switches views and supports keyboard navigation", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    await expectEmptyState(page);

    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveClass(/skip-link/);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveClass(/brand/);

    await importSample(page);
    await page.locator('.week-notch[aria-label="第 3 周"]').focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#week-label")).toContainText("第 3 周");

    await page.click("#view-list");
    await expect(page.locator("#list-panel")).toBeVisible();
    await expect(page.locator(".series").first()).toBeVisible();
    await page.locator(".series-toggle").first().click();
    await expect(page.locator(".occurrence-chip").first()).toBeVisible();

    await page.locator("#filter-input").fill("数据结构");
    await expect(page.locator(".series", { hasText: "数据结构" }).first()).toBeVisible();
    await expect(page.locator(".series", { hasText: "大学英语" })).toHaveCount(0);
    await page.locator("#filter-input").fill("");
    await page.locator(".series-main").first().click();
    await expect(page.locator("#selection-bar")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("#selection-bar")).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("batch edits a series with confirmation and undo", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    await importSample(page);
    await page.click("#view-list");

    const series = page.locator(".series", { hasText: "数据结构" }).first();
    await series.locator(".series-main").click();
    await expect(page.locator("#selection-count")).toHaveText("已选 15 个事件");
    await page.click("#selection-edit");
    await expect(page.locator("#inspector")).toContainText("批量名称");
    await page.locator("#inspector-location").fill("BATCH-201");
    await page.click("#inspector-save");
    await expect(page.locator("#dialog-root")).toContainText("确认编辑范围");
    await page.locator("#dialog-root .primary-button").click();
    await expect(page.locator("#toast")).toHaveText("已更新 15 个事件（可撤销）");
    await expect(page.locator(".series", { hasText: "BATCH-201" })).toHaveCount(1);

    await page.keyboard.press("Control+z");
    await expect(page.locator(".series", { hasText: "BATCH-201" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("opens the inspector from the context menu", async ({ page }) => {
    await gotoApp(page);
    await importSample(page);
    await page.click("#view-list");
    await page.locator(".series-main").first().click({ button: "right" });
    await expect(page.locator("#context-menu")).toBeVisible();
    await page.getByRole("menuitem", { name: "查看与编辑" }).click();
    await expect(page.locator("#inspector")).toBeVisible();
    await expect(page.locator("#inspector-summary")).toBeVisible();
  });

  test("surfaces unsupported recurrence rules instead of hiding them", async ({ page }) => {
    const errors = trackErrors(page);
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//terics test//EN",
      "X-WR-CALNAME:重复规则来源",
      "BEGIN:VEVENT",
      "UID:wkst-invalid@terics.test",
      "DTSTAMP:20260901T000000Z",
      "DTSTART;TZID=Asia/Shanghai:20260902T080000",
      "DTEND;TZID=Asia/Shanghai:20260902T094000",
      "SUMMARY:WKST 测试",
      "RRULE:FREQ=WEEKLY;COUNT=4;WKST=XX",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    await gotoApp(page);
    await page.locator("#file-input").setInputFiles({ name: "wkst.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
    await confirmImport(page);
    await expect(page.locator("#warning-banner")).toBeVisible();
    await expect(page.locator("#warning-text")).toContainText("1 条");
    await page.click("#warning-open");
    await expect(page.locator("#dialog-root")).toContainText("暂不支持的重复规则");
    await expect(page.locator("#dialog-root")).toContainText("WKST=XX");
    expect(errors).toEqual([]);
  });
});
