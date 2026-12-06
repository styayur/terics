import { setGroupMembership, groupMembershipValue } from "./serialize";
import { eventUid, propertyOf, textValue } from "./values";
import {
  DOC_MAX_COMPONENTS,
  DOC_MAX_SOURCES,
  type CalendarDocument,
  type CalendarSource,
  type CourseGroup,
  type IcsComponent,
  type MergeConflictResolution,
  type MergePlan,
} from "./types";

export interface IncomingBundle {
  source: CalendarSource;
  groups: CourseGroup[];
}

export interface ApplyMergeResult {
  warnings: string[];
  addedSources: number;
  skippedSources: number;
  addedEvents: number;
  skippedEvents: number;
  replacedEvents: number;
  renamedEvents: number;
}

interface ExistingEvent {
  source: CalendarSource;
  component: IcsComponent;
}

function startSignature(component: IcsComponent): string {
  const property = propertyOf(component, "DTSTART");
  if (!property) return "";
  const tzid = property.params.find((param) => param.name === "TZID")?.values[0] ?? "";
  return `${tzid}|${property.value.trim()}`;
}

function eventComponents(source: CalendarSource): IcsComponent[] {
  return source.calendar.components.filter((component) => component.name === "VEVENT");
}

function sourceHash(source: CalendarSource): string {
  return source.originHash ?? source.hash;
}

function uniqueUid(doc: CalendarDocument, incoming: IncomingBundle[], uid: string): string {
  const taken = new Set<string>();
  for (const source of doc.sources) for (const component of eventComponents(source)) taken.add(eventUid(component));
  for (const bundle of incoming) for (const component of eventComponents(bundle.source)) taken.add(eventUid(component));
  let candidate = `${uid}-terics-rename`;
  let suffix = 1;
  while (taken.has(candidate)) {
    suffix += 1;
    candidate = `${uid}-terics-rename-${suffix}`;
  }
  return candidate;
}

export function planMerge(doc: CalendarDocument, incoming: IncomingBundle[]): MergePlan {
  const existingByUid = new Map<string, ExistingEvent[]>();
  for (const source of doc.sources) {
    for (const component of eventComponents(source)) {
      if (propertyOf(component, "RECURRENCE-ID")) continue;
      const list = existingByUid.get(eventUid(component)) ?? [];
      list.push({ source, component });
      existingByUid.set(eventUid(component), list);
    }
  }
  const existingHashes = new Set(doc.sources.map(sourceHash));
  const duplicateFileHashes = [...new Set(incoming.map((bundle) => sourceHash(bundle.source)).filter((hash) => existingHashes.has(hash)))];
  const duplicateHashSet = new Set(duplicateFileHashes);
  const duplicates: MergePlan["duplicates"] = [];
  const conflicts: MergePlan["conflicts"] = [];
  let eventCount = 0;
  let newEventCount = 0;
  const seenUids = new Map<string, string>();
  for (const bundle of incoming) {
    if (duplicateHashSet.has(sourceHash(bundle.source))) continue;
    for (const component of eventComponents(bundle.source)) {
      if (propertyOf(component, "RECURRENCE-ID")) continue;
      eventCount += 1;
      const uid = eventUid(component);
      const signature = startSignature(component);
      const existing = existingByUid.get(uid) ?? [];
      const matching = existing.find((entry) => startSignature(entry.component) === signature);
      const other = existing.find((entry) => startSignature(entry.component) !== signature);
      if (matching) {
        duplicates.push({
          key: `${bundle.source.id}\u001f${uid}`,
          uid,
          summary: textValue(component, "SUMMARY"),
          date: (propertyOf(component, "DTSTART")?.value ?? "").slice(0, 8),
          sourceTitle: bundle.source.title,
          existingSourceTitle: matching.source.title,
        });
        continue;
      }
      if (other) {
        conflicts.push({
          key: `${bundle.source.id}\u001f${uid}`,
          uid,
          summary: textValue(component, "SUMMARY"),
          existingSummary: textValue(other.component, "SUMMARY"),
          date: (propertyOf(component, "DTSTART")?.value ?? "").slice(0, 8),
          sourceTitle: bundle.source.title,
        });
        continue;
      }
      const prior = seenUids.get(uid);
      if (prior !== undefined) {
        duplicates.push({
          key: `${bundle.source.id}\u001f${uid}`,
          uid,
          summary: textValue(component, "SUMMARY"),
          date: (propertyOf(component, "DTSTART")?.value ?? "").slice(0, 8),
          sourceTitle: bundle.source.title,
          existingSourceTitle: prior,
        });
        continue;
      }
      seenUids.set(uid, bundle.source.title);
      newEventCount += 1;
    }
  }
  return {
    incoming: incoming.map((bundle) => bundle.source),
    duplicates,
    conflicts,
    duplicateFileHashes,
    eventCount,
    newEventCount,
  };
}

