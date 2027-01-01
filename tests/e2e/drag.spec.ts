import { expect, test, type Page } from "@playwright/test";
import { gotoAutumnFixture, trackErrors } from "./helpers";

const SERIES_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//terics test//Drag E2E//ZH-CN",
  "BEGIN:VEVENT",
  "UID:drag-series@terics.test",
  "DTSTAMP:20260901T000000Z",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "SUMMARY:数据结构",
  "RRULE:FREQ=WEEKLY;COUNT=4",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

const SINGLE_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//terics test//Drag Single E2E//ZH-CN",
  "BEGIN:VEVENT",
  "UID:drag-single@terics.test",
  "DTSTAMP:20260901T000000Z",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "SUMMARY:高等数学",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

async function importIcs(page: Page, name: string, text: string, expected: string): Promise<void> {
  await gotoAutumnFixture(page);
  await page.locator("#file-input").setInputFiles({ name, mimeType: "text/calendar", buffer: Buffer.from(text) });
  await page.locator("#dialog-root .primary-button").click();
  await expect(page.locator("#doc-meta")).toContainText(expected);
  await page.getByRole("button", { name: "第 2 周", exact: true }).click();
}

const monday = (page: Page) => page.locator(".day-column[data-date='2026-09-07']");
const wednesday = (page: Page) => page.locator(".day-column[data-date='2026-09-09']");

test.describe("course block drag", () => {
  test("moves a standalone event, keeps identity and undoes", async ({ page }) => {
    const errors = trackErrors(page);
    await importIcs(page, "single.ics", SINGLE_ICS, "1 个发生事件");
    const block = monday(page).locator(".event-block");
    await expect(block).toHaveCount(1);
    await block.dragTo(wednesday(page), { targetPosition: { x: 10, y: 5 } });
    await expect(page.locator("#toast")).toContainText("已移动「高等数学」");
    await expect(wednesday(page).locator(".event-block")).toHaveCount(1);
    await expect(monday(page).locator(".event-block")).toHaveCount(0);

    await page.keyboard.press("Control+z");
    await expect(monday(page).locator(".event-block")).toHaveCount(1);
    await expect(wednesday(page).locator(".event-block")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("asks for instance or series scope and preserves the rule", async ({ page }) => {
    const errors = trackErrors(page);
    await importIcs(page, "series.ics", SERIES_ICS, "4 个发生事件");

    await monday(page).locator(".event-block").dragTo(wednesday(page), { targetPosition: { x: 10, y: 5 } });
    await expect(page.locator("#dialog-root")).toContainText("移动重复课程");
    await page.getByRole("button", { name: "仅此次" }).click();
    await expect(page.locator("#toast")).toContainText("已移动「数据结构」");
    await expect(wednesday(page).locator(".event-block")).toContainText("调课");
    await expect(monday(page).locator(".event-block")).toHaveCount(0);

    await page.keyboard.press("Control+z");
    await expect(monday(page).locator(".event-block")).toHaveCount(1);

    await monday(page).locator(".event-block").dragTo(wednesday(page), { targetPosition: { x: 10, y: 5 } });
    await page.getByRole("button", { name: "整个系列" }).click();
    await expect(monday(page).locator(".event-block")).toHaveCount(0);
    await expect(wednesday(page).locator(".event-block")).toContainText("数据结构");
    await expect(page.locator("#doc-meta")).toContainText("4 个发生事件");
    expect(errors).toEqual([]);
  });

  test("rejects same-position drops and leaves cancelled blocks non-draggable", async ({ page }) => {
    const errors = trackErrors(page);
    await importIcs(page, "series.ics", SERIES_ICS, "4 个发生事件");
    const block = monday(page).locator(".event-block");
    await block.dragTo(monday(page), { targetPosition: { x: 10, y: 5 } });
    await expect(page.locator("#toast")).toContainText("未做修改");

    await page.getByRole("tab", { name: "列表" }).click();
    const series = page.locator(".series", { hasText: "数据结构" }).first();
    await series.locator(".series-toggle").click();
    await page.locator(".occurrence-chip").first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "取消本次课程…" }).click();
    await page.locator("#dialog-root .danger-button").click();
    await page.getByRole("tab", { name: "周视图" }).click();
    await expect(monday(page).locator(".event-block")).not.toHaveAttribute("draggable", "true");
    expect(errors).toEqual([]);
  });
});
