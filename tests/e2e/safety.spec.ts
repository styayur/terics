import { expect, test } from "@playwright/test";
import { confirmImport, gotoApp, importSample, openMenu, setFiles, trackErrors } from "./helpers";

test.describe("safety and external services", () => {
  test.describe("HTML and ICS input", () => {
    test.use({ bypassCSP: true });

    test("sanitizes HTML timetable input and never executes embedded markup", async ({ page }) => {
      const requests: string[] = [];
      await page.route("**/security-probe/**", async (route) => {
        requests.push(route.request().url());
        await route.fulfill({ status: 200, body: "" });
      });
      const errors = trackErrors(page);
      await gotoApp(page);

      const html = `
        <html><head>
          <meta http-equiv="refresh" content="0;url=/security-probe/navigation">
          <link rel="stylesheet" href="/security-probe/style">
          <script src="/security-probe/script"></script>
        </head><body onload="window.__htmlXss=1">
          <script>window.__htmlXss=1</script>
          <img src="/security-probe/image" onerror="window.__htmlXss=1">
          <iframe src="/security-probe/frame" srcdoc="<script>parent.__htmlXss=1</script>"></iframe>
          <svg onload="window.__htmlXss=1"></svg>
          <table><tr><td>节次</td><td>周一</td><td>周二</td></tr><tr><td>1-2节</td>
            <td>&lt;img src=x onerror=alert(1)&gt; &amp; 安全课<br>第1-2周<br>测试老师<br>A101</td>
          <td></td></tr></table>
        </body></html>`;
      await setFiles(page, { name: "untrusted.html", mimeType: "text/html", buffer: Buffer.from(html) });
      await confirmImport(page);
      await page.locator('.week-notch[aria-label="第 1 周"]').click();
      await expect(page.locator("#week-host .event-block", { hasText: "安全课" })).toBeVisible();

      const injectedIcs = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//probe//EN",
        "BEGIN:VEVENT",
        "UID:probe-ics@example.com",
        "DTSTAMP:20260801T000000Z",
        "DTSTART;TZID=Asia/Shanghai:20260907T080000",
        "DTEND;TZID=Asia/Shanghai:20260907T090000",
        "SUMMARY:<img src=x onerror=window.__icsXss=1> ICS 注入",
        "DESCRIPTION:<script>window.__icsXss=1</script> 外部资源 <img src=/security-probe/ics>",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n");
      await setFiles(page, { name: "injected.ics", mimeType: "text/calendar", buffer: Buffer.from(injectedIcs) });
      await confirmImport(page);
      await page.locator('.week-notch[aria-label="第 2 周"]').click();
      await expect(page.locator("#week-host .event-block", { hasText: "ICS 注入" })).toBeVisible();

      await page.waitForLoadState("networkidle");
      expect(requests).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { __htmlXss?: number }).__htmlXss ?? 0)).toBe(0);
      expect(await page.evaluate(() => (window as unknown as { __icsXss?: number }).__icsXss ?? 0)).toBe(0);
      await expect(page.locator("#week-host img, #week-host iframe, #week-host svg[onload]")).toHaveCount(0);
      await expect(page.locator("#list-host img, #list-host iframe")).toHaveCount(0);
      expect(errors.filter((text) => !text.includes("Content Security Policy"))).toEqual([]);
    });

    test("rejects an ICS above the 10 MiB limit before parsing it", async ({ page }) => {
      const errors = trackErrors(page);
      await gotoApp(page);
      const oversized = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-PAD:${"A".repeat(10 * 1024 * 1024)}`;
      await page.locator("#file-input").setInputFiles({
        name: "oversized.ics",
        mimeType: "text/calendar",
        buffer: Buffer.from(oversized),
      });
      await expect(page.locator("#dialog-root")).toBeVisible();
      await expect(page.locator("#dialog-root")).toContainText("文件未导入");
      await expect(page.locator("#dialog-root")).toContainText("超过 10 MiB 安全上限");
      await expect(page.locator("#empty-view")).toBeVisible();
      expect(errors).toEqual([]);
    });
  });

  test("renders untrusted calendar text in the info dialog without executing markup", async ({ page }) => {
    const errors = trackErrors(page);
    await gotoApp(page);

    const hostile = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Terics tests//EN",
      "X-WR-CALNAME:<img src=x onerror=\"window.__xss=1\">恶意来源",
      "BEGIN:VEVENT",
      "UID:hostile-<b>uid</b>@terics.test",
      "DTSTAMP:20260901T000000Z",
      "DTSTART:20260907T080000Z",
      "DTEND:20260907T090000Z",
      "SUMMARY:<img src=x onerror=\"window.__xss=2\">恶意课程",
      "DESCRIPTION:<script>window.__xss=3</script>教师：张三",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    await setFiles(page, { name: "hostile.ics", mimeType: "text/calendar", buffer: Buffer.from(hostile) });
    await confirmImport(page);
    await expect(page.locator("#doc-meta")).toContainText("1 个发生事件");

    await page.click("#info-button");
    await expect(page.locator("#dialog-root")).toBeVisible();
    const dialog = page.locator("#dialog-root");
    await expect(dialog).toContainText("恶意来源");
    await expect(dialog).toContainText("<img src=x");
    expect(await dialog.locator("img").count()).toBe(0);
    expect(await dialog.locator("script").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

    await page.click("#info-tab-usage");
    await expect(dialog).toContainText("使用");
    expect(await dialog.locator("img, script").count()).toBe(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("shows Google sync as unavailable without OAuth and keeps URLs local", async ({ page }) => {
    const errors = trackErrors(page);
    const externalRequests: string[] = [];
    page.on("request", (request) => {
      if (!request.url().startsWith("http://127.0.0.1:4173")) externalRequests.push(request.url());
    });
    await gotoApp(page);
    await expectEmptyStateText(page);

    const icsOnly = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Terics tests//EN",
      "BEGIN:VEVENT",
      "UID:guard-check@terics.test",
      "DTSTAMP:20260901T000000Z",
      "DTSTART:20260907T080000Z",
      "DTEND:20260907T090000Z",
      "SUMMARY:单次事件",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    await setFiles(page, { name: "guard-check.ics", mimeType: "text/calendar", buffer: Buffer.from(icsOnly) });
    await confirmImport(page);

    await page.click("#menu-button");
    await page.click("#menu-google");
    await expect(page.locator("#toast")).toContainText("请先导入 CSV/HTML/XLSX");

    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.deleteDatabase("terics-workbench");
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        }),
    );
    await page.reload({ waitUntil: "networkidle" });
    await expectEmptyStateText(page);

    await importSample(page);
    await openMenu(page, "#menu-google");
    await expect(page.locator("#dialog-root")).toContainText("OAuth 未配置");
    await expect(page.locator("#dialog-root")).toContainText("VITE_GOOGLE_CLIENT_ID");
    await expect(page.getByRole("button", { name: "连接 Google" })).toBeDisabled();
    await expect(page.locator("#google-source")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#dialog-root")).toBeHidden();

    await openMenu(page, "#menu-url");
    const urlInput = page.locator("#url-input");
    await urlInput.fill("https://jwxt.whut.edu.cn/jwapp/sys/homeapp/index.html#/home");
    await page.getByRole("button", { name: "识别学校" }).click();
    await expect(page.locator("#dialog-root")).toContainText("武汉理工");
    await expect(page.locator("#dialog-root")).toContainText("99% · verified");
    await expect(page.locator("#dialog-root")).toContainText("whut-wisedu-jwapp");
    await expect(page.locator("#dialog-root")).toContainText("99%");

    await urlInput.fill("javascript:alert(1)");
    await page.getByRole("button", { name: "识别学校" }).click();
    await expect(page.locator("#dialog-root")).toContainText("仅允许 HTTP 或 HTTPS");
    await page.keyboard.press("Escape");

    expect(externalRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
});

async function expectEmptyStateText(page: import("@playwright/test").Page): Promise<void> {
  await expect(page.locator("#empty-view")).toBeVisible();
  await expect(page.locator("#empty-title")).toHaveText("导入课表");
}
