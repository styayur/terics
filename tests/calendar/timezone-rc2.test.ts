import { describe, expect, it } from "vitest";
import { createEmptyDocument, defaultSettings, parseSource } from "../../src/calendar/document";
import { analyzeTimezoneConflicts, serializeDocument, TimezoneConflictError } from "../../src/calendar/serialize";
import type { CalendarDocument } from "../../src/calendar/types";

function calendar(events: string[], options: { name?: string; top?: string[] } = {}): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//terics-tests//EN",
    `X-WR-CALNAME:${options.name ?? "测试"}`,
    ...(options.top ?? []),
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}

function timezone(offsetTo: string, order: "normal" | "shuffled" = "normal"): string {
  const lines = ["TZID:Custom/Zone", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0800", `TZOFFSETTO:${offsetTo}`, "END:STANDARD"];
  if (order === "shuffled") return ["BEGIN:VTIMEZONE", "BEGIN:STANDARD", "TZOFFSETTO:" + offsetTo, "TZOFFSETFROM:+0800", "TZID:Custom/Zone", "DTSTART:19700101T000000", "END:STANDARD", "END:VTIMEZONE"].join("\r\n");
  return ["BEGIN:VTIMEZONE", ...lines, "END:VTIMEZONE"].join("\r\n");
}

const EVENT = [
  "BEGIN:VEVENT",
  "UID:tz@terics.test",
  "DTSTART;TZID=Custom/Zone:20260907T080000",
  "DTEND;TZID=Custom/Zone:20260907T094000",
  "SUMMARY:自定义时区课程",
  "END:VEVENT",
].join("\r\n");

const OTHER_EVENT = [
  "BEGIN:VEVENT",
  "UID:tz2@terics.test",
  "DTSTART;TZID=Custom/Zone:20260909T080000",
  "SUMMARY:另一节课",
  "END:VEVENT",
].join("\r\n");

async function makeDoc(parts: string[]): Promise<CalendarDocument> {
  const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07", title: "时区测试" });
  for (const [index, text] of parts.entries()) {
    const parsed = await parseSource({ text, fileName: `tz-${index}.ics`, kind: "ics" });
    doc.sources.push(parsed.source);
    doc.groups.push(...parsed.groups);
  }
  return doc;
}

describe("rc.2 timezone safety", () => {
  it("accepts equivalent VTIMEZONE definitions regardless of property order", async () => {
    const doc = await makeDoc([calendar([EVENT], { top: [timezone("+0800")] }), calendar([OTHER_EVENT], { top: [timezone("+0800", "shuffled")] })]);
    expect(analyzeTimezoneConflicts(doc)).toHaveLength(0);
    const exported = serializeDocument(doc, { mode: "all" });
    expect(exported.text.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
  });

  it("blocks ambiguous export by default when VTIMEZONE definitions conflict", async () => {
    const doc = await makeDoc([calendar([EVENT], { top: [timezone("+0800")] }), calendar([OTHER_EVENT], { name: "第二份", top: [timezone("+0900")] })]);
    expect(analyzeTimezoneConflicts(doc)).toHaveLength(1);
    expect(() => serializeDocument(doc, { mode: "all" })).toThrow(TimezoneConflictError);
    try {
      serializeDocument(doc, { mode: "all" });
    } catch (error) {
      const conflict = (error as TimezoneConflictError).conflicts[0]!;
      expect(conflict.tzid).toBe("Custom/Zone");
      expect(conflict.affectedEvents).toBeGreaterThanOrEqual(2);
      expect(conflict.sourceTitles.length).toBe(2);
      expect(conflict.samples.join("")).toContain("自定义时区课程");
    }
  });

  it("exports the first definition only with an explicit policy and keeps the warning", async () => {
    const doc = await makeDoc([calendar([EVENT], { top: [timezone("+0800")] }), calendar([OTHER_EVENT], { name: "第二份", top: [timezone("+0900")] })]);
    const exported = serializeDocument(doc, { mode: "all", timezonePolicy: "first" });
    expect(exported.text.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
    expect(exported.warnings.join("")).toContain("定义不一致");
    expect(exported.warnings.join("")).toContain("Custom/Zone");
  });

  it("does not flag a TZID that has no VTIMEZONE definition in any source", async () => {
    const doc = await makeDoc([calendar([EVENT]), calendar([OTHER_EVENT], { name: "第二份" })]);
    expect(analyzeTimezoneConflicts(doc)).toHaveLength(0);
    const exported = serializeDocument(doc, { mode: "all" });
    expect(exported.text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("does not flag distinct TZIDs with distinct definitions", async () => {
    const other = EVENT.replace(/Custom\/Zone/g, "Other/Zone");
    const doc = await makeDoc([
      calendar([EVENT], { top: [timezone("+0800")] }),
      calendar([other], { name: "第二份", top: [timezone("+0800").replace(/Custom\/Zone/g, "Other/Zone")] }),
    ]);
    expect(analyzeTimezoneConflicts(doc)).toHaveLength(0);
  });
});
