import { chromium } from "playwright";
import { stressCsv } from "./stress-csv.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const csv = stressCsv();
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: url });
const page = await context.newPage();
await page.addInitScript(() => {
  window.__longTasks = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__longTasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: "longtask", buffered: true });
});

await page.goto("/", { waitUntil: "networkidle" });
const t0 = Date.now();
await page.locator("#file-input").setInputFiles({
  name: "stress-240x16.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(csv),
});
await page.locator("#dialog-root").waitFor({ state: "visible", timeout: 120000 });
const preview = Date.now() - t0;
const summary = await page.locator("#dialog-root").innerText();
const t1 = Date.now();
await page.locator("#dialog-root .primary-button").click();
await page.locator("#doc-meta").waitFor({ state: "visible", timeout: 120000 });
await page.waitForFunction(() => /3,?840 个发生事件/.test(document.querySelector("#doc-meta")?.textContent || ""), undefined, { timeout: 120000 });
const apply = Date.now() - t1;
const tasks = await page.evaluate(() => window.__longTasks);
const total = tasks.reduce((sum, task) => sum + task.duration, 0);
console.log(
  JSON.stringify(
    {
      url,
      preview,
      apply,
      summary: summary.split("\n").filter(Boolean).slice(0, 12),
      longTasks: { count: tasks.length, total: Math.round(total), max: Math.round(Math.max(0, ...tasks.map((t) => t.duration))) },
    },
    null,
    1,
  ),
);
await browser.close();
