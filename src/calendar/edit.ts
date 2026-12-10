import { resolveTargetComponent } from "./groups";
import { parseStructuredDescription } from "./project";
import { excludeOccurrence, materializeOccurrence, refreshSourceStats } from "./time";
import { bumpSequence, rawValue, setTextProperty, textValue } from "./values";
import type {
  CalendarDocument,
  DeletionPlan,
  EditFieldSet,
  EditPlan,
  EditTarget,
  IcsComponent,
  Occurrence,
  ProjectionResult,
} from "./types";

const FIELD_ORDER: Array<keyof EditFieldSet> = ["summary", "location", "teacher", "note"];

export interface EditOptions {
  scope?: "series" | "instance";
}

function targetKey(target: EditTarget): string {
  return `${target.sourceId}\u001f${target.uid}\u001f${target.recurrenceId ?? ""}\u001f${target.instanceDate ?? ""}\u001f${target.mode ?? ""}`;
}

function occurrenceTarget(occurrence: Occurrence, scope: "series" | "instance"): EditTarget {
  if (scope === "series" && occurrence.recurring) {
    return { sourceId: occurrence.sourceId, uid: occurrence.uid, mode: "series", series: true };
  }
  const instance = scope === "instance" && occurrence.recurring;
  return {
    sourceId: occurrence.sourceId,
    uid: occurrence.uid,
    recurrenceId: occurrence.exception ? occurrence.recurrenceId : undefined,
    ...(instance && !occurrence.exception && occurrence.instanceDate ? { instanceDate: occurrence.instanceDate } : {}),
    mode: instance ? "instance" : "series",
  };
}

function componentsForTarget(doc: CalendarDocument, target: EditTarget): IcsComponent[] {
  const source = doc.sources.find((candidate) => candidate.id === target.sourceId);
  if (!source) return [];
  if (target.series) {
    return source.calendar.components.filter(
      (component) => component.name === "VEVENT" && rawValue(component, "UID").trim() === target.uid,
    );
  }
  if (target.mode === "instance" && !target.recurrenceId && target.instanceDate) {
    const master = resolveTargetComponent(doc, target.sourceId, target.uid);
    return master ? [master] : [];
  }
  const component = resolveTargetComponent(doc, target.sourceId, target.uid, target.recurrenceId);
  return component ? [component] : [];
}

