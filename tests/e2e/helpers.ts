import { expect, type Locator, type Page } from "@playwright/test";

export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

export async function gotoApp(page: Page, hash = ""): Promise<void> {
  await page.goto(hash ? `./${hash}` : "./", { waitUntil: "networkidle" });
}

/** September fixtures use week 2 of the semester beginning 2026-08-31. */
export async function gotoAutumnFixture(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date("2026-09-08T04:00:00Z"));
  await gotoApp(page);
}

export function appBaseURL(page: Page): string {
  const url = new URL(page.url());
  url.hash = "";
  url.search = "";
  return url.href;
}

export async function expectEmptyState(page: Page): Promise<void> {
  await expect(page.locator("#empty-view")).toBeVisible();
  await expect(page.getByRole("button", { name: /导入课表文件/ })).toBeVisible();
  await expect(page.locator("#workbench-view")).toBeHidden();
}

export async function setFiles(page: Page, files: Parameters<Locator["setInputFiles"]>[0]): Promise<void> {
  await page.locator("#file-input").setInputFiles(files);
  await expect(page.locator("#dialog-root")).toBeVisible();
}

export async function confirmImport(page: Page): Promise<void> {
  await page.locator("#dialog-root .primary-button").click();
  await expect(page.locator("#workbench-view")).toBeVisible();
}

export async function importSample(page: Page): Promise<void> {
  await page.click("#menu-button");
  await expect(page.locator("#app-menu")).toBeVisible();
  await page.click("#menu-sample");
  await expect(page.locator("#dialog-root")).toBeVisible();
  await confirmImport(page);
  await expect(page.locator("#doc-meta")).toContainText("62 个发生事件");
}

export async function importRich(page: Page): Promise<void> {
  await setFiles(page, "tests/fixtures/rich.ics");
  await expect(page.locator("#dialog-root")).toContainText("预计新增");
  await confirmImport(page);
  await expect(page.locator("#doc-meta")).toContainText("8 个发生事件");
}

export async function openMenu(page: Page, item: string): Promise<void> {
  await page.click("#menu-button");
  await expect(page.locator("#app-menu")).toBeVisible();
  await page.click(item);
  await expect(page.locator("#dialog-root")).toBeVisible();
}
