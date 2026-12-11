import { describe, expect, it } from "vitest";
import { planOccurrenceDrop } from "../../src/calendar/drag";
import { createEmptyDocument, defaultSettings, parseSource } from "../../src/calendar/document";
import { projectDocument } from "../../src/calendar/project";
import type { CalendarDocument } from "../../src/calendar/types";

function makeIcs(events: string[], prodId = "boundary"): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//terics-${prodId}//EN`, ...events, "END:VCALENDAR"].join("\r\n");
}

function event(lines: string[]): string {
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
}

async function documentFor(events: string[], start = "2026-09-07"): Promise<CalendarDocument> {
  const parsed = await parseSource({ text: makeIcs(events), fileName: "boundary.ics", kind: "ics" });
  const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: start, teachingWeeks: 30, title: "边界测试" });
  doc.sources.push(parsed.source);
  doc.groups.push(...parsed.groups);
  doc.revision += 1;
  return doc;
}

async function appendSource(doc: CalendarDocument, events: string[], prodId: string): Promise<void> {
  const parsed = await parseSource({ text: makeIcs(events, prodId), fileName: `${prodId}.ics`, kind: "ics" });
  doc.sources.push(parsed.source);
  doc.groups.push(...parsed.groups);
  doc.revision += 1;
}

const LATE = event([
  "UID:late@terics.test",
  "DTSTART;TZID=Asia/Shanghai:20261231T230000",
  "DTEND;TZID=Asia/Shanghai:20270101T003000",
  "SUMMARY:跨年课程",
]);

describe("drag boundaries", () => {
  it("moves an event across a year boundary and keeps its 90 minute duration", async () => {
    const doc = await documentFor([LATE]);
    doc.settings.periods = [{ index: 1, start: "23:00", end: "23:45" }];
    const projection = projectDocument(doc);
    const key = projection.occurrences[0]!.key;
    const plan = planOccurrenceDrop(doc, projection, key, "2027-01-01", 1);
    const entry = plan.entries[0]!;
    expect(entry.mode).toBe("standalone");
    if (entry.mode !== "standalone") throw new Error("unexpected mode");
    expect(entry.startDate).toBe("2027-01-01");
    expect(entry.startTime).toBe("23:00");
    expect(entry.endTime).toBe("00:30");
  });

  it("accepts leap day as a drop target", async () => {
    const doc = await documentFor(
      [event(["UID:leap@terics.test", "DTSTART;TZID=Asia/Shanghai:20280228T080000", "DTEND;TZID=Asia/Shanghai:20280228T094000", "SUMMARY:闰日课程"])],
      "2027-09-06",
    );
    const projection = projectDocument(doc);
    const plan = planOccurrenceDrop(doc, projection, projection.occurrences[0]!.key, "2028-02-29", 1);
    const entry = plan.entries[0]!;
    if (entry.mode !== "standalone") throw new Error("unexpected mode");
    expect(entry.startDate).toBe("2028-02-29");
    expect(entry.endTime).toBe("09:40");
  });

  it("keeps duplicate UIDs in different sources separate", async () => {
    const doc = await documentFor([
      event(["UID:shared@terics.test", "DTSTART;TZID=Asia/Shanghai:20260907T080000", "DTEND;TZID=Asia/Shanghai:20260907T094000", "SUMMARY:甲课"]),
    ]);
    await appendSource(
      doc,
      [event(["UID:shared@terics.test", "DTSTART;TZID=Asia/Shanghai:20260907T140000", "DTEND;TZID=Asia/Shanghai:20260907T154000", "SUMMARY:乙课"])],
      "second",
    );
    const projection = projectDocument(doc);
    expect(projection.occurrences).toHaveLength(2);
    const target = projection.occurrences.find((occurrence) => occurrence.summary === "乙课")!;
    const plan = planOccurrenceDrop(doc, projection, target.key, "2026-09-09", 1);
    const entry = plan.entries[0]!;
    if (entry.mode !== "standalone") throw new Error("unexpected mode");
    expect(entry.sourceId).toBe(target.sourceId);
    expect(entry.startDate).toBe("2026-09-09");
  });

  it("rejects invalid dates, periods and out-of-range teaching weeks", async () => {
    const doc = await documentFor([LATE]);
    const projection = projectDocument(doc);
    const key = projection.occurrences[0]!.key;
    expect(() => planOccurrenceDrop(doc, projection, key, "2026-13-01", 1)).toThrow(/无效日期/);
    expect(() => planOccurrenceDrop(doc, projection, key, "2027-01-01", 999)).toThrow(/节次/);
  });
});
