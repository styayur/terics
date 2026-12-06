import { describe, expect, it } from "vitest";
import { createEmptyDocument, defaultSettings, parseSource } from "../../src/calendar/document";
import { applyMerge, planMerge, type IncomingBundle } from "../../src/calendar/merge";
import { serializeDocument } from "../../src/calendar/serialize";
import type { CalendarDocument } from "../../src/calendar/types";

function makeIcs(events: string[], name = "测试日历"): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//terics-tests//EN", `X-WR-CALNAME:${name}`, ...events, "END:VCALENDAR"].join("\r\n");
}

function event(lines: string[]): string {
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
}

const DESCRIPTION = "DESCRIPTION:教师：张三\\n地点：A101\\n课程 ID：c1\\n上课实例 ID：m1\\n备注：带计算器";

function baseEvent(extra: string[] = []): string {
  return event([
    "UID:course@terics.test",
    "DTSTAMP:20260901T000000Z",
    "DTSTART;TZID=Asia/Shanghai:20260907T080000",
    "DTEND;TZID=Asia/Shanghai:20260907T094000",
    "SUMMARY:高等数学",
    "LOCATION:A101",
    DESCRIPTION,
    "SEQUENCE:0",
    ...extra,
  ]);
}

async function load(text: string, fileName = "base.ics"): Promise<{ doc: CalendarDocument; bundle: IncomingBundle }> {
  const parsed = await parseSource({ text, fileName, kind: "ics" });
  const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07", teachingWeeks: 18, title: "测试学期" });
  doc.sources.push(parsed.source);
  doc.groups.push(...parsed.groups);
  doc.revision += 1;
  return { doc, bundle: { source: parsed.source, groups: parsed.groups } };
}

async function incoming(text: string, fileName = "next.ics"): Promise<IncomingBundle> {
  const parsed = await parseSource({ text, fileName, kind: "ics" });
  return { source: parsed.source, groups: parsed.groups };
}

