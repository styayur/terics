import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEmptyDocument, defaultSettings, parseSource } from "../../src/calendar/document";
import { applyEdit, applyDeletion, planDeletion, planEdit } from "../../src/calendar/edit";
import { createGroup, assignOccurrencesToGroup, deleteGroup, renameGroup } from "../../src/calendar/groups";
import { importTimetableFile } from "../../src/calendar/import";
import { applyMerge, planMerge, type IncomingBundle } from "../../src/calendar/merge";
import { projectDocument } from "../../src/calendar/project";
import { serializeDocument } from "../../src/calendar/serialize";
import {
  applyCancel,
  applyMakeup,
  applySemesterMigration,
  applyTimeEdit,
  effectivePeriods,
  planCancel,
  planMakeup,
  planSemesterMigration,
  planTimeEdit,
  restoreSourceOriginal,
  shiftRrule,
} from "../../src/calendar/time";
import { CalendarWorkspace } from "../../src/calendar/workspace";
import type { CalendarDocument } from "../../src/calendar/types";

function makeIcs(events: string[], options: { name?: string; extraTop?: string[] } = {}): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//terics-tests//EN",
    `X-WR-CALNAME:${options.name ?? "测试日历"}`,
    ...(options.extraTop ?? []),
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}

function event(lines: string[]): string {
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
}

const STRUCTURED_DESCRIPTION =
  "DESCRIPTION:教师：张三\\n地点：A101\\n节次：第 1-2 节\\n周次：1-16\\n日期：2026-09-07（周一）\\n课程 ID：c1\\n上课实例 ID：m1\\n备注：带计算器";

const BASIC_EVENT = event([
  "UID:basic@terics.test",
  "DTSTAMP:20260901T000000Z",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "SUMMARY:高等数学",
  "LOCATION:A101",
  STRUCTURED_DESCRIPTION,
  "STATUS:CONFIRMED",
  "SEQUENCE:0",
  "X-CUSTOM;X-FOO=bar:keep,me",
]);

const SERIES_EVENT = event([
  "UID:cadence@terics.test",
  "DTSTAMP:20260901T000000Z",
  "DTSTART;TZID=Asia/Shanghai:20260907T080000",
  "DTEND;TZID=Asia/Shanghai:20260907T094000",
  "RRULE:FREQ=WEEKLY;COUNT=4",
  "SUMMARY:数据结构",
  "STATUS:CONFIRMED",
  "SEQUENCE:0",
]);

async function importText(text: string, fileName = "test.ics"): Promise<{ doc: CalendarDocument; bundle: IncomingBundle }> {
  const parsed = await parseSource({ text, fileName, kind: "ics" });
  const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07", teachingWeeks: 18, title: "测试学期" });
  doc.sources.push(parsed.source);
  doc.groups.push(...parsed.groups);
  doc.revision += 1;
  return { doc, bundle: { source: parsed.source, groups: parsed.groups } };
}