function removeEventByUid(source: CalendarSource, uid: string): number {
  const before = source.calendar.components.length;
  source.calendar.components = source.calendar.components.filter(
    (component) => !(component.name === "VEVENT" && eventUid(component) === uid),
  );
  const removed = before - source.calendar.components.length;
  source.stats.events = Math.max(0, source.stats.events - removed);
  source.stats.components = Math.max(0, source.stats.components - removed);
  return removed;
}

function renameUid(source: CalendarSource, uid: string, next: string): number {
  let renamed = 0;
  for (const component of eventComponents(source)) {
    if (eventUid(component) !== uid) continue;
    const property = propertyOf(component, "UID");
    if (!property) continue;
    property.value = next;
    property.raw = `UID:${next}`;
    renamed += 1;
  }
  return renamed;
}

function remapGroups(doc: CalendarDocument, bundle: IncomingBundle): void {
  const used = new Map(doc.groups.map((group) => [group.id, group]));
  let suffix = 1;
  for (const group of bundle.groups) {
    const existing = used.get(group.id);
    if (existing && existing.title === group.title) continue;
    const from = group.id;
    let id = group.id;
    while (used.has(id)) {
      suffix += 1;
      id = `${from}-s${suffix}`;
    }
    group.id = id;
    for (const component of eventComponents(bundle.source)) {
      if (groupMembershipValue(component) === from) setGroupMembership(component, id);
    }
    used.set(id, group);
  }
}

export function applyMerge(
  doc: CalendarDocument,
  plan: MergePlan,
  bundles: IncomingBundle[],
  resolution: MergeConflictResolution,
): ApplyMergeResult {
  const result: ApplyMergeResult = {
    warnings: [],
    addedSources: 0,
    skippedSources: 0,
    addedEvents: 0,
    skippedEvents: 0,
    replacedEvents: 0,
    renamedEvents: 0,
  };
  const duplicateHashes = new Set(plan.duplicateFileHashes);
  const duplicateKeys = new Set(plan.duplicates.map((entry) => entry.key));
  const conflictKeys = new Set(plan.conflicts.map((entry) => entry.key));
  const removedSources = new Set<CalendarSource>();
  const currentEvents = () => doc.sources.reduce((sum, source) => sum + source.stats.events, 0);

  for (const bundle of bundles) {
    if (duplicateHashes.has(sourceHash(bundle.source))) {
      result.skippedSources += 1;
      result.warnings.push(`来源「${bundle.source.title}」与原文件哈希相同，已跳过`);
      continue;
    }
    if (doc.sources.length >= DOC_MAX_SOURCES) {
      result.skippedSources += 1;
      result.warnings.push(`最多支持 ${DOC_MAX_SOURCES} 个来源，「${bundle.source.title}」未加入`);
      continue;
    }
    const incomingEvents = eventComponents(bundle.source).length;
    if (currentEvents() + incomingEvents > DOC_MAX_COMPONENTS) {
      result.skippedSources += 1;
      result.warnings.push(`事件总数超过上限 ${DOC_MAX_COMPONENTS}，「${bundle.source.title}」未加入`);
      continue;
    }

    const originalEvents = eventComponents(bundle.source).length;
    for (const component of [...eventComponents(bundle.source)]) {
      if (propertyOf(component, "RECURRENCE-ID")) continue;
      const uid = eventUid(component);
      const key = `${bundle.source.id}\u001f${uid}`;
      if (duplicateKeys.has(key)) {
        result.skippedEvents += removeEventByUid(bundle.source, uid);
        continue;
      }
      if (!conflictKeys.has(key)) continue;
      if (resolution === "skip") {
        result.skippedEvents += removeEventByUid(bundle.source, uid);
        continue;
      }
      if (resolution === "rename") {
        const next = uniqueUid(doc, bundles, uid);
        result.renamedEvents += renameUid(bundle.source, uid, next);
        continue;
      }
      for (const source of doc.sources) {
        if (source.calendar.components.some((candidate) => candidate.name === "VEVENT" && eventUid(candidate) === uid)) {
          result.replacedEvents += removeEventByUid(source, uid);
          const keepsNonEvent = source.calendar.components.some((candidate) => candidate.name !== "VTIMEZONE");
          if (source.stats.events === 0 && !keepsNonEvent) removedSources.add(source);
        }
      }
    }

    if (originalEvents > 0 && eventComponents(bundle.source).length === 0) {
      result.skippedSources += 1;
      result.warnings.push(`来源「${bundle.source.title}」的事件均与现有内容重复或被跳过，未加入空来源`);
      continue;
    }

    remapGroups(doc, bundle);
    for (const group of bundle.groups) {
      if (!doc.groups.some((entry) => entry.id === group.id)) doc.groups.push(group);
    }
    doc.sources.push(bundle.source);
    result.addedSources += 1;
    result.addedEvents += eventComponents(bundle.source).length;
  }

  if (removedSources.size > 0) {
    doc.sources = doc.sources.filter((source) => !removedSources.has(source));
    result.warnings.push(`替换冲突事件后清理了 ${removedSources.size} 个空来源`);
  }
  if (doc.sources.length > 0) doc.revision += 1;
  return result;
}
