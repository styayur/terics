import { expect, test } from "@playwright/test";
import { gotoApp, importSample, trackErrors } from "./helpers";

async function unlabeledControls(page: import("@playwright/test").Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const interactive = document.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]");
    for (const element of interactive) {
      if (element.closest("[hidden]") || (element instanceof HTMLInputElement && element.type === "hidden")) continue;
      if (element.getAttribute("aria-hidden") === "true") continue;
      if (element instanceof HTMLInputElement && element.type === "file") continue;
      const labelled =
        element.getAttribute("aria-label")?.trim() ||
        element.getAttribute("aria-labelledby")?.trim() ||
        element.getAttribute("title")?.trim() ||
        element.textContent?.trim() ||
        (element as HTMLInputElement).labels?.length;
      if (!labelled) problems.push(element.outerHTML.slice(0, 120));
    }
    return problems;
  });
}

test.describe("accessibility", () => {
  test("exposes landmarks, labelled controls and keyboard focus", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    expect(await page.locator("html").getAttribute("lang")).toBe("zh-CN");
    await expect(page.locator("main#main")).toHaveCount(1);
    await expect(page.getByRole("main")).toBeVisible();

    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveClass(/skip-link/);
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("main");

    await importSample(page);
    await expect(page.getByRole("tablist", { name: "视图切换" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "周视图" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("toolbar", { name: "课表工具栏" })).toBeVisible();
    expect(await unlabeledControls(page)).toEqual([]);

    await page.click("#info-button");
    const dialog = page.locator("#dialog-root");
    await expect(dialog).toHaveAttribute("open", "");
    const labelledBy = await dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    await expect(page.locator(`#${labelledBy}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "关闭" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toHaveAttribute("open", "");

    await page.click("#view-list");
    const series = page.locator(".series-main").first();
    await expect(series).toHaveAttribute("aria-expanded", "false");
    await page.locator(".series-toggle").first().click();
    await expect(series).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".occurrence-chip").first()).toBeVisible();
    expect(await unlabeledControls(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