describe("calendar document engine", () => {
  it("parses, projects and serializes structured terics events without losing unknown properties", async () => {
    const { doc } = await importText(makeIcs([BASIC_EVENT]));
    const projection = projectDocument(doc);
    expect(projection.occurrences).toHaveLength(1);
    const occurrence = projection.occurrences[0]!;
    expect(occurrence.summary).toBe("高等数学");
    expect(occurrence.teacher).toBe("张三");
    expect(occurrence.note).toBe("带计算器");
    expect(occurrence.structured).toBe(true);
    expect(occurrence.week).toBe(1);
    expect(occurrence.weekday).toBe(1);
    expect(occurrence.start.time).toBe("08:00");
    expect(occurrence.end?.time).toBe("09:40");
    const exported = serializeDocument(doc, { mode: "all", now: new Date("2026-09-01T00:00:00Z") });
    expect(exported.text).toContain("X-CUSTOM;X-FOO=bar:keep,me");
    expect(exported.text).toContain("SUMMARY:高等数学");
    expect(exported.text).toContain("BEGIN:VEVENT");
    expect(exported.eventCount).toBe(1);
  });

  it("expands weekly recurrence with BYDAY, EXDATE and RDATE", async () => {
    const text = makeIcs([
      event([
        "UID:weekly@terics.test",
        "DTSTART;TZID=Asia/Shanghai:20260907T080000",
        "DTEND;TZID=Asia/Shanghai:20260907T094000",
        "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4",
        "EXDATE;TZID=Asia/Shanghai:20260909T080000",
        "RDATE;TZID=Asia/Shanghai:20260910T080000",
        "SUMMARY:线性代数",
      ]),
    ]);
    const { doc } = await importText(text);
    const dates = projectDocument(doc).occurrences.map((occurrence) => occurrence.start.date);
    expect(dates).toEqual(["2026-09-07", "2026-09-10", "2026-09-14", "2026-09-16"]);
  });

  it("supports monthly ordinal BYDAY rules", async () => {
    const text = makeIcs([
      event([
        "UID:monthly@terics.test",
        "DTSTART;TZID=Asia/Shanghai:20260908T100000",
        "DTEND;TZID=Asia/Shanghai:20260908T110000",
        "RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3",
        "SUMMARY:研讨课",
      ]),
    ]);
    const { doc } = await importText(text);
    const dates = projectDocument(doc).occurrences.map((occurrence) => occurrence.start.date);
    expect(dates).toEqual(["2026-09-08", "2026-10-13", "2026-11-10"]);
  });

  it("overlays exceptions, keeps rescheduled instances and reports cancelled ones", async () => {
    const master = event([
      "UID:series@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "RRULE:FREQ=WEEKLY;COUNT=3",
      "SUMMARY:大学物理",
    ]);
    const rescheduled = event([
      "UID:series@terics.test",
      "RECURRENCE-ID;TZID=Asia/Shanghai:20260914T080000",
      "DTSTART;TZID=Asia/Shanghai:20260915T100000",
      "DTEND;TZID=Asia/Shanghai:20260915T114000",
      "SUMMARY:大学物理（调课）",
    ]);
    const cancelled = event([
      "UID:series@terics.test",
      "RECURRENCE-ID;TZID=Asia/Shanghai:20260921T080000",
      "DTSTART;TZID=Asia/Shanghai:20260921T080000",
      "DTEND;TZID=Asia/Shanghai:20260921T094000",
      "SUMMARY:大学物理",
      "STATUS:CANCELLED",
    ]);
    const { doc } = await importText(makeIcs([master, rescheduled, cancelled]));
    const occurrences = projectDocument(doc).occurrences;
    const dates = occurrences.map((occurrence) => occurrence.start.date);
    expect(dates).toEqual(["2026-09-07", "2026-09-15", "2026-09-21"]);
    expect(occurrences[1]!.exception).toBe(true);
    expect(occurrences[1]!.kind).toBe("rescheduled");
    expect(occurrences[2]!.kind).toBe("cancelled");
  });

  it("tracks all-day events and detects overlapping conflicts", async () => {
    const text = makeIcs([
      event([
        "UID:allday@terics.test",
        "DTSTART;VALUE=DATE:20261001",
        "SUMMARY:国庆",
      ]),
      event([
        "UID:one@terics.test",
        "DTSTART;TZID=Asia/Shanghai:20260907T080000",
        "DTEND;TZID=Asia/Shanghai:20260907T094000",
        "SUMMARY:课程 A",
      ]),
      event([
        "UID:two@terics.test",
        "DTSTART;TZID=Asia/Shanghai:20260907T090000",
        "DTEND;TZID=Asia/Shanghai:20260907T100000",
        "SUMMARY:课程 B",
      ]),
    ]);
    const { doc } = await importText(text);
    const projection = projectDocument(doc);
    const allDay = projection.occurrences.find((occurrence) => occurrence.uid === "allday@terics.test")!;
    expect(allDay.allDay).toBe(true);
    expect(projection.conflicts).toHaveLength(1);
    expect(projection.conflicts[0]!.labels).toEqual(["课程 A", "课程 B"]);
  });

  it("generates stable UIDs for events that lack them", async () => {
    const text = makeIcs([
      event(["DTSTART;TZID=Asia/Shanghai:20260907T080000", "SUMMARY:无 UID 课程"]),
    ]);
    const { doc } = await importText(text);
    const uid = doc.sources[0]!.calendar.components.find((component) => component.name === "VEVENT")!.properties.find(
      (property) => property.name === "UID",
    )?.value;
    expect(uid).toMatch(/@terics\.local$/);
    expect(doc.sources[0]!.warnings.join("")).toContain("缺少 UID");
  });

  it("plans and applies structured edits while refusing to overwrite non-terics descriptions", async () => {
    const external = event([
      "UID:external@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260908T080000",
      "SUMMARY:外部事件",
      "DESCRIPTION:手写备注，不属于 terics 结构",
    ]);
    const { doc } = await importText(makeIcs([BASIC_EVENT, external]));
    const projection = projectDocument(doc);
    const structured = projection.occurrences.find((occurrence) => occurrence.uid === "basic@terics.test")!;
    const plain = projection.occurrences.find((occurrence) => occurrence.uid === "external@terics.test")!;

    const blocked = planEdit(doc, projection, [plain.key], { teacher: "李四" });
    expect(blocked.blocked).toHaveLength(1);
    expect(() => applyEdit(doc, blocked, { teacher: "李四" })).toThrow(/结构化/);

    const plan = planEdit(doc, projection, [structured.key], { summary: "高等数学 A", teacher: "李四", note: "带计算器" });
    expect(plan.blocked).toHaveLength(0);
    expect(applyEdit(doc, plan, { summary: "高等数学 A", teacher: "李四", note: "带计算器" })).toBe(1);
    const updated = projectDocument(doc).occurrences.find((occurrence) => occurrence.uid === "basic@terics.test")!;
    expect(updated.summary).toBe("高等数学 A");
    expect(updated.teacher).toBe("李四");
    const component = doc.sources[0]!.calendar.components.find(
      (candidate) => candidate.properties.find((property) => property.name === "UID")?.value === "basic@terics.test",
    )!;
    const sequence = component.properties.find((property) => property.name === "SEQUENCE")?.value;
    expect(sequence).toBe("1");
    expect(projection.occurrences.find((occurrence) => occurrence.uid === "external@terics.test")!.description).toBe(
      "手写备注，不属于 terics 结构",
    );
  });

  it("deletes only planned targets and keeps the rest", async () => {
    const extra = event([
      "UID:extra@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260909T080000",
      "SUMMARY:待删除课程",
    ]);
    const { doc } = await importText(makeIcs([BASIC_EVENT, extra]));
    const projection = projectDocument(doc);
    const target = projection.occurrences.find((occurrence) => occurrence.uid === "extra@terics.test")!;
    const plan = planDeletion(doc, projection, [target.key]);
    expect(plan.eventCount).toBe(1);
    expect(applyDeletion(doc, plan)).toBe(1);
    const remaining = projectDocument(doc).occurrences;
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.uid).toBe("basic@terics.test");
  });

  it("creates, renames and removes course groups with persisted membership", async () => {
    const { doc } = await importText(makeIcs([BASIC_EVENT]));
    const projection = projectDocument(doc);
    const group = createGroup(doc, "数学类");
    const assigned = assignOccurrencesToGroup(doc, projection, [projection.occurrences[0]!.key], group.id);
    expect(assigned.updated).toBe(1);
    const exported = serializeDocument(doc, { mode: "all" });
    expect(exported.text).toContain(`X-TERICS-GROUP:${group.id}`);
    expect(exported.text).toContain("X-TERICS-GROUP-DEF:");
    renameGroup(doc, group.id, "公共数学");
    expect(doc.groups[0]!.title).toBe("公共数学");
    const reprojected = projectDocument(doc);
    expect(reprojected.occurrences[0]!.groupId).toBe(group.id);
    expect(deleteGroup(doc, group.id)).toBe(1);
    expect(projectDocument(doc).occurrences[0]!.groupId).toBeUndefined();
  });

  it("detects duplicate files and identical events, then merges conflict-free sources", async () => {
    const parsedA = await parseSource({ text: makeIcs([BASIC_EVENT]), fileName: "a.ics", kind: "ics" });
    const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07" });
    doc.sources.push(parsedA.source);
    doc.groups.push(...parsedA.groups);

    const sameFile = await parseSource({ text: makeIcs([BASIC_EVENT]), fileName: "a-copy.ics", kind: "ics" });
    const planDupe = planMerge(doc, [{ source: sameFile.source, groups: sameFile.groups }]);
    expect(planDupe.duplicateFileHashes).toHaveLength(1);

    const secondEvent = makeIcs([
      event([
        "UID:second@terics.test",
        "DTSTART;TZID=Asia/Shanghai:20260910T140000",
        "SUMMARY:英语",
      ]),
    ]);
    const parsedB = await parseSource({ text: secondEvent, fileName: "b.ics", kind: "ics" });
    const plan = planMerge(doc, [{ source: parsedB.source, groups: parsedB.groups }]);
    expect(plan.duplicates).toHaveLength(0);
    expect(plan.newEventCount).toBe(1);
    const result = applyMerge(doc, plan, [{ source: parsedB.source, groups: parsedB.groups }], "skip");
    expect(result.addedSources).toBe(1);
    expect(doc.sources).toHaveLength(2);
    expect(projectDocument(doc).occurrences).toHaveLength(2);
  });

  it("resolves UID conflicts by skip, replace or rename", async () => {
    const base = makeIcs([BASIC_EVENT]);
    const parsedA = await parseSource({ text: base, fileName: "a.ics", kind: "ics" });
    const conflictText = makeIcs([
      event([
        "UID:basic@terics.test",
        "DTSTART;TZID=Asia/Shanghai:20260908T080000",
        "SUMMARY:同名不同时间",
      ]),
    ]);

    for (const resolution of ["skip", "replace", "rename"] as const) {
      const doc = createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07" });
      doc.sources.push(structuredClone(parsedA.source));
      doc.groups.push(...structuredClone(parsedA.groups));
      const parsedB = await parseSource({ text: conflictText, fileName: "b.ics", kind: "ics" });
      const plan = planMerge(doc, [{ source: parsedB.source, groups: parsedB.groups }]);
      expect(plan.conflicts).toHaveLength(1);
      applyMerge(doc, plan, [{ source: parsedB.source, groups: parsedB.groups }], resolution);
      const occurrences = projectDocument(doc).occurrences;
      if (resolution === "skip") {
        expect(occurrences).toHaveLength(1);
        expect(occurrences[0]!.start.date).toBe("2026-09-07");
      } else if (resolution === "replace") {
        expect(occurrences).toHaveLength(1);
        expect(occurrences[0]!.summary).toBe("同名不同时间");
      } else {
        expect(occurrences).toHaveLength(2);
        expect(new Set(occurrences.map((occurrence) => occurrence.uid)).size).toBe(2);
      }
    }
  });

  it("imports legacy CSV into a terics-native source with a timetable attached", async () => {
    const bytes = new Uint8Array(readFileSync(resolve("fixtures/csv/terics_sample.csv")));
    const outcome = await importTimetableFile(bytes, "courses.csv", {
      semesterStart: "2026-09-07",
      teachingWeeks: 18,
      now: new Date("2026-09-01T00:00:00Z"),
    });
    expect(outcome.source.kind).toBe("csv");
    expect(outcome.source.timetable).toBeTruthy();
    expect(outcome.groups.length).toBeGreaterThan(0);
    const occurrence = projectDocument({
      ...createEmptyDocument({ ...defaultSettings(), semesterStart: "2026-09-07" }),
      sources: [outcome.source],
      groups: outcome.groups,
    }).occurrences[0]!;
    expect(occurrence.week).toBe(1);
    expect(occurrence.start.time.length).toBe(5);
    expect(occurrence.structured).toBe(true);
  });

  it("supports workspace undo and redo for batch edits", async () => {
    const { doc } = await importText(makeIcs([BASIC_EVENT]));
    const workspace = new CalendarWorkspace(doc);
    const original = workspace.snapshot.occurrences[0]!;
    const plan = planEdit(workspace.document, workspace.snapshot, [original.key], { summary: "新名称" });
    workspace.edit(plan, { summary: "新名称" });
    expect(workspace.snapshot.occurrences[0]!.summary).toBe("新名称");
    expect(workspace.canUndo).toBe(true);
    expect(workspace.undo()).toBe(true);
    expect(workspace.snapshot.occurrences[0]!.summary).toBe("高等数学");
    expect(workspace.canRedo).toBe(true);
    expect(workspace.redo()).toBe(true);
    expect(workspace.snapshot.occurrences[0]!.summary).toBe("新名称");
  });

  it("keeps the document untouched when an edit action throws", async () => {
    const { doc } = await importText(makeIcs([BASIC_EVENT]));
    const workspace = new CalendarWorkspace(doc);
    const before = workspace.document.revision;
    expect(() =>
      workspace.run("失败操作", (draft) => {
        draft.settings.title = "被修改";
        throw new Error("模拟失败");
      }),
    ).toThrow(/模拟失败/);
    expect(workspace.document.revision).toBe(before);
    expect(workspace.document.settings.title).toBe(doc.settings.title);
  });
});