export function planEdit(
  doc: CalendarDocument,
  projection: ProjectionResult,
  occurrenceKeys: Iterable<string>,
  fields: EditFieldSet,
  options: EditOptions = {},
): EditPlan {
  const scope = options.scope ?? "series";
  const keys = [...occurrenceKeys];
  const wanted = new Set(keys);
  const selected = projection.occurrences.filter((occurrence) => wanted.has(occurrence.key));
  const targetMap = new Map<string, EditTarget>();
  for (const occurrence of selected) {
    const target = occurrenceTarget(occurrence, scope);
    targetMap.set(targetKey(target), target);
  }
  const targets = [...targetMap.values()];
  const providedFields = FIELD_ORDER.filter((field) => fields[field] !== undefined);
  if (providedFields.length === 0) throw new Error("没有需要修改的字段");
  const blocked: EditPlan["blocked"] = [];
  const warnings: string[] = [];
  let seriesCount = 0;
  let eventCount = 0;
  for (const target of targets) {
    const components = componentsForTarget(doc, target);
    if (components.length === 0) continue;
    eventCount += components.length;
    if (scope === "series" && target.series) seriesCount += 1;
    for (const component of components) {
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
  }
  if (scope === "series" && selected.some((occurrence) => occurrence.generated || occurrence.exception)) {
    warnings.push("选择中包含重复系列的发生实例；保存时将修改整个系列。如需只改一次，请选择「仅此一次」。");
  }
  if (scope === "instance" && selected.some((occurrence) => occurrence.recurring)) {
    warnings.push("将只修改选中的单次发生实例，并创建 RECURRENCE-ID 例外；系列中的其他实例保持不变。");
  }
  if (scope === "instance" && selected.some((occurrence) => occurrence.recurring && !occurrence.instanceDate)) {
    blocked.push({ field: "summary", reason: "选中实例缺少可识别的系列日期，无法安全编辑" });
  }
  if (fields.summary !== undefined && !fields.summary.trim()) throw new Error("课程名称不能为空");
  return {
    scope,
    targets,
    occurrenceKeys: keys,
    seriesCount,
    eventCount,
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
  const resolved: Array<{ target: EditTarget; component: IcsComponent }> = [];
  for (const target of plan.targets) {
    if (target.series) {
      for (const component of componentsForTarget(doc, target)) resolved.push({ target, component });
      continue;
    }
    const component =
      target.mode === "instance" && !target.recurrenceId && target.instanceDate
        ? materializeOccurrence(doc, target.sourceId, target.uid, target.instanceDate)
        : resolveTargetComponent(doc, target.sourceId, target.uid, target.recurrenceId);
    if (!component) throw new Error(`找不到事件 ${target.uid}，编辑已取消`);
    resolved.push({ target, component });
  }
  if (resolved.length === 0) throw new Error("找不到要修改的事件，编辑已取消");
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

export interface DeletionOptions {
  scope?: "instance" | "series";
}

export function planDeletion(
  doc: CalendarDocument,
  projection: ProjectionResult,
  occurrenceKeys: Iterable<string>,
  options: DeletionOptions = {},
): DeletionPlan {
  const scope = options.scope ?? "instance";
  const keys = [...occurrenceKeys];
  const wanted = new Set(keys);
  const selected = projection.occurrences.filter((occurrence) => wanted.has(occurrence.key));
  const operations: DeletionPlan["operations"] = [];
  const targets: EditTarget[] = [];
  const seen = new Set<string>();
  let excludedCount = 0;
  for (const occurrence of selected) {
    if (scope === "series") {
      const key = `series\u001f${occurrence.sourceId}\u001f${occurrence.uid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      operations.push({ type: "remove", sourceId: occurrence.sourceId, uid: occurrence.uid });
      targets.push({ sourceId: occurrence.sourceId, uid: occurrence.uid, mode: "series" });
      continue;
    }
    if (occurrence.recurring && occurrence.instanceDate) {
      const instanceKey = `exclude\u001f${occurrence.sourceId}\u001f${occurrence.uid}\u001f${occurrence.instanceDate}`;
      if (!seen.has(instanceKey)) {
        seen.add(instanceKey);
        operations.push({ type: "exclude", sourceId: occurrence.sourceId, uid: occurrence.uid, instanceDate: occurrence.instanceDate });
        targets.push({ sourceId: occurrence.sourceId, uid: occurrence.uid, instanceDate: occurrence.instanceDate, mode: "instance" });
        excludedCount += 1;
      }
      if (occurrence.exception && occurrence.recurrenceId) {
        const removeKey = `remove\u001f${occurrence.sourceId}\u001f${occurrence.uid}\u001f${occurrence.recurrenceId}`;
        if (!seen.has(removeKey)) {
          seen.add(removeKey);
          operations.push({ type: "remove", sourceId: occurrence.sourceId, uid: occurrence.uid, recurrenceId: occurrence.recurrenceId });
        }
      }
      continue;
    }
    const key = `remove\u001f${occurrence.sourceId}\u001f${occurrence.uid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    operations.push({ type: "remove", sourceId: occurrence.sourceId, uid: occurrence.uid });
    targets.push({ sourceId: occurrence.sourceId, uid: occurrence.uid, mode: "instance" });
  }
  const groupIds = new Set(selected.map((occurrence) => occurrence.groupId).filter((value): value is string => Boolean(value)));
  const groupTitles = [...groupIds]
    .map((groupId) => doc.groups.find((group) => group.id === groupId)?.title)
    .filter((title): title is string => Boolean(title));
  const dates = selected.map((occurrence) => occurrence.start.date).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  return {
    scope,
    targets,
    operations,
    occurrenceKeys: keys,
    eventCount: operations.length,
    excludedCount,
    groupTitles,
    dateRange: dates.length > 0 ? { from: dates[0]!, to: dates[dates.length - 1]! } : null,
  };
}

export function applyDeletion(doc: CalendarDocument, plan: DeletionPlan): number {
  let applied = 0;
  const touched = new Set<string>();
  for (const operation of plan.operations) {
    const source = doc.sources.find((entry) => entry.id === operation.sourceId);
    if (!source) continue;
    if (operation.type === "exclude") {
      if (excludeOccurrence(doc, operation.sourceId, operation.uid, operation.instanceDate)) applied += 1;
      touched.add(source.id);
      continue;
    }
    const before = source.calendar.components.length;
    source.calendar.components = source.calendar.components.filter((component) => {
      if (component.name !== "VEVENT" || textValue(component, "UID").trim() !== operation.uid) return true;
      if (operation.recurrenceId === undefined) return false;
      return (component.properties.find((property) => property.name === "RECURRENCE-ID")?.value.trim() ?? "") !== operation.recurrenceId;
    });
    applied += before - source.calendar.components.length;
    touched.add(source.id);
  }
  for (const sourceId of touched) {
    const source = doc.sources.find((entry) => entry.id === sourceId);
    if (source) refreshSourceStats(source);
  }
  return applied;
}
