// Captures README screenshots and the workflow GIF frames from the real
// production build. Requires `npm run build`, `npm run build:extension` and a
// preview server (npm run preview) plus `npx playwright install chromium`.
// Dev-only tooling: no product code or runtime dependency is touched.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE_URL = process.env.TERICS_SHOWCASE_URL ?? "http://127.0.0.1:4173/";
const OUT = resolve("artifacts/showcase-captures");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const autumn = resolve("docs/showcase/fixtures/showcase-autumn.terics.json");
const autumnIcs = resolve("docs/showcase/fixtures/showcase-autumn.ics");
const springIcs = resolve("docs/showcase/fixtures/showcase-spring.ics");
const extensionPath = resolve("extension-dist");
const userDataDir = resolve("artifacts/showcase-extension-profile");
rmSync(userDataDir, { recursive: true, force: true });

const errors = [];
function watch(page, label) {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label}: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`${label}: ${error.message}`));
}

async function newContext(browser, viewport = { width: 1440, height: 900 }, scale = 2) {
  return browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
}

async function goto(page) {
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.locator("#empty-view").waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function importFixture(page, file) {
  await page.locator("#file-input").setInputFiles(file);
  await page.locator("#dialog-root[open]").waitFor();
  await page.locator("#dialog-root .primary-button").click();
  await page.locator("#workbench-view:visible").waitFor();
  await page.locator("#doc-meta").waitFor();
}

async function week(page, number) {
  await page.getByRole("button", { name: `第 ${number} 周`, exact: true }).click();
  await page.waitForTimeout(250);
}

async function settle(page) {
  await page.locator("#toast").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);
}

async function snap(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(120);
  await page.screenshot({ path: resolve(OUT, `${name}.png`) });
  console.log(`captured ${name}.png`);
}

async function captureStatic(browser) {
  // Hero: calm teaching-week grid.
  {
    const context = await newContext(browser);
    const page = await context.newPage();
    watch(page, "hero");
    await goto(page);
    await importFixture(page, autumnIcs);
    await week(page, 3);
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await snap(page, "hero");
    await context.close();
  }

  // Workbench: selected block with the inspector open.
  {
    const context = await newContext(browser);
    const page = await context.newPage();
    watch(page, "workbench");
    await goto(page);
    await importFixture(page, autumnIcs);
    await week(page, 3);
    await settle(page);
    await page.locator(".day-column[data-date='2026-09-14'] .event-block").first().click();
    await page.locator("#selection-bar:visible").waitFor();
    await page.getByRole("button", { name: "编辑", exact: true }).click();
    await page.locator("#inspector:visible").waitFor();
    await page.waitForTimeout(250);
    await snap(page, "workbench");
    await context.close();
  }

  // Drag: real drop onto Wednesday opens the instance/series scope dialog.
  {
    const context = await newContext(browser);
    const page = await context.newPage();
    watch(page, "drag");
    await goto(page);
    await importFixture(page, autumnIcs);
    await week(page, 3);
    await settle(page);
    const source = page
      .locator(".day-column[data-date='2026-09-14'] .event-block")
      .filter({ hasText: "学术写作" });
    await source.dragTo(page.locator(".day-column[data-date='2026-09-16']"), { targetPosition: { x: 10, y: 400 } });
    await page.locator("#dialog-root[open]").waitFor();
    await page.waitForTimeout(250);
    await snap(page, "drag-edit");
    await context.close();
  }

  // Semester archive with two saved semesters.
  {
    const context = await newContext(browser);
    const page = await context.newPage();
    watch(page, "archive");
    await goto(page);

    // Spring semester first: import, then point the semester at March 2027.
    await importFixture(page, springIcs);
    await page.click("#menu-button");
    await page.click("#menu-settings");
    await page.locator("#settings-semester").waitFor();
    await page.locator("#settings-title").fill("2027 春季课表");
    await page.locator("#settings-semester").fill("2027-03-01");
    await page.locator("#settings-weeks").fill("18");
    await page.getByRole("button", { name: "保存设置" }).click();
    await page.locator("#dialog-root").waitFor({ state: "hidden" });
    await page.waitForTimeout(300);

    await page.click("#menu-button");
    await page.click("#menu-archive");
    await page.locator("#dialog-root[open]").waitFor();
    await page.getByRole("button", { name: "保存当前学期" }).click();
    await page.locator(".archive-entry").first().waitFor();
    await page.locator("#dialog-root .dialog-actions .secondary-button").click();
    await page.locator("#dialog-root").waitFor({ state: "hidden" });

    // Autumn semester as the current workspace, so the dialog sits over a full grid.
    await page.click("#menu-button");
    await page.click("#menu-archive");
    await page.getByRole("button", { name: "新建学期" }).click();
    await page.locator("#prompt-input").waitFor();
    await page.locator("#prompt-input").fill("2026 秋季课表");
    await page.getByRole("button", { name: "新建并打开" }).click();
    await page.locator("#empty-view").waitFor();

    await importFixture(page, autumnIcs);
    await week(page, 3);
    await settle(page);
    await page.click("#menu-button");
    await page.click("#menu-archive");
    await page.getByRole("button", { name: "保存当前学期" }).click();
    await page.locator(".archive-entry").nth(1).waitFor();
    await settle(page);
    await snap(page, "semester-archive");
    await context.close();
  }
}

