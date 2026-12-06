import { chromium } from "playwright";
import { stressCsv } from "./stress-csv.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: url });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await page.goto("/", { waitUntil: "networkidle" });

await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 500 });

const t0 = Date.now();
await cdp.send("Profiler.start");
await page.locator("#file-input").setInputFiles({
  name: "stress-240x16.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(stressCsv()),
});
await page.locator("#dialog-root").waitFor({ state: "visible", timeout: 120000 });
const { profile } = await cdp.send("Profiler.stop");
console.log("wall", Date.now() - t0, "ms");

const byId = new Map(profile.nodes.map((node) => [node.id, node]));
const self = new Map();
const totalSamples = profile.samples.length;
const deltas = profile.timeDeltas;
const counts = new Map();
for (const sample of profile.samples) counts.set(sample, (counts.get(sample) ?? 0) + 1);
for (const [id, count] of counts) {
  const node = byId.get(id);
  if (!node) continue;
  const frame = node.callFrame;
  const key = `${frame.functionName || "(anonymous)"} ${frame.url.split("/").pop()}:${frame.lineNumber + 1}`;
  self.set(key, (self.get(key) ?? 0) + count);
}
const duration = deltas.reduce((a, b) => a + b, 0);
const rows = [...self.entries()]
  .map(([name, count]) => ({ name, ms: Math.round((count / totalSamples) * duration), samples: count }))
  .sort((a, b) => b.ms - a.ms)
  .slice(0, 30);
console.table(rows);
await browser.close();
