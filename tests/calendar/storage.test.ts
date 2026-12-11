import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  describeStorageError,
  parseWorkspaceFile,
  serializeWorkspaceFile,
  validateDocument,
} from "../../src/calendar/storage";
import { createEmptyDocument, defaultSettings } from "../../src/calendar/document";
import {
  CALENDAR_DOCUMENT_SCHEMA,
  DOC_MAX_SOURCES,
  type CalendarDocument,
} from "../../src/calendar/types";
import { DEFAULT_PERIODS } from "../../src/core/types";

const RC1_FIXTURE = "tests/fixtures/workspace-v0.7.0-rc.1.json";

function rc1Text(): string {
  return readFileSync(RC1_FIXTURE, "utf8");
}

function rc1Document(): CalendarDocument {
  return parseWorkspaceFile(rc1Text());
}

describe("workspace compatibility", () => {
  it("reads a workspace saved by v0.7.0-rc.1 without data loss", () => {
    const doc = rc1Document();
    expect(doc.schema).toBe(CALENDAR_DOCUMENT_SCHEMA);
    expect(doc.meta.workspaceId).toMatch(/^ws-[A-Za-z0-9-]{4,80}$/);
    expect(Number.isFinite(Date.parse(doc.meta.createdAt))).toBe(true);
    expect(doc.settings).toEqual({
      title: "csv-sample 课表",
      semesterStart: "2026-08-31",
      teachingWeeks: 20,
      timezone: "Asia/Shanghai",
      alarmMinutes: 10,
      periods: DEFAULT_PERIODS,
    });
    expect(doc.groups.map((group) => group.title)).toEqual([
      "高等数学A",
      "大学英语",
      "数据结构",
      "体育(篮球)",
      "示例课程08",
      "跨月实验",
    ]);
    expect(doc.sources).toHaveLength(1);
    const source = doc.sources[0]!;
    expect(source.kind).toBe("csv");
    expect(source.stats.events).toBe(62);
    expect(source.originalText.length).toBe(35_787);
    expect(source.backup?.base64.length).toBeGreaterThan(0);
    expect(source.backup?.fileName).toBe("terics_sample.csv");
    expect(source.timetable).toBeTruthy();
    expect(source.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(source.originHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("round-trips the rc.1 workspace through the current serializer", () => {
    const original = rc1Document();
    const serialized = JSON.parse(serializeWorkspaceFile(original));
    expect(serialized.schema).toBe(CALENDAR_DOCUMENT_SCHEMA);
    expect(serialized.doc.schema).toBe(CALENDAR_DOCUMENT_SCHEMA);
    expect(serialized.doc.meta).toEqual(original.meta);
    const reparsed = parseWorkspaceFile(JSON.stringify(serialized));
    expect(reparsed.settings).toEqual(original.settings);
    expect(reparsed.groups).toEqual(original.groups);
    expect(reparsed.meta).toEqual(original.meta);
    expect(reparsed.sources).toHaveLength(original.sources.length);
    expect(reparsed.sources[0]!.originalText).toBe(original.sources[0]!.originalText);
    expect(reparsed.sources[0]!.backup).toEqual(original.sources[0]!.backup);
    expect(reparsed.sources[0]!.stats).toEqual(original.sources[0]!.stats);
  });

  it("rejects a current-schema document without workspace metadata", () => {
    const record = JSON.parse(serializeWorkspaceFile(rc1Document()));
    delete record.doc.meta;
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/元数据/);
    record.doc.meta = { createdAt: "not-a-date", workspaceId: "ws-test-0000" };
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/元数据/);
    record.doc.meta = { createdAt: new Date().toISOString(), workspaceId: "bad id" };
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/元数据/);
  });

  it("migrates legacy workspace metadata in memory", () => {
    const record = JSON.parse(rc1Text());
    const sourceSnapshot = record.doc.sources;
    const doc = validateDocument(record);
    expect(doc.schema).toBe(CALENDAR_DOCUMENT_SCHEMA);
    expect(doc.meta.workspaceId).toMatch(/^ws-/);
    expect(Number.isFinite(Date.parse(doc.meta.createdAt))).toBe(true);
    expect(doc.sources).toEqual(sourceSnapshot);
  });

  it("maps storage failures to actionable messages", () => {
    expect(describeStorageError({ name: "QuotaExceededError", message: "full" })).toMatch(/存储空间不足/);
    expect(describeStorageError({ name: "VersionError", message: "old" })).toMatch(/较新的 terics/);
    expect(describeStorageError(new Error("自定义失败"))).toBe("自定义失败");
  });

  it("rejects a different schema instead of guessing", () => {
    const record = JSON.parse(rc1Text());
    record.schema = "terics.calendar.document/0";
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/版本不兼容/);
  });

  it("rejects a document whose sources or groups are missing", () => {
    const record = JSON.parse(rc1Text());
    record.doc.sources = "not-an-array";
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/文档结构无效/);
    const noSettings = JSON.parse(rc1Text());
    delete noSettings.doc.settings;
    expect(() => parseWorkspaceFile(JSON.stringify(noSettings))).toThrow(/工作区设置无效/);
  });

  it("rejects a source without a valid calendar structure", () => {
    const record = JSON.parse(rc1Text());
    record.doc.sources[0].calendar = { name: "VEVENT", components: [] };
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/缺少有效的日历结构/);
    const missingText = JSON.parse(rc1Text());
    delete missingText.doc.sources[0].originalText;
    expect(() => parseWorkspaceFile(JSON.stringify(missingText))).toThrow(/数据源字段缺失/);
  });

  it("enforces the source quota when validating a stored workspace", () => {
    const doc = createEmptyDocument(defaultSettings());
    const template = rc1Document().sources[0]!;
    doc.sources = Array.from({ length: DOC_MAX_SOURCES + 1 }, (_, index) => ({
      ...template,
      id: `src-${index}`,
    }));
    expect(() => validateDocument({ schema: CALENDAR_DOCUMENT_SCHEMA, savedAt: new Date().toISOString(), doc })).toThrow(
      /数据源数量超过安全上限/,
    );
  });

  it("rejects corrupt or overlapping period schedules instead of guessing", () => {
    const record = JSON.parse(rc1Text());
    record.doc.settings.periods = [
      { index: 1, start: "08:00", end: "08:45" },
      { index: 2, start: "08:30", end: "09:15" },
    ];
    expect(() => parseWorkspaceFile(JSON.stringify(record))).toThrow(/作息制度无效/);
    const inverted = JSON.parse(rc1Text());
    inverted.doc.settings.periods = [{ index: 1, start: "09:00", end: "08:45" }];
    expect(() => parseWorkspaceFile(JSON.stringify(inverted))).toThrow(/作息制度无效/);
  });

  it("rejects malformed JSON without throwing a parser-specific error", () => {
    expect(() => parseWorkspaceFile("{not json")).toThrow(/不是有效的工作区 JSON 文件/);
  });
});
