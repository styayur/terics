import { resolveTargetComponent } from "./groups";
import { parseStructuredDescription } from "./project";
import { bumpSequence, propertyOf, setTextProperty, textValue } from "./values";
import type {
  CalendarDocument,
  DeletionPlan,
  EditFieldSet,
  EditPlan,
  EditTarget,
  Occurrence,
  ProjectionResult,
} from "./types";

const FIELD_ORDER: Array<keyof EditFieldSet> = ["summary", "location", "teacher", "note"];

function targetKey(target: EditTarget): string {
  return `${target.sourceId}\u001f${target.uid}\u001f${target.recurrenceId ?? ""}`;
}

function occurrenceTarget(occurrence: Occurrence): EditTarget {
  return {
    sourceId: occurrence.sourceId,
    uid: occurrence.uid,
    recurrenceId: occurrence.exception ? occurrence.recurrenceId : undefined,
  };
}

export function planEdit(
  doc: CalendarDocument,
  projection: ProjectionResult,
  occurrenceKeys: Iterable<string>,
  fields: EditFieldSet,
): EditPlan {
  const keys = [...occurrenceKeys];
  const wanted = new Set(keys);
  const selected = projection.occurrences.filter((occurrence) => wanted.has(occurrence.key));
  const targetMap = new Map<string, EditTarget>();
  for (const occurrence of selected) {
    const target = occurrenceTarget(occurrence);
    targetMap.set(targetKey(target), target);
  }
  const targets = [...targetMap.values()];
  const providedFields = FIELD_ORDER.filter((field) => fields[field] !== undefined);
  if (providedFields.length === 0) throw new Error("没有需要修改的字段");
  const blocked: EditPlan["blocked"] = [];
  const warnings: string[] = [];
  let seriesCount = 0;
  for (const target of targets) {
    const component = resolveTargetComponent(doc, target.sourceId, target.uid, target.recurrenceId);
    if (!component) continue;
    if (propertyOf(component, "RRULE") || propertyOf(component, "RDATE")) seriesCount += 1;
    const structured = parseStructuredDescription(textValue(component, "DESCRIPTION")).structured;
    if (!structured) {
      if (fields.teacher !== undefined && !blocked.some((entry) => entry.field === "teacher")) {
        blocked.push({ field: "teacher", reason: "该事件的 DESCRIPTION 不是 terics 结构化格式，不覆盖教师信息" });
      }
      if (fields.note !== undefined && !blocked.some((entry) => entry.field === "note")) {
        blocked.push({ field: "note", reason: "该事件的 DESCRIPTION 不是 terics 结构化格式，不覆盖备注信息" });
      }
    }
  }
  if (selected.some((occurrence) => occurrence.generated || occurrence.exception)) {
    warnings.push("选择中包含重复系列的发生实例；保存时将修改整个系列（单次实例编辑计划于 v0.8.0）");
  }
  if (fields.summary !== undefined && !fields.summary.trim()) throw new Error("课程名称不能为空");
  return {
    targets,
    occurrenceKeys: keys,
    seriesCount,
    eventCount: targets.length,
    fields: providedFields,
    blocked,
    warnings,
  };
}

function replaceDescriptionField(description: string, field: "teacher" | "note", value: string | undefined): string {
  const label = field === "teacher" ? "教师" : "备注";
  const lines = description.replace(/\r\n/g, "\n").split("\n");
  const index = lines.findIndex((line) => line.startsWith(`${label}:`) || line.startsWith(`${label}：`));
  const filtered = lines.filter((_line, position) => position !== index);
  if (value === undefined || !value.trim()) return filtered.join("\n");
  const next = `${label}:${value.trim()}`;
  if (index >= 0) {
    filtered.splice(index, 0, next);
    return filtered.join("\n");
  }
  if (field === "teacher") filtered.unshift(next);
  else filtered.push(next);
  return filtered.join("\n");
}

export function applyEdit(doc: CalendarDocument, plan: EditPlan, fields: EditFieldSet, now = new Date()): number {
  if (plan.blocked.length > 0) throw new Error(plan.blocked[0]!.reason);
  const resolved = plan.targets.map((target) => {
    const component = resolveTargetComponent(doc, target.sourceId, target.uid, target.recurrenceId);
    if (!component) throw new Error(`找不到事件 ${target.uid}，编辑已取消`);
    return { target, component };
  });
  for (const { target, component } of resolved) {
    if (fields.teacher !== undefined || fields.note !== undefined) {
      if (!parseStructuredDescription(textValue(component, "DESCRIPTION")).structured) {
        throw new Error(`事件 ${target.uid} 的 DESCRIPTION 不是 terics 结构化格式，编辑已取消`);
      }
    }
  }
  for (const { component } of resolved) {
    if (fields.summary !== undefined) setTextProperty(component, "SUMMARY", fields.summary.trim());
    if (fields.location !== undefined) {
      const location = fields.location.trim();
      if (location) setTextProperty(component, "LOCATION", location);
      else component.properties = component.properties.filter((property) => property.name !== "LOCATION");
    }
    if (fields.teacher !== undefined || fields.note !== undefined) {
      let description = textValue(component, "DESCRIPTION").replace(/\r\n/g, "\n");
      if (fields.teacher !== undefined) description = replaceDescriptionField(description, "teacher", fields.teacher);
      if (fields.note !== undefined) description = replaceDescriptionField(description, "note", fields.note);
      setTextProperty(component, "DESCRIPTION", description);
    }
    bumpSequence(component, now);
  }
  return resolved.length;
}

export function planDeletion(doc: CalendarDocument, projection: ProjectionResult, occurrenceKeys: Iterable<string>): DeletionPlan {
  const keys = [...occurrenceKeys];
  const wanted = new Set(keys);
  const selected = projection.occurrences.filter((occurrence) => wanted.has(occurrence.key));
  const targetMap = new Map<string, EditTarget>();
  for (const occurrence of selected) {
    const target = occurrenceTarget(occurrence);
    targetMap.set(targetKey(target), target);
  }
  const groupIds = new Set(selected.map((occurrence) => occurrence.groupId).filter((value): value is string => Boolean(value)));
  const groupTitles = [...groupIds]
    .map((groupId) => doc.groups.find((group) => group.id === groupId)?.title)
    .filter((title): title is string => Boolean(title));
  const dates = selected.map((occurrence) => occurrence.start.date).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  return {
    targets: [...targetMap.values()],
    occurrenceKeys: keys,
    eventCount: targetMap.size,
    groupTitles,
    dateRange: dates.length > 0 ? { from: dates[0]!, to: dates[dates.length - 1]! } : null,
  };
}

export function applyDeletion(doc: CalendarDocument, plan: DeletionPlan): number {
  let removed = 0;
  for (const target of plan.targets) {
    const source = doc.sources.find((entry) => entry.id === target.sourceId);
    if (!source) continue;
    const before = source.calendar.components.length;
    source.calendar.components = source.calendar.components.filter(
      (component) =>
        !(
          component.name === "VEVENT" &&
          textValue(component, "UID").trim() === target.uid &&
          (component.properties.find((property) => property.name === "RECURRENCE-ID")?.value.trim() ?? "") ===
            (target.recurrenceId ?? "")
        ),
    );
    removed += before - source.calendar.components.length;
  }
  return removed;
}