async function captureWorkflow(browser) {
  const context = await newContext(browser, { width: 1440, height: 900 }, 1);
  const page = await context.newPage();
  watch(page, "workflow");
  const frames = [];
  let last = Date.now();
  const frame = async (holdMs = 0) => {
    const path = resolve(OUT, `workflow-${String(frames.length).padStart(3, "0")}.png`);
    await page.screenshot({ path });
    const now = Date.now();
    frames.push({ path, duration: Math.max(60, now - last) + holdMs });
    last = now + holdMs;
    if (holdMs) await page.waitForTimeout(holdMs);
  };

  await goto(page);
  await frame(600);

  await page.locator("#file-input").setInputFiles(autumnIcs);
  await page.locator("#dialog-root[open]").waitFor();
  await page.waitForTimeout(250);
  await frame(900);

  await page.locator("#dialog-root .primary-button").click();
  await page.locator("#workbench-view:visible").waitFor();
  await week(page, 3);
  await frame(800);
  // Import feedback is captured once above; let it expire before the drag so
  // the rest of the loop stays clean. Waiting costs wall time, not GIF time.
  await page.locator("#toast").waitFor({ state: "hidden", timeout: 15000 }).catch(() => {});
  last = Date.now();
  await frame(600);

  const source = page
    .locator(".day-column[data-date='2026-09-14'] .event-block")
    .filter({ hasText: "学术写作" });
  const target = page.locator(".day-column[data-date='2026-09-16']");
  const box = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!box || !targetBox) throw new Error("drag geometry unavailable");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  const endX = targetBox.x + 60;
  const endY = targetBox.y + 400;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(startX + ((endX - startX) * step) / 8, startY + ((endY - startY) * step) / 8, { steps: 2 });
    await frame(70);
  }
  await page.mouse.up();
  await page.locator("#dialog-root[open]").waitFor();
  await page.waitForTimeout(250);
  await frame(1000);

  await page.getByRole("button", { name: "仅此次" }).click();
  await page.locator("#toast").filter({ hasText: "已移动" }).waitFor();
  await frame(1000);

  await page.keyboard.press("Control+z");
  await page.waitForTimeout(250);
  await frame(900);

  await page.click("#menu-button");
  await page.locator("#app-menu:visible").waitFor();
  await frame(700);

  const download = page.waitForEvent("download");
  await page.click("#menu-export-all");
  await download;
  await page.waitForTimeout(200);
  await frame(1100);

  writeFileSync(resolve(OUT, "workflow.json"), JSON.stringify(frames, null, 2));
  console.log(`workflow frames: ${frames.length}, total ${frames.reduce((sum, item) => sum + item.duration, 0)} ms`);
  await context.close();
}

async function captureExtension() {
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 410, height: 900 },
    deviceScaleFactor: 2,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  let workers = context.serviceWorkers();
  if (workers.length === 0) workers = [await context.waitForEvent("serviceworker", { timeout: 30_000 })];
  const extensionId = new URL(workers[0].url()).host;
  const page = await context.newPage();
  watch(page, "extension");
  // Fixture context: report a fictional SIS tab so the popup header does not
  // show the unpacked extension's own URL. Extraction itself is not triggered.
  await page.addInitScript(() => {
    try {
      chrome.tabs.query = () =>
        Promise.resolve([
          {
            id: 1,
            url: "https://jwxt.example.edu.cn/jwapp/sys/homeapp/index.do",
            title: "教务系统 · 示例大学",
          },
        ]);
    } catch {
      // chrome.tabs is unavailable outside the extension page; ignore.
    }
  });
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.locator("h1").waitFor();
  const timetable = JSON.parse(readFileSync(autumn, "utf8"));
  await page.evaluate(async (value) => chrome.storage.local.set({ tericsLastExtraction: value }), timetable);
  await page.reload();
  await page.locator("#week-ruler .week-notch").first().waitFor({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(OUT, "extension-popup.png"), fullPage: true });
  console.log("captured extension-popup.png");
  await context.close();
}

const browser = await chromium.launch({ headless: true });
try {
  await captureStatic(browser);
  await captureWorkflow(browser);
} finally {
  await browser.close();
}
await captureExtension();
if (errors.length > 0) {
  console.error("console/page errors:\n" + errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("no console or page errors");
}
