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
