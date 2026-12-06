import { findEventComponent } from "./document";
import { setGroupMembership } from "./serialize";
import { eventUid } from "./values";
import type { CalendarDocument, CalendarSource, CourseGroup, Occurrence, ProjectionResult } from "./types";

let groupCounter = 0;

export function createGroup(doc: CalendarDocument, title: string, origin: CourseGroup["origin"] = "user"): CourseGroup {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("课程组名称不能为空");
  groupCounter += 1;
  const id = `grp-${Date.now().toString(36)}-${groupCounter.toString(36)}`;
  const group: CourseGroup = { id, title: trimmed, origin, createdAt: new Date().toISOString() };
  doc.groups.push(group);
  return group;
}

export function renameGroup(doc: CalendarDocument, groupId: string, title: string): void {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("课程组名称不能为空");
  const group = doc.groups.find((entry) => entry.id === groupId);
  if (!group) throw new Error("课程组不存在");
  group.title = trimmed;
}

function targetComponent(source: CalendarSource, occurrence: Occurrence) {
  const recurrence = occurrence.recurrenceId
    ? source.calendar.components.find(
        (component) =>
          component.name === "VEVENT" &&
          eventUid(component) === occurrence.uid &&
          component.properties.some(
            (property) => property.name === "RECURRENCE-ID" && property.value.trim() === occurrence.recurrenceId,
          ),
      )
    : undefined;
  if (recurrence) return recurrence;
  return source.calendar.components.find(
    (component) =>
      component.name === "VEVENT" &&
      eventUid(component) === occurrence.uid &&
      !component.properties.some((property) => property.name === "RECURRENCE-ID"),
  );
}

export function assignOccurrencesToGroup(
  doc: CalendarDocument,
  projection: ProjectionResult,
  occurrenceKeys: Iterable<string>,
  groupId: string | undefined,
): { updated: number; skipped: string[] } {
  if (groupId && !doc.groups.some((group) => group.id === groupId)) throw new Error("课程组不存在");
  const wanted = new Set(occurrenceKeys);
  const bySource = new Map<string, CalendarSource>(doc.sources.map((source) => [source.id, source]));
  const skipped: string[] = [];
  let updated = 0;
  for (const occurrence of projection.occurrences) {
    if (!wanted.has(occurrence.key)) continue;
    const source = bySource.get(occurrence.sourceId);
    const component = source ? targetComponent(source, occurrence) : undefined;
    if (!component) {
      skipped.push(occurrence.key);
      continue;
    }
    setGroupMembership(component, groupId);
    updated += 1;
  }
  return { updated, skipped };
}

export function deleteGroup(doc: CalendarDocument, groupId: string): number {
  const group = doc.groups.find((entry) => entry.id === groupId);
  if (!group) return 0;
  let cleared = 0;
  for (const source of doc.sources) {
    for (const component of source.calendar.components) {
      if (component.name !== "VEVENT") continue;
      const membership = component.properties.find((property) => property.name === "X-TERICS-GROUP");
      if (membership?.value.trim() === groupId) {
        setGroupMembership(component, undefined);
        cleared += 1;
      }
    }
  }
  doc.groups = doc.groups.filter((entry) => entry.id !== groupId);
  return cleared;
}

export function groupTitle(doc: CalendarDocument, groupId: string | undefined): string | undefined {
  return groupId ? doc.groups.find((group) => group.id === groupId)?.title : undefined;
}

export function occurrencesOfGroup(projection: ProjectionResult, groupId: string): Occurrence[] {
  return projection.occurrences.filter((occurrence) => occurrence.groupId === groupId);
}

export function resolveTargetComponent(doc: CalendarDocument, sourceId: string, uid: string, recurrenceId?: string) {
  const source = doc.sources.find((entry) => entry.id === sourceId);
  if (!source) return undefined;
  if (recurrenceId) {
    const exact = source.calendar.components.find(
      (component) =>
        component.name === "VEVENT" &&
        eventUid(component) === uid &&
        component.properties.some(
          (property) => property.name === "RECURRENCE-ID" && property.value.trim() === recurrenceId,
        ),
    );
    if (exact) return exact;
  }
  return findEventComponent(source, uid, recurrenceId);
}
