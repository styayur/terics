import { describe, expect, it } from "vitest";
import { parseSafeHtml } from "../src/core/parsers/safe-html";

describe("HTML parsing boundary", () => {
  it("removes executable markup and resource-loading attributes before extraction", () => {
    const root = parseSafeHtml(`
      <base href="https://attacker.example/">
      <meta http-equiv="refresh" content="0;url=https://attacker.example/">
      <link rel="stylesheet" href="https://attacker.example/style.css">
      <script>window.__tericsXss = 1</script>
      <iframe src="https://attacker.example/" srcdoc="<script>parent.__tericsXss=1</script>"></iframe>
      <object data="https://attacker.example/"></object>
      <svg onload="window.__tericsXss=1"><text>hidden SVG text</text></svg>
      <template><img src="https://attacker.example/template"></template>
      <table onclick="window.__tericsXss=1" style="background:url(https://attacker.example/bg)">
        <tr><td rowspan="2" colspan="3">
          <img src="https://attacker.example/image" onerror="window.__tericsXss=1">
          <a href="javascript:alert(1)">安全课</a><br>1-2周
        </td></tr>
      </table>
    `);
    expect(root.querySelector("script,style,link,meta,base,iframe,object,svg,img,template")).toBeNull();
    expect(root.querySelector("[onclick],[onerror],[onload],[style],[src],[srcdoc],[data]")).toBeNull();
    expect(root.querySelector("a")?.hasAttribute("href")).toBe(false);
    expect(root.querySelector("td")?.getAttribute("rowspan")).toBe("2");
    expect(root.querySelector("td")?.getAttribute("colspan")).toBe("3");
    expect(root.textContent).toContain("安全课");
    expect(root.textContent).not.toContain("__tericsXss");
    expect(root.querySelector("br")).not.toBeNull();
  });

  it("preserves encoded text and link query parameters without reinterpreting them", () => {
    const root = parseSafeHtml(`
      <table><tr><td>&lt;img src=x onerror=alert(1)&gt; &amp; 安全课</td></tr></table>
      <a href="https://example.edu.cn/?term=1&amp;week=2">portal</a>
    `);
    expect(root.querySelector("td")?.textContent).toBe("<img src=x onerror=alert(1)> & 安全课");
    expect(root.querySelector("img")).toBeNull();
    expect(root.querySelector("a")?.getAttribute("href")).toBe("https://example.edu.cn/?term=1&week=2");
  });
});
