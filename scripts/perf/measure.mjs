import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { stressCsv } from "./stress-csv.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const coldRuns = Number(process.argv[3] ?? 7);
const sample = await readFile("fixtures/csv/terics_sample.csv");
const stress = stressCsv();

const browser = await chromium.launch();

function median(values) {
  const usable = values.filter((value) => value >= 0);
  const sorted = [...usable].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

async function newPage() {
  const context = await browser.newContext({ baseURL: url });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__longTasks.push({ start: entry.startTime, duration: entry.duration });
    }).observe({ type: "longtask", buffered: true });
    window.__paints = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__paints.push({ name: entry.name, start: entry.startTime });
    }).observe({ type: "paint", buffered: true });
  });
  return { context, page };
}

async function longTasks(page) {
  const tasks = await page.evaluate(() => window.__longTasks);
  return {
    count: tasks.length,
    total: Math.round(tasks.reduce((sum, task) => sum + task.duration, 0)),
    max: Math.round(Math.max(0, ...tasks.map((task) => task.duration))),
  };
}

const cold = [];
for (let index = 0; index < coldRuns; index += 1) {
  const { context, page } = await newPage();
  const t0 = Date.now();
  await page.goto("/", { waitUntil: "commit" });
  await page.locator("#empty-view").waitFor({ state: "visible", timeout: 30000 });
  const emptyVisible = Date.now() - t0;
  const data = await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const entry = performance.getEntriesByType("navigation")[0];
    return {
      paints: performance.getEntriesByType("paint").map((paint) => ({ name: paint.name, start: paint.startTime })),
      nav: entry ? { responseEnd: entry.responseEnd, domContentLoaded: entry.domContentLoadedEventEnd, load: entry.loadEventEnd } : null,
    };
  });
  await context.close();
  cold.push({
    emptyVisibleMs: emptyVisible,
    firstPaint: Math.round(data.paints.find((paint) => paint.name === "first-paint")?.start ?? -1),
    firstContentfulPaint: Math.round(data.paints.find((paint) => paint.name === "first-contentful-paint")?.start ?? -1),
    loadEvent: Math.round(data.nav?.load ?? -1),
  });
}

const sampleRun = { preview: 0, apply: 0 };
{
  const { context, page } = await newPage();
  await page.goto("/", { waitUntil: "networkidle" });
  let start = Date.now();
  await page.locator("#file-input").setInputFiles({ name: "terics_sample.csv", mimeType: "text/csv", buffer: sample });
  await page.locator("#dialog-root").waitFor({ state: "visible" });
  sampleRun.preview = Date.now() - start;
  start = Date.now();
  await page.locator("#dialog-root .primary-button").click();
  await page.waitForFunction(() => /62 个发生事件/.test(document.querySelector("#doc-meta")?.textContent ?? ""), undefined, { timeout: 60000 });
  sampleRun.apply = Date.now() - start;
  sampleRun.longTasks = await longTasks(page);
  await context.close();
}

const stressRun = { preview: 0, apply: 0 };
let heap = {};
{
  const { context, page } = await newPage();
  await page.goto("/", { waitUntil: "networkidle" });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  const heapNow = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const find = (name) => metrics.find((metric) => metric.name === name)?.value ?? 0;
    return { jsHeapUsedMB: +(find("JSHeapUsedSize") / 1048576).toFixed(1), jsHeapTotalMB: +(find("JSHeapTotalSize") / 1048576).toFixed(1), domNodes: find("Nodes") };
  };
  heap.cold = await heapNow();

  let start = Date.now();
  await page.locator("#file-input").setInputFiles({ name: "stress-240x16.csv", mimeType: "text/csv", buffer: Buffer.from(stress) });
  await page.locator("#dialog-root").waitFor({ state: "visible", timeout: 120000 });
  stressRun.preview = Date.now() - start;
  start = Date.now();
  await page.locator("#dialog-root .primary-button").click();
  await page.waitForFunction(() => /3,?840 个发生事件/.test(document.querySelector("#doc-meta")?.textContent ?? ""), undefined, { timeout: 120000 });
  stressRun.apply = Date.now() - start;
  stressRun.longTasks = await longTasks(page);
  heap.afterStress = await heapNow();
  await context.close();
}

