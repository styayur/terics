import { describe, expect, it } from "vitest";
import { createEmptyDocument, defaultSettings, parseSource } from "../../src/calendar/document";
import { assignOccurrencesToGroup, createGroup } from "../../src/calendar/groups";
import { projectDocument } from "../../src/calendar/project";
import { serializeDocument } from "../../src/calendar/serialize";
import { ICS_MAX_BYTES, type CalendarDocument } from "../../src/calendar/types";
import { parseIcsCalendar } from "../../src/calendar/parse";

function calendar(events: string[], options: { name?: string; top?: string[] } = {}): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//terics-tests//EN",
    `X-WR-CALNAME:${options.name ?? "往返测试"}`,
    ...(options.top ?? []),
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}

const ROUNDTRIP_EVENT = [
  "BEGIN:VEVENT",
  "UID:roundtrip@terics.test",
  "DTSTAMP:20260901T000000Z",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "RRULE:FREQ=WEEKLY;COUNT=3",
  "SUMMARY:离散数学",
  "LOCATION:教2-203",
  "DESCRIPTION:教师:王五\\n地点:教2-203\\n节次:第 1-2 节\\n周次:1-3\\n日期:2026-09-07(周一)\\n课程 ID:c9\\n上课实例 ID:m9\\n备注:随堂测验",
  "X-TERICS-COURSE-ID:c9",
  "X-CUSTOM-KEY:保留我",
  "STATUS:CONFIRMED",
  "BEGIN:VALARM",
  "ACTION:DISPLAY",
  "TRIGGER:-PT10M",
  "DESCRIPTION:提醒",
  "END:VALARM",
  "END:VEVENT",
].join("\r\n");

async function makeDoc(text: string): Promise<CalendarDocument> {
  const parsed = await parseSource({ text, fileName: "roundtrip.ics", kind: "ics" });
  const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07", teachingWeeks: 18 });
  doc.sources.push(parsed.source);
  doc.groups.push(...parsed.groups);
  return doc;
}

