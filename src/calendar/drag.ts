import { daysBetween, timeToMinutes } from "../core/dates";
import { effectivePeriods, planTimeEdit, type TimeEditPlan } from "./time";
import type { CalendarDocument, Occurrence, ProjectionResult } from "./types";

function addMinutes(time: string, minutes: number): string {
  const base = timeToMinutes(time);
  const total = ((base + minutes) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function durationMinutes(occurrence: Occurrence): number | null {
  if (!occurrence.start.time || !occurrence.end?.time) return null;
  const start = timeToMinutes(occurrence.start.time);
  const end = timeToMinutes(occurrence.end.time);
  const dayOffset = occurrence.end.date ? daysBetween(occurrence.start.date, occurrence.end.date) : 0;
  const duration = end - start + dayOffset * 1440;
  return duration > 0 ? duration : null;
}

export function planOccurrenceDrop(
  doc: CalendarDocument,
  projection: ProjectionResult,
  occurrenceKey: string,
  date: string,
  periodIndex: number,
  scope: "instances" | "series" = "instances",
): TimeEditPlan {
  const occurrence = projection.occurrences.find((item) => item.key === occurrenceKey);
  if (!occurrence) throw new Error("要移动的课程已不存在");
  if (occurrence.kind === "cancelled") throw new Error("已取消的课程不能拖动");
  if (occurrence.allDay || !occurrence.start.time) throw new Error("全天课程请使用“调整时间”修改");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("放置日期无效");
  const period = effectivePeriods(doc.settings).find((item) => item.index === periodIndex);
  if (!period) throw new Error("目标节次不在当前作息制度中");
  if (date === occurrence.start.date && period.start === occurrence.start.time) {
    throw new Error("目标位置与当前时间相同，未做修改");
  }
  const duration = durationMinutes(occurrence);
  if (duration === null) throw new Error("课程缺少有效结束时间，请使用“调整时间”修改");
  if (duration >= 1440) throw new Error("跨多天课程请使用“调整时间”修改");
  const endTime = addMinutes(period.start, duration);
  const shiftDays = daysBetween(occurrence.start.date, date);
  return planTimeEdit(doc, projection, [occurrenceKey], {
    date,
    shiftDays,
    startTime: period.start,
    endTime,
    scope: occurrence.recurring ? scope : "instances",
  });
}