describe("Cadence time and recovery editing", () => {
  async function series(): Promise<{ doc: CalendarDocument; dates: () => string[] }> {
    const { doc } = await importText(makeIcs([SERIES_EVENT]));
    return { doc, dates: () => projectDocument(doc).occurrences.map((occurrence) => occurrence.start.date) };
  }

  it("materializes a single-instance edit and leaves the rest of the series intact", async () => {
    const { doc } = await series();
    const projection = projectDocument(doc);
    const target = projection.occurrences.find((occurrence) => occurrence.start.date === "2026-09-14")!;
    const plan = planEdit(doc, projection, [target.key], { summary: "数据结构（单次）" }, { scope: "instance" });
    expect(plan.scope).toBe("instance");
    expect(plan.warnings.length).toBeGreaterThan(0);
    expect(applyEdit(doc, plan, { summary: "数据结构（单次）" })).toBe(1);

    const after = projectDocument(doc);
    expect(after.occurrences.map((occurrence) => occurrence.start.date)).toEqual([
      "2026-09-07",
      "2026-09-14",
      "2026-09-21",
      "2026-09-28",
    ]);
    expect(after.occurrences.filter((occurrence) => occurrence.summary === "数据结构（单次）")).toHaveLength(1);
    const components = doc.sources[0]!.calendar.components.filter((component) => component.name === "VEVENT");
    expect(components).toHaveLength(2);
    expect(components[0]!.properties.find((property) => property.name === "SUMMARY")?.value).toBe("数据结构");
    expect(components[1]!.properties.find((property) => property.name === "RECURRENCE-ID")?.raw).toContain("20260914T080000");
  });

  it("updates the master and existing exceptions when editing the whole series", async () => {
    const { doc } = await series();
    const firstProjection = projectDocument(doc);
    const instance = firstProjection.occurrences.find((occurrence) => occurrence.start.date === "2026-09-14")!;
    applyEdit(
      doc,
      planEdit(doc, firstProjection, [instance.key], { summary: "数据结构（单次）" }, { scope: "instance" }),
      { summary: "数据结构（单次）" },
    );

    const projection = projectDocument(doc);
    const exception = projection.occurrences.find((occurrence) => occurrence.summary === "数据结构（单次）")!;
    const plan = planEdit(doc, projection, [exception.key], { summary: "数据结构（全系列）" });
    expect(plan.scope).toBe("series");
    expect(plan.targets).toHaveLength(1);
    expect(plan.seriesCount).toBe(1);
    expect(plan.eventCount).toBe(2);
    expect(applyEdit(doc, plan, { summary: "数据结构（全系列）" })).toBe(2);
    expect(projectDocument(doc).occurrences.every((occurrence) => occurrence.summary === "数据结构（全系列）")).toBe(true);
  });

  it("deletes one generated occurrence with EXDATE and does not resurrect it on export", async () => {
    const { doc } = await series();
    const projection = projectDocument(doc);
    const target = projection.occurrences.find((occurrence) => occurrence.start.date === "2026-09-14")!;
    const plan = planDeletion(doc, projection, [target.key]);
    expect(plan.scope).toBe("instance");
    expect(plan.excludedCount).toBe(1);
    expect(applyDeletion(doc, plan)).toBe(1);
    expect(projectDocument(doc).occurrences.map((occurrence) => occurrence.start.date)).not.toContain("2026-09-14");

    const exported = serializeDocument(doc, { mode: "all", now: new Date("2026-09-01T00:00:00Z") }).text;
    expect(exported).toContain("EXDATE");
    const reparsed = await importText(exported, "roundtrip.ics");
    expect(projectDocument(reparsed.doc).occurrences.map((occurrence) => occurrence.start.date)).not.toContain("2026-09-14");
  });

  it("removes a whole series only when the series scope is explicit", async () => {
    const { doc, dates } = await series();
    const projection = projectDocument(doc);
    const target = projection.occurrences[0]!;
    const plan = planDeletion(doc, projection, [target.key], { scope: "series" });
    expect(plan.scope).toBe("series");
    expect(applyDeletion(doc, plan)).toBe(1);
    expect(dates()).toEqual([]);
    expect(doc.sources[0]!.calendar.components.filter((component) => component.name === "VEVENT")).toHaveLength(0);
  });

  it("cancels a single occurrence without deleting the series", async () => {
    const { doc } = await series();
    const projection = projectDocument(doc);
    const target = projection.occurrences.find((occurrence) => occurrence.start.date === "2026-09-21")!;
    const plan = planCancel(doc, projection, [target.key]);
    expect(plan.entries).toHaveLength(1);
    expect(applyCancel(doc, plan)).toBe(1);
    const after = projectDocument(doc);
    expect(after.occurrences).toHaveLength(4);
    const cancelled = after.occurrences.find((occurrence) => occurrence.start.date === "2026-09-21")!;
    expect(cancelled.kind).toBe("cancelled");
    expect(cancelled.summary).toBe("数据结构");
  });

  it("creates a makeup event with a fresh UID and a makeup marker", async () => {
    const { doc } = await series();
    const projection = projectDocument(doc);
    const target = projection.occurrences.find((occurrence) => occurrence.start.date === "2026-09-14")!;
    const plan = planMakeup(projection, target.key, { date: "2026-09-20", startTime: "10:00", endTime: "11:40" });
    expect(plan.blocked).toEqual([]);
    const uid = applyMakeup(doc, plan);
    expect(uid).toMatch(/^terics-makeup-.+@terics\.local$/);
    const makeup = projectDocument(doc).occurrences.find((occurrence) => occurrence.uid === uid)!;
    expect(makeup.start.date).toBe("2026-09-20");
    expect(makeup.start.time).toBe("10:00");
    expect(makeup.kind).toBe("makeup");
    expect(makeup.uid).not.toBe(target.uid);
  });

  it("shifts a single occurrence and a whole weekly series safely", async () => {
    const instance = await series();
    const projection = projectDocument(instance.doc);
    const target = projection.occurrences.find((occurrence) => occurrence.start.date === "2026-09-14")!;
    const single = planTimeEdit(instance.doc, projection, [target.key], { shiftDays: 1, startTime: "09:00", endTime: "10:40" });
    expect(applyTimeEdit(instance.doc, single)).toBe(1);
    const moved = projectDocument(instance.doc).occurrences.find((occurrence) => occurrence.uid === target.uid && occurrence.start.date === "2026-09-15")!;
    expect(moved.start.time).toBe("09:00");
    expect(moved.end?.time).toBe("10:40");
    expect(moved.kind).toBe("rescheduled");

    const whole = await series();
    const wholeProjection = projectDocument(whole.doc);
    const anchor = wholeProjection.occurrences[0]!;
    const seriesPlan = planTimeEdit(whole.doc, wholeProjection, [anchor.key], { shiftDays: 7, scope: "series" });
    expect(seriesPlan.blocked).toEqual([]);
    expect(applyTimeEdit(whole.doc, seriesPlan)).toBe(1);
    expect(whole.dates()).toEqual(["2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05"]);

    const timeProjection = projectDocument(whole.doc);
    const timePlan = planTimeEdit(whole.doc, timeProjection, [timeProjection.occurrences[0]!.key], {
      startTime: "09:00",
      scope: "series",
    });
    expect(applyTimeEdit(whole.doc, timePlan)).toBe(1);
    for (const occurrence of projectDocument(whole.doc).occurrences) {
      expect(occurrence.start.time).toBe("09:00");
      expect(occurrence.end?.time).toBe("10:40");
    }
  });

  it("refuses to shift recurrence rules whose filters cannot move with the dates", () => {
    expect(shiftRrule("FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4", 7)).toEqual({ value: "FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4", unsafe: [] });
    expect(shiftRrule("FREQ=DAILY;BYDAY=MO;COUNT=4", 1).value).toContain("BYDAY=TU");
    expect(shiftRrule("FREQ=MONTHLY;BYMONTHDAY=7;COUNT=4", 7).unsafe).toContain("BYMONTHDAY");
    expect(shiftRrule("FREQ=MONTHLY;BYDAY=1MO;COUNT=4", 7).unsafe.join()).toContain("BYDAY");
    expect(shiftRrule("FREQ=YEARLY;BYMONTH=3;COUNT=4", 7).unsafe).toContain("BYMONTH");
  });

  it("blocks semester migration when a recurrence rule cannot be shifted safely", async () => {
    const monthly = event([
      "UID:monthly@terics.test",
      "DTSTAMP:20260901T000000Z",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "DTEND;TZID=Asia/Shanghai:20260907T094000",
      "RRULE:FREQ=MONTHLY;BYMONTHDAY=7;COUNT=3",
      "SUMMARY:月度课程",
    ]);
    const { doc } = await importText(makeIcs([monthly]));
    const plan = planSemesterMigration(doc, "2027-02-15");
    expect(plan.blocked.join()).toContain("BYMONTHDAY");
    expect(() => applySemesterMigration(doc, plan)).toThrow(/BYMONTHDAY/);
    expect(doc.settings.semesterStart).toBe("2026-09-07");
  });

  it("recomputes structured events from the editable period schedule", async () => {
    const { doc } = await importText(makeIcs([BASIC_EVENT]));
    doc.settings.periods = [
      { index: 1, start: "08:30", end: "09:15" },
      { index: 2, start: "09:25", end: "10:10" },
    ];
    expect(effectivePeriods(doc.settings)).toHaveLength(2);
    const projection = projectDocument(doc);
    const target = projection.occurrences[0]!;
    const plan = planTimeEdit(doc, projection, [target.key], { recomputePeriods: true });
    expect(plan.blocked).toEqual([]);
    expect(applyTimeEdit(doc, plan)).toBe(1);
    const updated = projectDocument(doc).occurrences[0]!;
    expect(updated.start.time).toBe("08:30");
    expect(updated.end?.time).toBe("10:10");
  });

  it("migrates every event and exception to a new semester start", async () => {
    const { doc } = await series();
    const projection = projectDocument(doc);
    const target = projection.occurrences[1]!;
    applyCancel(doc, planCancel(doc, projection, [target.key]));
    const plan = planSemesterMigration(doc, "2027-02-15");
    expect(plan.blocked).toEqual([]);
    expect(plan.shiftDays).toBeGreaterThan(0);
    expect(applySemesterMigration(doc, plan)).toBe(2);
    expect(doc.settings.semesterStart).toBe("2027-02-15");
    const after = projectDocument(doc).occurrences.map((occurrence) => occurrence.start.date);
    expect(after[0]).toBe("2027-02-15");
    expect(after).toContain("2027-02-22");
    expect(after.length).toBe(4);
  });

  it("restores a source from its original import text and reports the reset", async () => {
    const { doc } = await importText(makeIcs([BASIC_EVENT]));
    const projection = projectDocument(doc);
    applyEdit(doc, planEdit(doc, projection, [projection.occurrences[0]!.key], { summary: "本地改名" }), { summary: "本地改名" });
    expect(projectDocument(doc).occurrences[0]!.summary).toBe("本地改名");
    expect(restoreSourceOriginal(doc, doc.sources[0]!.id)).toBe(1);
    expect(projectDocument(doc).occurrences[0]!.summary).toBe("高等数学");
    expect(doc.sources[0]!.warnings.join("")).toContain("恢复");
  });
});