describe("calendar serialization", () => {
  it("round-trips events, groups, alarms and unknown properties through export and re-import", async () => {
    const doc = await makeDoc(calendar([ROUNDTRIP_EVENT]));
    const projection = projectDocument(doc);
    const group = createGroup(doc, "数学类");
    assignOccurrencesToGroup(doc, projection, [projection.occurrences[0]!.key], group.id);

    const exported = serializeDocument(doc, { mode: "all", now: new Date("2026-09-10T00:00:00Z") });
    expect(exported.text).toContain("X-CUSTOM-KEY:保留我");
    expect(exported.text).toContain("RRULE:FREQ=WEEKLY;COUNT=3");
    expect(exported.text).toContain("BEGIN:VALARM");
    expect(exported.text.match(/BEGIN:VTIMEZONE/g)).toBeNull();

    const reparsed = await parseSource({ text: exported.text, fileName: "again.ics", kind: "ics" });
    const second = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07", teachingWeeks: 18 });
    second.sources.push(reparsed.source);
    second.groups.push(...reparsed.groups);
    const secondProjection = projectDocument(second);
    expect(secondProjection.occurrences).toHaveLength(3);
    const occurrence = secondProjection.occurrences[0]!;
    expect(occurrence.summary).toBe("离散数学");
    expect(occurrence.teacher).toBe("王五");
    expect(occurrence.note).toBe("随堂测验");
    expect(occurrence.groupId).toBeTruthy();
    const restoredGroup = second.groups.find((entry) => entry.title === "数学类");
    expect(restoredGroup).toBeTruthy();
    expect(occurrence.groupId).toBe(restoredGroup!.id);
    expect(occurrence.key).not.toBe(projection.occurrences[0]!.key);
  });

  it("keeps the event's own wall clock for TZID values, converts UTC with the display zone, and never rewrites TZID", async () => {
    const text = calendar([
      [
        "BEGIN:VEVENT",
        "UID:newyork@terics.test",
        "DTSTART;TZID=America/New_York:20260907T090000",
        "DTEND;TZID=America/New_York:20260907T100000",
        "SUMMARY:纽约课程",
        "END:VEVENT",
      ].join("\r\n"),
      [
        "BEGIN:VEVENT",
        "UID:utc@terics.test",
        "DTSTART:20260907T010000Z",
        "DTEND:20260907T020000Z",
        "SUMMARY:UTC 课程",
        "END:VEVENT",
      ].join("\r\n"),
    ]);
    const doc = await makeDoc(text);
    const projection = projectDocument(doc);
    const newYork = projection.occurrences.find((occurrence) => occurrence.uid === "newyork@terics.test")!;
    const utc = projection.occurrences.find((occurrence) => occurrence.uid === "utc@terics.test")!;
    expect(newYork.start.time).toBe("09:00");
    expect(newYork.start.tzid).toBe("America/New_York");
    expect(utc.start.time).toBe("09:00");
    const exported = serializeDocument(doc, { mode: "all" });
    expect(exported.text).toContain("DTSTART;TZID=America/New_York:20260907T090000");
    expect(exported.text).toContain("DTSTART:20260907T010000Z");
  });

  it("preserves non-course components in full export and warns when exporting a selection", async () => {
    const text = calendar([
      ROUNDTRIP_EVENT,
      ["BEGIN:VTODO", "UID:todo@terics.test", "SUMMARY:交作业", "DUE:20260910T120000Z", "END:VTODO"].join("\r\n"),
      ["BEGIN:VJOURNAL", "UID:journal@terics.test", "SUMMARY:日志", "END:VJOURNAL"].join("\r\n"),
    ]);
    const doc = await makeDoc(text);
    const all = serializeDocument(doc, { mode: "all" });
    expect(all.text).toContain("BEGIN:VTODO");
    expect(all.text).toContain("BEGIN:VJOURNAL");
    const source = doc.sources[0]!;
    const selected = serializeDocument(doc, {
      mode: "selected",
      selectedEventKeys: new Set([`${source.id}\u001froundtrip@terics.test\u001f`]),
    });
    expect(selected.text).toContain("SUMMARY:离散数学");
    expect(selected.text).not.toContain("BEGIN:VTODO");
    expect(selected.warnings.join("")).toContain("VTODO");
  });

  it("rejects calendars above the byte quota and preserves conflicting timezone warnings", async () => {
    await expect(parseSource({ text: "X".repeat(ICS_MAX_BYTES + 1), fileName: "big.ics", kind: "ics" })).rejects.toThrow(
      /安全上限/,
    );
    expect(() => parseIcsCalendar("X".repeat(ICS_MAX_BYTES + 1))).toThrow(/安全上限/);

    const timezoneA = [
      "BEGIN:VTIMEZONE",
      "TZID:Custom/Zone",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0800",
      "TZOFFSETTO:+0800",
      "END:STANDARD",
      "END:VTIMEZONE",
    ].join("\r\n");
    const timezoneB = timezoneA.replace("TZOFFSETTO:+0800", "TZOFFSETTO:+0900");
    const first = calendar([ROUNDTRIP_EVENT], { top: [timezoneA] });
    const second = calendar(
      [
        [
          "BEGIN:VEVENT",
          "UID:other@terics.test",
          "DTSTART;TZID=Custom/Zone:20260909T080000",
          "SUMMARY:另一个",
          "END:VEVENT",
        ].join("\r\n"),
      ],
      { name: "第二个", top: [timezoneB] },
    );
    const doc = await makeDoc(first);
    const parsedSecond = await parseSource({ text: second, fileName: "second.ics", kind: "ics" });
    doc.sources.push(parsedSecond.source);
    expect(() => serializeDocument(doc, { mode: "all" })).toThrow(/时区定义冲突/);
    const exported = serializeDocument(doc, { mode: "all", timezonePolicy: "first" });
    expect(exported.text.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
    expect(exported.warnings.join("")).toContain("定义不一致");
  });
});
