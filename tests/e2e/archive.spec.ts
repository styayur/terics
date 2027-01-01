import { expect, test } from "@playwright/test";
import { confirmImport, gotoAutumnFixture, openMenu, setFiles, trackErrors } from "./helpers";

async function openArchive(page: import("@playwright/test").Page): Promise<void> {
  await openMenu(page, "#menu-archive");
  await expect(page.locator("#dialog-root")).toContainText("学期档案");
}

test.describe("semester archive", () => {
  test("saves, switches, renames, archives, exports and deletes without overwriting", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await setFiles(page, "tests/fixtures/rich.ics");
    await confirmImport(page);
    const title = (await page.locator("#doc-title").textContent())?.trim() || "rich";
    await expect(page.locator("#doc-meta")).toContainText("8 个发生事件");

    await openArchive(page);
    await page.getByRole("button", { name: "保存当前学期" }).click();
    await expect(page.locator("#toast")).toContainText("已保存到本机档案");
    await expect(page.locator(".archive-entry")).toHaveCount(1);
    await expect(page.locator(".archive-entry").first()).toContainText(title);
    await page.locator("#dialog-root .dialog-actions .secondary-button").click();

    await openArchive(page);
    await page.getByRole("button", { name: "新建学期" }).click();
    await expect(page.locator("#prompt-input")).toBeVisible();
    await page.locator("#prompt-input").fill("2027 春季");
    await page.getByRole("button", { name: "新建并打开" }).click();
    await expect(page.locator("#empty-view")).toBeVisible();

    await openArchive(page);
    await page.locator(".archive-entry").first().getByRole("button", { name: "打开" }).click();
    await expect(page.locator("#doc-meta")).toContainText("8 个发生事件");
    await expect(page.locator("#doc-title")).toHaveText(title);

    await openArchive(page);
    await page.locator(".archive-entry").first().getByRole("button", { name: "重命名" }).click();
    await page.locator("#prompt-input").fill("2026 秋季（已整理）");
    await page.getByRole("button", { name: "重命名" }).click();
    await expect(page.locator("#toast")).toContainText("已重命名");
    await expect(page.locator(".archive-entry").first()).toContainText("2026 秋季（已整理）");

    await expect(page.locator(".archive-entry").first().getByRole("button", { name: "归档" })).toBeVisible();
    await page.locator(".archive-entry").first().getByRole("button", { name: "归档" }).click();
    await expect(page.locator(".archive-entry").first()).toContainText("已归档");
    await page.locator(".archive-entry").first().getByRole("button", { name: "恢复" }).click();
    await expect(page.locator(".archive-entry").first()).not.toContainText("已归档");

    const downloadPromise = page.waitForEvent("download");
    await page.locator(".archive-entry").first().getByRole("button", { name: "导出" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain("workspace.json");

    await page.locator(".archive-entry").first().getByRole("button", { name: "删除" }).click();
    await expect(page.locator("#dialog-root")).toContainText("确定删除");
    await page.locator("#dialog-root .danger-button").click();
    await expect(page.locator("#toast")).toContainText("已删除学期档案");
    await expect(page.locator(".archive-entry")).toHaveCount(0);
    await expect(page.locator(".archive-empty")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("keeps the archived semester across a reload", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoAutumnFixture(page);
    await setFiles(page, "tests/fixtures/rich.ics");
    await confirmImport(page);
    await openArchive(page);
    await page.getByRole("button", { name: "保存当前学期" }).click();
    await expect(page.locator(".archive-entry")).toHaveCount(1);
    await page.locator("#dialog-root .dialog-actions .secondary-button").click();
    await page.waitForTimeout(600);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#doc-meta")).toContainText("8 个发生事件");
    await openArchive(page);
    await expect(page.locator(".archive-entry")).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});
