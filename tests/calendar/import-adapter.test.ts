import { describe, expect, it } from "vitest";
import { importTimetableV2 } from "../../src/calendar/import";
import { createEmptyDocument, defaultSettings } from "../../src/calendar/document";
import { projectDocument } from "../../src/calendar/project";
import { makeCourseId, makeMeetingId } from "../../src/v2/ids";
import type { NormalizedTimetableV2 } from "../../src/v2/types";

async function adapterTimetable(): Promise<NormalizedTimetableV2> {
  const courseId = await makeCourseId({ adapterId: "whut-test", sourceCourseId: "MA101", fallbackOrdinal: 1 });
  const meetingId = await makeMeetingId({
    courseId,
    sourceMeetingId: "MA101-01",
    weekday: 1,
    startPeriod: 1,
    endPeriod: 2,
    weeks: [1, 2, 3],
  });
  return {
    schemaVersion: "2.0",
    source: {
      kind: "extension",
      adapterId: "whut-test",
      adapterVersion: "1.0",
      schoolId: "whut",
      schoolName: "测试大学",
      platform: "test",
      extractedAt: "2026-08-01T00:00:00.000Z",
    },
    term: {
      termId: "2026-2027-1",
      academicYear: "2026-2027",
      termCode: "1",
      termName: "适配器学期",
      semesterStart: "2026-08-24",
      teachingWeeks: 3,
      timezone: "Asia/Shanghai",
      periodSchedules: [
        {
          id: "adapter-schedule",
          label: "校本作息",
          effectiveFrom: "2026-08-24",
          periods: [
            { index: 1, start: "08:10", end: "08:55" },
            { index: 2, start: "09:05", end: "09:50" },
          ],
        },
      ],
    },
    overrides: [],
    metadata: {
      extractedAt: "2026-08-01T00:00:00.000Z",
      sourceKind: "extension",
      method: "api",
      rawCount: 1,
      parsedCount: 1,
      skippedCount: 0,
      adapterId: "whut-test",
      adapterVersion: "1.0",
    },
    validation: {
      status: "partial",
      checks: [],
      completeness: {
        courseCount: 1,
        meetingCount: 1,
        missingTeacher: 0,
        missingRoom: 0,
        missingPeriods: 0,
        unknownWeekRules: 0,
        adjustmentDataAvailable: true,
      },
    },
    courses: [
      {
        id: courseId,
        name: "线性代数",
        teachingClass: "01班",
        meetings: [
          {
            id: meetingId,
            teacher: "李老师",
            room: "B202",
            weekday: 1,
            startPeriod: 1,
            endPeriod: 2,
            weeks: [1, 2, 3],
            weekRule: "1-3",
            source: { sourceCourseId: "MA101", sourceRef: "row:1" },
          },
        ],
      },
    ],
  };
}

describe("adapter period and semester preservation", () => {
  it("keeps adapter clock times, semester start and course groups in the calendar document", async () => {
    const outcome = await importTimetableV2(await adapterTimetable());
    expect(outcome.semesterStart).toBe("2026-08-24");
    expect(outcome.groups.map((group) => group.title)).toEqual(["线性代数"]);

    const doc = createEmptyDocument({
      ...defaultSettings(),
      semesterStart: outcome.semesterStart!,
      teachingWeeks: 3,
      timezone: "Asia/Shanghai",
    });
    doc.sources.push(outcome.source);
    doc.groups.push(...outcome.groups);

    const projection = projectDocument(doc);
    const first = projection.occurrences.find((occurrence) => occurrence.start.date === "2026-08-24");
    expect(first).toBeDefined();
    expect(first!.start.time).toBe("08:10");
    expect(first!.end?.time).toBe("09:50");
    expect(first!.week).toBe(1);
    expect(first!.summary).toBe("线性代数");
    expect(projection.occurrences.filter((occurrence) => occurrence.week && occurrence.week <= 3)).toHaveLength(3);
  });
});
