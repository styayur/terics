import { expect, test } from "@playwright/test";
import { gotoApp, importSample } from "./helpers";

test.describe("info dialog", () => {
  test("supports tabs, arrow keys and restores focus to the trigger", async ({ page }) => {
    await gotoApp(page);
    await page.click("#info-button");
    const dialog = page.locator("#dialog-root");
    await expect(dialog).toBeVisible();
    await expect(page.locator("#info-tab-workspace")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#info-panel-workspace")).toBeVisible();
    await expect(page.locator("#info-tab-workspace")).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#info-tab-usage")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#info-panel-usage")).toBeVisible();
    await expect(page.locator("#info-panel-workspace")).toBeHidden();

    await page.keyboard.press("End");
    await expect(page.locator("#info-tab-about")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(page.locator("#info-tab-workspace")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("#info-tab-about")).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("#info-button")).toBeFocused();
  });

  test("shows workspace details and the candidate version after import", async ({ page }) => {
    await gotoApp(page);
    await importSample(page);
    await page.click("#info-button");
    await expect(page.locator("#info-panel-workspace")).toContainText("csv-sample 课表");
    await expect(page.locator("#info-panel-workspace")).toContainText("62");
    await page.click("#info-tab-about");
    await expect(page.locator("#info-panel-about")).toContainText("v0.7.0-rc.2");
  });
});
