import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { gotoApp, importSample, trackErrors } from "./helpers";

const RC1_FIXTURE = "tests/fixtures/workspace-v0.7.0-rc.1.json";

async function rc1Record(): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(RC1_FIXTURE, "utf8"));
}

async function putStoredRecord(page: Page, record: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("terics-workbench", 2);
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains("workspace")) open.result.createObjectStore("workspace");
        if (!open.result.objectStoreNames.contains("semesters")) open.result.createObjectStore("semesters");
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const tx = database.transaction("workspace", "readwrite");
          tx.objectStore("workspace").put(value, "current");
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => {
            database.close();
            reject(tx.error);
          };
        };
      }),
    record,
  );
}

async function readStoredRecord(page: Page): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const open = indexedDB.open("terics-workbench", 2);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const tx = database.transaction("workspace", "readonly");
          const request = tx.objectStore("workspace").get("current");
          request.onsuccess = () => {
            database.close();
            resolve(request.result as Record<string, unknown> | undefined);
          };
          request.onerror = () => {
            database.close();
            reject(request.error);
          };
        };
      }),
  );
}

test.describe("compatibility and data protection", () => {
  test("restores an rc.1 IndexedDB workspace and keeps groups, backups and sources", async ({ page }) => {
    const errors = trackErrors(page);
    const record = await rc1Record();
    await gotoApp(page);
    await putStoredRecord(page, record);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#workbench-view")).toBeVisible();
    await expect(page.locator("#doc-title")).toHaveText("csv-sample 课表");
    await expect(page.locator("#doc-meta")).toContainText("62 个发生事件");
    await expect(page.locator("#doc-meta")).toContainText("6 个课程组");

    const restored = await readStoredRecord(page);
    expect(restored?.savedAt).toBe(record.savedAt);
    const restoredDoc = restored?.doc as {
      groups: unknown[];
      sources: Array<{ originalText: string; backup?: { base64: string }; stats: { events: number } }>;
    };
    expect(restoredDoc.groups).toHaveLength(6);
    expect(restoredDoc.sources[0]?.originalText.length).toBe(35_787);
    expect(restoredDoc.sources[0]?.backup?.base64.length).toBeGreaterThan(0);
    expect(restoredDoc.sources[0]?.stats.events).toBe(62);

    await importSample(page);
    await expect(page.locator("#toast")).toContainText("没有新增事件");
    await expect(page.locator("#save-state")).toContainText("已保存");
    await expect.poll(async () => (await readStoredRecord(page))?.savedAt).not.toBe(record.savedAt);
    const resaved = await readStoredRecord(page);
    const resavedDoc = resaved?.doc as { groups: unknown[]; sources: Array<{ backup?: { base64: string } }> };
    expect(resavedDoc.groups).toHaveLength(6);
    expect(resavedDoc.sources).toHaveLength(1);
    expect(resavedDoc.sources[0]?.backup?.base64.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test("opens an rc.1 workspace file and re-saves it with raw backups intact", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);
    await page.locator("#file-input").setInputFiles(RC1_FIXTURE);
    await expect(page.locator("#dialog-root")).toContainText("打开工作区文件？");
    await page.locator("#dialog-root .primary-button").click();
    await expect(page.locator("#workbench-view")).toBeVisible();
    await expect(page.locator("#doc-title")).toHaveText("csv-sample 课表");
    await expect(page.locator("#doc-meta")).toContainText("62 个发生事件");

    await page.click("#menu-button");
    await expect(page.locator("#app-menu")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.click("#menu-save-workspace");
    const download = await downloadPromise;
    const saved = JSON.parse(await readFile((await download.path())!, "utf8")) as {
      schema: string;
      doc: {
        groups: unknown[];
        sources: Array<{ originalText: string; backup?: { base64: string; fileName: string }; timetable?: unknown }>;
      };
    };
    expect(saved.schema).toBe("terics.calendar.document/2");
    expect((saved.doc as { meta?: { workspaceId?: string } }).meta?.workspaceId).toMatch(/^ws-/);
    expect(saved.doc.groups).toHaveLength(6);
    expect(saved.doc.sources[0]?.originalText.length).toBe(35_787);
    expect(saved.doc.sources[0]?.backup?.fileName).toBe("terics_sample.csv");
    expect(saved.doc.sources[0]?.backup?.base64.length).toBeGreaterThan(0);
    expect(saved.doc.sources[0]?.timetable).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test("keeps a corrupted local workspace intact and recovers through a new import", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);

    const corrupted = {
      schema: "terics.calendar.document/1",
      savedAt: "2026-12-06T00:00:00.000Z",
      doc: {
        schema: "terics.calendar.document/1",
        revision: 3,
        settings: { title: "损坏的工作区", semesterStart: "2026-08-31", teachingWeeks: 20, timezone: "Asia/Shanghai", alarmMinutes: 10 },
        sources: [{ id: "broken", title: "损坏来源", originalText: "x", calendar: { name: "VCALENDAR", components: "not-an-array" } }],
        groups: [],
      },
    };
    await putStoredRecord(page, corrupted);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#toast")).toContainText("读取本机工作区失败");
    await expect(page.locator("#empty-view")).toBeVisible();

    const preserved = await readStoredRecord(page);
    expect(preserved?.savedAt).toBe(corrupted.savedAt);
    expect((preserved?.doc as { sources: unknown[] }).sources).toHaveLength(1);

    const wrongSchema = { ...corrupted, schema: "terics.calendar.document/0" };
    await putStoredRecord(page, wrongSchema);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#toast")).toContainText("读取本机工作区失败");
    await expect(page.locator("#empty-view")).toBeVisible();
    expect((await readStoredRecord(page))?.schema).toBe("terics.calendar.document/0");

    await importSample(page);
    await expect(page.locator("#workbench-view")).toBeVisible();
    await expect(page.locator("#doc-meta")).toContainText("62 个发生事件");
    await expect(page.locator("#save-state")).toContainText("已保存");
    await expect.poll(async () => (await readStoredRecord(page))?.schema).toBe("terics.calendar.document/2");
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#workbench-view")).toBeVisible();
    expect((await readStoredRecord(page))?.schema).toBe("terics.calendar.document/2");
    expect(errors).toEqual([]);
  });
});
