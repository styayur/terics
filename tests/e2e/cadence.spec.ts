import { expect, test } from "@playwright/test";
import { confirmImport, gotoAutumnFixture, trackErrors } from "./helpers";

const SERIES_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//terics test//Cadence E2E//ZH-CN",
  "X-WR-CALNAME:重复杂志",
  "BEGIN:VEVENT",
  "UID:cadence-e2e@terics.test",
  "DTSTAMP:20260901T000000Z",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "SUMMARY:数据结构",
  "LOCATION:教1-101",
  "RRULE:FREQ=WEEKLY;COUNT=4",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

async function importSeries(page: import("@playwright/test").Page): Promise<void> {
  await gotoAutumnFixture(page);
  await page.locator("#file-input").setInputFiles({
    name: "cadence.ics",
    mimeType: "text/calendar",
    buffer: Buffer.from(SERIES_ICS),
  });
  await confirmImport(page);
  await expect(page.locator("#doc-meta")).toContainText("4 个发生事件");
}

async function openSeriesList(page: import("@playwright/test").Page): Promise<void> {
  await page.click("#view-list");
  const series = page.locator(".series", { hasText: "数据结构" }).first();
  await series.locator(".series-toggle").click();
  await expect(page.locator(".occurrence-chip").first()).toBeVisible();
}

test.describe("cadence editing", () => {
  test("adjusts one occurrence, cancels it and deletes it without touching the rest", async ({ page }) => {
    const errors = trackErrors(page);
    await importSeries(page);
    await openSeriesList(page);

    const chips = page.locator(".occurrence-chip");
    await expect(chips).toHaveCount(4);
    await chips.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "调整时间…" }).click();
    await expect(page.locator("#dialog-root")).toContainText("调整事件时间");
    await page.locator("#time-start").fill("09:00");
    await page.locator("#time-end").fill("10:40");
    await expect(page.locator("#time-scope")).toHaveValue("instances");
    await page.getByRole("button", { name: "应用时间调整" }).click();
    await expect(page.locator("#toast")).toHaveText("已调整 1 个事件（可撤销）");
    await expect(chips.first()).toContainText("09/07 09:00 · 调课");
    await expect(chips).toHaveCount(4);
    await expect(page.locator("#doc-meta")).toContainText("4 个发生事件");

    await page.keyboard.press("Control+z");
    await expect(chips.first()).toContainText("09/07 08:00");
    await expect(chips.first()).not.toContainText("调课");

    await chips.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "取消本次课程…" }).click();
    await expect(page.locator("#dialog-root")).toContainText("取消本次课程");
    await page.locator("#dialog-root .danger-button").click();
    await expect(page.locator("#toast")).toHaveText("已取消 1 次事件（可撤销）");
    await expect(chips.first()).toContainText("已取消");

    await page.keyboard.press("Control+z");
    await expect(chips.first()).not.toContainText("已取消");

    await chips.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "删除事件…" }).click();
    await expect(page.locator("#dialog-root")).toContainText("删除选中事件");
    await page.locator("#dialog-root .danger-button").click();
    await expect(page.locator("#toast")).toContainText("已删除 1 个事件");
    await expect(page.locator("#doc-meta")).toContainText("3 个发生事件");

    await page.keyboard.press("Control+z");
    await expect(page.locator("#doc-meta")).toContainText("4 个发生事件");
    expect(errors).toEqual([]);
  });

  test("shifts a whole series, creates a makeup event and restores the original import", async ({ page }) => {
    const errors = trackErrors(page);
    await importSeries(page);
    await openSeriesList(page);
    const chips = page.locator(".occurrence-chip");

    await chips.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "调整时间…" }).click();
    await page.locator("#time-shift").fill("7");
    await page.locator("#time-scope").selectOption("series");
    await page.getByRole("button", { name: "应用时间调整" }).click();
    await expect(page.locator("#dialog-root")).toContainText("确认时间调整");
    await page.locator("#dialog-root .primary-button").click();
    await expect(page.locator("#toast")).toHaveText("已调整 1 个事件（可撤销）");
    await expect(chips.first()).toContainText("09/14 08:00");

    await chips.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "安排补课…" }).click();
    await expect(page.locator("#dialog-root")).toContainText("安排补课");
    await page.locator("#makeup-date").fill("2026-10-10");
    await page.getByRole("button", { name: "创建补课" }).click();
    await expect(page.locator("#toast")).toContainText("已创建补课事件");
    await expect(page.locator("#doc-meta")).toContainText("5 个发生事件");

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    await page.click("#menu-settings");
    await expect(page.locator("#dialog-root")).toContainText("数据源与原始备份");
    await page.getByRole("button", { name: "恢复原始数据" }).first().click();
    await expect(page.locator("#dialog-root")).toContainText("恢复导入原始数据？");
    await page.locator("#dialog-root .danger-button").click();
    await expect(page.locator("#toast")).toContainText("已恢复「");
    await expect(page.locator("#doc-meta")).toContainText("4 个发生事件");
    await expect(chips.first()).toContainText("09/07 08:00");
    expect(errors).toEqual([]);
  });

  test("migrates the semester and keeps the period schedule editable", async ({ page }) => {
    const errors = trackErrors(page);
    await importSeries(page);

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    await page.click("#menu-migrate");
    await expect(page.locator("#dialog-root")).toContainText("学期迁移");
    await page.locator("#migrate-start").fill("2027-02-15");
    await page.locator("#migrate-start").blur();
    await expect(page.locator("#dialog-root")).toContainText("168 天");
    await page.getByRole("button", { name: "执行学期迁移" }).click();
    await expect(page.locator("#toast")).toContainText("已迁移 1 个事件");
    await openSeriesList(page);
    await expect(page.locator(".occurrence-chip").first()).toContainText("02/22 08:00");
    await page.keyboard.press("Control+z");

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    await page.click("#menu-settings");
    await expect(page.locator(".period-row")).toHaveCount(12);
    await page.locator(".period-row").first().locator('input[type="time"]').first().fill("07:50");
    await page.getByRole("button", { name: "添加一节" }).click();
    await expect(page.locator(".period-row")).toHaveCount(13);
    const added = page.locator(".period-row").last().locator('input[type="time"]');
    await added.first().fill("22:40");
    await added.last().fill("23:25");
    await page.getByRole("button", { name: "保存设置" }).click();
    await expect(page.locator("#toast")).toHaveText("设置已保存");

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    await page.click("#menu-settings");
    await expect(page.locator(".period-row")).toHaveCount(13);
    await expect(page.locator(".period-row").first().locator('input[type="time"]').first()).toHaveValue("07:50");
    await page.locator("#dialog-root .dialog-actions .secondary-button").click();
    expect(errors).toEqual([]);
  });
});
