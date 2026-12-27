import { expect, test } from "@playwright/test";
import { gotoApp, importSample, trackErrors } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("keeps the mobile layout inside the viewport and exposes touch editing", async ({ page }) => {
  const errors = trackErrors(page);
  await gotoApp(page);
  await importSample(page);

  const widths = await page.evaluate(() => ({
    body: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.body).toBeLessThanOrEqual(widths.viewport);

  // The current teaching week can be empty late in the sample semester.
  await page.locator("#week-ruler .week-notch.has-events").first().tap();
  const block = page.locator("#week-host .event-block").first();
  await block.tap();
  await expect(page.locator("#selection-bar")).toBeVisible();
  await page.locator("#selection-edit").tap();
  await expect(page.locator("#inspector")).toBeVisible();
  await expect(page.locator("#inspector-summary")).toBeVisible();
  const box = await page.locator("#inspector").boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeGreaterThanOrEqual(840);
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});
