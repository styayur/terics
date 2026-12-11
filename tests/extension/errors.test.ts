import { describe, expect, it } from "vitest";
import { describeExtractFailure, incompletenessNote, unsupportedPage } from "../../extension/errors";

describe("extension error descriptions", () => {
  it("flags non-http pages", () => {
    expect(unsupportedPage(undefined)).toBe(true);
    expect(unsupportedPage("chrome://extensions")).toBe(true);
    expect(unsupportedPage("file:///tmp/timetable.html")).toBe(true);
    expect(unsupportedPage("https://jwxt.whut.edu.cn/")).toBe(false);
    expect(unsupportedPage("http://127.0.0.1:4173/")).toBe(false);
  });

  it("explains unsupported pages before other codes", () => {
    const failure = describeExtractFailure({ code: "no_connector", tabUrl: "chrome://extensions" });
    expect(failure.title).toBe("当前页面不受支持");
    expect(failure.detail).toContain("只读脚本");
  });

  it("explains a missing connector with the original message", () => {
    const failure = describeExtractFailure({
      code: "no_connector",
      message: "页面缺少课表容器",
      tabUrl: "https://jwxt.whut.edu.cn/",
    });
    expect(failure.title).toBe("未识别到支持的教务课表");
    expect(failure.detail).toContain("页面缺少课表容器");
  });

  it("explains changed page structure and invalid messages", () => {
    expect(describeExtractFailure({ code: "extract_failed", tabUrl: "https://jwxt.whut.edu.cn/" }).title).toContain("页面结构可能已变化");
    expect(describeExtractFailure({ code: "invalid_message", tabUrl: "https://jwxt.whut.edu.cn/" }).title).toContain("消息无效");
  });

  it("falls back to a retry path for unknown failures", () => {
    const failure = describeExtractFailure({ message: "", tabUrl: "https://jwxt.whut.edu.cn/" });
    expect(failure.title).toBe("提取失败");
    expect(failure.detail).toContain("导入");
  });
});

describe("extension incompleteness notes", () => {
  it("blocks empty and failed results", () => {
    expect(incompletenessNote({ validationStatus: "verified", eventCount: 0, conflictCount: 0 })).toContain("没有生成");
    expect(incompletenessNote({ validationStatus: "failed", eventCount: 3, conflictCount: 0 })).toContain("不完整");
  });

  it("asks for confirmation on partial parses and conflicts", () => {
    expect(incompletenessNote({ validationStatus: "partial", eventCount: 3, conflictCount: 0 })).toContain("缺失字段");
    expect(incompletenessNote({ validationStatus: "verified", eventCount: 3, conflictCount: 2 })).toContain("2 处");
  });

  it("returns null for a complete result", () => {
    expect(incompletenessNote({ validationStatus: "verified", eventCount: 3, conflictCount: 0 })).toBeNull();
  });
});
