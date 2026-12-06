import { expect, test } from "@playwright/test";
import { gotoApp } from "./helpers";

test.describe("empty state import zone", () => {
  test("opens the file chooser from click, Enter and Space", async ({ page }) => {
    await gotoApp(page);
    const zone = page.locator("#empty-import");
    await expect(zone).toBeVisible();

    const clickChooser = page.waitForEvent("filechooser");
    await zone.click();
    await clickChooser;

    await zone.focus();
    const enterChooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    await enterChooser;

    const spaceChooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Space");
    await spaceChooser;
  });

  test("shows the drop overlay and imports multiple dropped files", async ({ page }) => {
    await gotoApp(page);
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(["课程,教师,地点,星期,节次,周次\n拖放课程,张伟,A101,周一,1-2,1-16\n"], "drop-a.csv", { type: "text/csv" }));
      data.items.add(
        new File(
          [
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//drop//EN\r\nBEGIN:VEVENT\r\nUID:drop-b@terics.test\r\nDTSTAMP:20260901T000000Z\r\nDTSTART;TZID=Asia/Shanghai:20260902T080000\r\nDTEND;TZID=Asia/Shanghai:20260902T094000\r\nSUMMARY:拖放日志\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
          ],
          "drop-b.ics",
          { type: "text/calendar" },
        ),
      );
      window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: data, bubbles: true, cancelable: true }));
      return data;
    });
    await expect(page.locator("#drop-overlay")).toBeVisible();
    await page.evaluate((data) => {
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    }, transfer);
    await expect(page.locator("#drop-overlay")).toBeHidden();
    await expect(page.locator("#dialog-root")).toBeVisible();
    await expect(page.locator("#dialog-root")).toContainText("drop-a.csv");
    await expect(page.locator("#dialog-root")).toContainText("drop-b.ics");
    await expect(page.locator("#dialog-root")).toContainText("17");
    await page.locator("#dialog-root .secondary-button").click();
  });

  test("keeps the page within viewport at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await gotoApp(page);
    const empty = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(empty).toBe(true);
  });
});