const editRun = { batchMs: 0, inspectorMs: 0, dialogMs: 0, commitMs: 0, undo: [], redo: [] };
{
  const { context, page } = await newPage();
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#file-input").setInputFiles({ name: "terics_sample.csv", mimeType: "text/csv", buffer: sample });
  await page.locator("#dialog-root").waitFor({ state: "visible" });
  await page.locator("#dialog-root .primary-button").click();
  await page.waitForFunction(() => /62 个发生事件/.test(document.querySelector("#doc-meta")?.textContent ?? ""));
  await page.click("#view-list");
  const series = page.locator(".series", { hasText: "数据结构" }).first();
  await series.locator(".series-main").click();
  await page.locator("#selection-count").waitFor({ state: "visible" });
  const start = Date.now();
  await page.click("#selection-edit");
  await page.locator("#inspector").waitFor({ state: "visible" });
  editRun.inspectorMs = Date.now() - start;
  await page.locator("#inspector-location").fill("PERF-101");
  const saveStart = Date.now();
  await page.click("#inspector-save");
  await page.locator("#dialog-root").waitFor({ state: "visible" });
  editRun.dialogMs = Date.now() - saveStart;
  editRun.batchMs = Date.now() - start;
  const commitStart = Date.now();
  await page.locator("#dialog-root .primary-button").click();
  await page.waitForFunction(() => /已更新 15 个事件/.test(document.querySelector("#toast")?.textContent ?? ""));
  editRun.commitMs = Date.now() - commitStart;
  editRun.longTasks = await longTasks(page);

  await page.keyboard.press("Escape");
  await page.click("#view-week");
  for (let index = 0; index < 11; index += 1) {
    await page.locator("#week-host .event-block").first().click();
    await page.click("#selection-edit");
    await page.locator("#inspector-location").fill(`PERF-${index}`);
    await page.evaluate(() => {
      const toast = document.querySelector("#toast");
      if (toast) toast.textContent = "";
    });
    await page.click("#inspector-save");
    await page.waitForFunction(() => /已更新 1 个事件/.test(document.querySelector("#toast")?.textContent ?? ""));
    await page.keyboard.press("Escape");
  }

  for (let index = 0; index < 10; index += 1) {
    if (!(await page.locator("#undo-button").isEnabled())) break;
    const t = Date.now();
    await page.click("#undo-button");
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent === "已撤销");
    editRun.undo.push(Date.now() - t);
  }
  for (let index = 0; index < 10; index += 1) {
    if (!(await page.locator("#redo-button").isEnabled())) break;
    const t = Date.now();
    await page.click("#redo-button");
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent === "已重做");
    editRun.redo.push(Date.now() - t);
  }

  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const find = (name) => metrics.find((metric) => metric.name === name)?.value ?? 0;
  heap.afterCycles = { jsHeapUsedMB: +(find("JSHeapUsedSize") / 1048576).toFixed(1), jsHeapTotalMB: +(find("JSHeapTotalSize") / 1048576).toFixed(1), domNodes: find("Nodes") };
  await context.close();
}

console.log(
  JSON.stringify(
    {
      url,
      cold,
      coldSummary: {
        runs: cold.length,
        emptyVisibleMedian: median(cold.map((run) => run.emptyVisibleMs)),
        firstPaintMedian: median(cold.map((run) => run.firstPaint)),
        firstContentfulPaintMedian: median(cold.map((run) => run.firstContentfulPaint)),
        loadEventMedian: median(cold.map((run) => run.loadEvent)),
      },
      sample: sampleRun,
      stress: stressRun,
      edit: { batchMs: editRun.batchMs, inspectorMs: editRun.inspectorMs, dialogMs: editRun.dialogMs, commitMs: editRun.commitMs, longTasks: editRun.longTasks, undo: editRun.undo, redo: editRun.redo, undoMedian: median(editRun.undo), redoMedian: median(editRun.redo) },
      heap,
    },
    null,
    1,
  ),
);
await browser.close();