describe("rc.2 semantic merge classification", () => {
  it("treats a metadata-only difference (SEQUENCE/DTSTAMP/property order) as a duplicate, not a new event", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const reordered = event([
      "SEQUENCE:3",
      "DTSTAMP:20260905T101010Z",
      "SUMMARY:高等数学",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      DESCRIPTION,
      "LOCATION:A101",
      "UID:course@terics.test",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
    ]);
    const plan = planMerge(doc, [await incoming(makeIcs([reordered]))]);
    expect(plan.duplicates).toHaveLength(1);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.newEventCount).toBe(0);
  });

  it("does not silently drop same-UID same-start events whose location changed", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const moved = baseEvent().replace("LOCATION:A101", "LOCATION:B203");
    const plan = planMerge(doc, [await incoming(makeIcs([moved]))]);
    expect(plan.duplicates).toHaveLength(0);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0]!.reason).toBe("content");
  });

  it("treats a changed structured description as a content conflict", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const changed = baseEvent().replace("备注：带计算器", "备注：闭卷考试");
    const plan = planMerge(doc, [await incoming(makeIcs([changed]))]);
    expect(plan.duplicates).toHaveLength(0);
    expect(plan.conflicts).toHaveLength(1);
  });

  it("treats an added alarm as a content conflict", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const withAlarm = event([
      "UID:course@terics.test",
      "DTSTAMP:20260901T000000Z",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "SUMMARY:高等数学",
      "LOCATION:A101",
      DESCRIPTION,
      "SEQUENCE:0",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:-PT15M",
      "DESCRIPTION:提醒",
      "END:VALARM",
    ]);
    const plan = planMerge(doc, [await incoming(makeIcs([withAlarm]))]);
    expect(plan.duplicates).toHaveLength(0);
    expect(plan.conflicts).toHaveLength(1);
  });

  it("detects same-UID content conflicts inside one batch instead of calling them duplicates", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const batchA = await incoming(
      makeIcs([baseEvent().replace("SUMMARY:高等数学", "SUMMARY:高等数学（甲班）").replace("UID:course@terics.test", "UID:batch@terics.test")]),
      "a.ics",
    );
    const batchB = await incoming(
      makeIcs([baseEvent().replace("SUMMARY:高等数学", "SUMMARY:高等数学（乙班）").replace("UID:course@terics.test", "UID:batch@terics.test")]),
      "b.ics",
    );
    const plan = planMerge(doc, [batchA, batchB]);
    expect(plan.newEventCount).toBe(1);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.duplicates).toHaveLength(0);
  });

  it("skips a byte-identical file inside one batch once, without duplicate events", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const text = makeIcs([baseEvent().replace("UID:course@terics.test", "UID:copy@terics.test")]);
    const first = await incoming(text, "copy.ics");
    const second = await incoming(text, "copy-again.ics");
    const plan = planMerge(doc, [first, second]);
    expect(plan.newEventCount).toBe(1);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.duplicates).toHaveLength(1);
    const result = applyMerge(doc, plan, [first, second], "skip");
    expect(result.addedSources).toBe(1);
  });

  it("classifies an identical recurring series with identical exceptions as a duplicate", async () => {
    const master = event([
      "UID:series@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "SUMMARY:线性代数",
      "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=4",
    ]);
    const exception = event([
      "UID:series@terics.test",
      "RECURRENCE-ID;TZID=Asia/Shanghai:20260914T080000",
      "DTSTART;TZID=Asia/Shanghai:20260915T100000",
      "DTEND;TZID=Asia/Shanghai:20260915T114000",
      "SUMMARY:线性代数（调课）",
    ]);
    const { doc } = await load(makeIcs([master, exception]));
    const plan = planMerge(doc, [await incoming(makeIcs([master, exception], "副本日历"))]);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.duplicates).toHaveLength(1);
  });

  it("surfaces a series conflict when the incoming series adds a new exception", async () => {
    const master = event([
      "UID:series@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "SUMMARY:线性代数",
      "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=4",
    ]);
    const newException = event([
      "UID:series@terics.test",
      "RECURRENCE-ID;TZID=Asia/Shanghai:20260921T080000",
      "DTSTART;TZID=Asia/Shanghai:20260922T100000",
      "DTEND;TZID=Asia/Shanghai:20260922T114000",
      "SUMMARY:线性代数（补课）",
    ]);
    const { doc } = await load(makeIcs([master]));
    const plan = planMerge(doc, [await incoming(makeIcs([master, newException]))]);
    expect(plan.duplicates).toHaveLength(0);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0]!.reason).toBe("exception");
  });

  it("renames a whole series with its exceptions and keeps their UID mapping", async () => {
    const master = event([
      "UID:series@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "SUMMARY:线性代数",
      "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3",
    ]);
    const exception = event([
      "UID:series@terics.test",
      "RECURRENCE-ID;TZID=Asia/Shanghai:20260914T080000",
      "DTSTART;TZID=Asia/Shanghai:20260915T100000",
      "DTEND;TZID=Asia/Shanghai:20260915T114000",
      "SUMMARY:线性代数（调课）",
    ]);
    const { doc } = await load(makeIcs([master]));
    const bundle = await incoming(makeIcs([master, exception]));
    const plan = planMerge(doc, [bundle]);
    expect(plan.conflicts).toHaveLength(1);
    applyMerge(doc, plan, [bundle], "rename");
    const exported = serializeDocument(doc, { mode: "all", now: new Date("2026-09-01T00:00:00Z") });
    const uids = [...exported.text.matchAll(/^UID:(.+)$/gm)].map((match) => match[1]!.trim());
    const distinct = new Set(uids);
    expect(distinct.size).toBe(2);
    const renamed = [...distinct].find((uid) => uid !== "series@terics.test");
    expect(renamed).toBeDefined();
    const renamedCount = uids.filter((uid) => uid === renamed).length;
    expect(renamedCount).toBe(2);
  });

  it("replaces a conflicting series including its exceptions", async () => {
    const master = event([
      "UID:series@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "SUMMARY:线性代数",
      "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3",
    ]);
    const exception = event([
      "UID:series@terics.test",
      "RECURRENCE-ID;TZID=Asia/Shanghai:20260914T080000",
      "DTSTART;TZID=Asia/Shanghai:20260915T100000",
      "DTEND;TZID=Asia/Shanghai:20260915T114000",
      "SUMMARY:线性代数（调课）",
    ]);
    const newMaster = event([
      "UID:series@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "SUMMARY:线性代数 A",
      "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3",
    ]);
    const { doc } = await load(makeIcs([master, exception]));
    const bundle = await incoming(makeIcs([newMaster]));
    const plan = planMerge(doc, [bundle]);
    expect(plan.conflicts).toHaveLength(1);
    applyMerge(doc, plan, [bundle], "replace");
    const exported = serializeDocument(doc, { mode: "all", now: new Date("2026-09-01T00:00:00Z") });
    expect(exported.text).not.toContain("线性代数（调课）");
    expect(exported.text).toContain("SUMMARY:线性代数 A");
    expect(exported.text.match(/^UID:series@terics\.test$/gm)).toHaveLength(1);
  });

  it("still treats same-name events with different UIDs as new events", async () => {
    const { doc } = await load(makeIcs([baseEvent()]));
    const other = baseEvent().replace("UID:course@terics.test", "UID:other@terics.test");
    const plan = planMerge(doc, [await incoming(makeIcs([other]))]);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.duplicates).toHaveLength(0);
    expect(plan.newEventCount).toBe(1);
  });
});
