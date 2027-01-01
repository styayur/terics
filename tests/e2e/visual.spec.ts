import { expect, test } from "@playwright/test";
import { confirmImport, gotoAutumnFixture, setFiles, trackErrors } from "./helpers";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "narrow", width: 900, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

test.describe("visual and accessibility artifacts", () => {
  for (const viewport of VIEWPORTS) {
    test(`captures ${viewport.name} layout without console errors`, async ({ page }) => {
      const errors = trackErrors(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await gotoAutumnFixture(page);
      await page.screenshot({ path: `test-results/visual-${viewport.name}-empty.png`, fullPage: true });
      await expect(page.locator("#empty-view")).toBeVisible();
      await setFiles(page, "tests/fixtures/rich.ics");
      await confirmImport(page);
      await page.locator(".week-notch.has-events").first().click();
      await expect(page.locator("#week-host .event-block").first()).toBeVisible();
      await page.screenshot({ path: `test-results/visual-${viewport.name}-week.png`, fullPage: true });
      expect(errors).toEqual([]);
    });
  }

  test("keeps dialog focus and keyboard dismissal accessible", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await setFiles(page, "tests/fixtures/rich.ics");
    await confirmImport(page);
    await page.click("#menu-button");
    await page.click("#menu-archive");
    const dialog = page.locator("#dialog-root");
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: "test-results/visual-archive-dialog.png", fullPage: true });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.getElementById("dialog-root")?.contains(document.activeElement))))
      .toBe(false);
    expect(errors).toEqual([]);
  });
});
