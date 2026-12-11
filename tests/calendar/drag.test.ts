import { describe, expect, it } from "vitest";
import { planOccurrenceDrop } from "../../src/calendar/drag";
import { createEmptyDocument, defaultSettings, parseSource } from "../../src/calendar/document";
import { projectDocument } from "../../src/calendar/project";
import type { CalendarDocument } from "../../src/calendar/types";

function makeIcs(events: string[]): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//terics-drag-tests//EN", ...events, "END:VCALENDAR"].join("\r\n");
}

function event(lines: string[]): string {
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
}

async function documentFor(events: string[]): Promise<CalendarDocument> {
  const parsed = await parseSource({ text: makeIcs(events), fileName: "drag.ics", kind: "ics" });
  const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07", teachingWeeks: 18, title: "拖动测试" });
  doc.sources.push(parsed.source);
  doc.groups.push(...parsed.groups);
  doc.revision += 1;
  return doc;
}

const SINGLE = event([
  "UID:single@terics.test",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "SUMMARY:高等数学",
]);

const SERIES = event([
  "UID:series@terics.test",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "RRULE:FREQ=WEEKLY;COUNT=4",
  "SUMMARY:数据结构",
]);

describe("course block drag planning", () => {
  it("moves a standalone event to another day while preserving duration and identity", async () => {
    const doc = await documentFor([SINGLE]);
    const projection = projectDocument(doc);
    const key = projection.occurrences[0]!.key;
    const plan = planOccurrenceDrop(doc, projection, key, "2026-09-09", 3);
    expect(plan.blocked).toEqual([]);
    expect(plan.entries).toHaveLength(1);
    const entry = plan.entries[0]!;
    expect(entry.mode).toBe("standalone");
    if (entry.mode !== "standalone") throw new Error("unexpected mode");
    expect(entry.uid).toBe("single@terics.test");
    expect(entry.startDate).toBe("2026-09-09");
    expect(entry.startTime).toBe("10:00");
    expect(entry.endTime).toBe("11:40");
    expect(entry.kind).toBe("rescheduled");
  });

  it("creates a single-instance exception for a recurring series without flattening the rule", async () => {
    const doc = await documentFor([SERIES]);
    const projection = projectDocument(doc);
    const key = projection.occurrences[0]!.key;
    const plan = planOccurrenceDrop(doc, projection, key, "2026-09-09", 3, "instances");
    expect(plan.scope).toBe("instances");
    const entry = plan.entries[0]!;
    expect(entry.mode).toBe("instance");
    if (entry.mode !== "instance") throw new Error("unexpected mode");
    expect(entry.uid).toBe("series@terics.test");
    expect(entry.instanceDate).toBe("2026-09-07");
    expect(entry.startDate).toBe("2026-09-09");
    expect(entry.startTime).toBe("10:00");
  });

  it("shifts an entire series with weekday offset and explicit times", async () => {
    const doc = await documentFor([SERIES]);
    const projection = projectDocument(doc);
    const key = projection.occurrences[0]!.key;
    const plan = planOccurrenceDrop(doc, projection, key, "2026-09-09", 3, "series");
    expect(plan.scope).toBe("series");
    const entry = plan.entries[0]!;
    expect(entry.mode).toBe("series");
    if (entry.mode !== "series") throw new Error("unexpected mode");
    expect(entry.uid).toBe("series@terics.test");
    expect(entry.shiftDays).toBe(2);
    expect(entry.startTime).toBe("10:00");
    expect(entry.endTime).toBe("11:40");
  });

  it("rejects a drop onto the current position and all-day events", async () => {
    const doc = await documentFor([SINGLE]);
    const projection = projectDocument(doc);
    const key = projection.occurrences[0]!.key;
    expect(() => planOccurrenceDrop(doc, projection, key, "2026-09-07", 1)).toThrow(/未做修改/);

    const allDayDoc = await documentFor([
      event(["UID:allday@terics.test", "DTSTART;VALUE=DATE:20260907", "SUMMARY:全天安排"]),
    ]);
    const allDayProjection = projectDocument(allDayDoc);
    expect(() =>
      planOccurrenceDrop(allDayDoc, allDayProjection, allDayProjection.occurrences[0]!.key, "2026-09-09", 1),
    ).toThrow(/全天课程/);
  });
});
