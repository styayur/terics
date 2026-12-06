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

interface SeriesRecord {
  source: CalendarSource;
  master: IcsComponent;
  exceptions: IcsComponent[];
}

const VOLATILE_PROPERTIES = new Set(["SEQUENCE", "DTSTAMP", "LAST-MODIFIED"]);

function startSignature(component: IcsComponent): string {
  const property = propertyOf(component, "DTSTART");
  if (!property) return "";
  const tzid = property.params.find((param) => param.name === "TZID")?.values[0] ?? "";
  return `${tzid}|${property.value.trim()}`;
}

function exceptionKey(component: IcsComponent): string {
  const property = propertyOf(component, "RECURRENCE-ID");
  if (!property) return "";
  const tzid = property.params.find((param) => param.name === "TZID")?.values[0] ?? "";
  return `${tzid}|${property.value.trim()}`;
}

export function eventFingerprint(component: IcsComponent): string {
  const properties = component.properties
    .filter((property) => !VOLATILE_PROPERTIES.has(property.name) && !property.name.startsWith("X-TERICS-"))
    .map((property) => {
      const params = property.params
        .map((param) => `${param.name.toUpperCase()}=${[...param.values].join(",")}`)
        .sort();
      return `${property.name.toUpperCase()};${params.join(";")}:${property.value.trim()}`;
    })
    .sort();
  const children = component.components.map((child) => eventFingerprint(child)).sort();
  return JSON.stringify([component.name, properties, children]);
}

function eventComponents(source: CalendarSource): IcsComponent[] {
  return source.calendar.components.filter((component) => component.name === "VEVENT");
}

function collectSeries(source: CalendarSource): Map<string, SeriesRecord> {
  const grouped = new Map<string, { masters: IcsComponent[]; exceptions: IcsComponent[] }>();
  for (const component of eventComponents(source)) {
    const uid = eventUid(component);
    const entry = grouped.get(uid) ?? { masters: [], exceptions: [] };
    if (propertyOf(component, "RECURRENCE-ID")) entry.exceptions.push(component);
    else entry.masters.push(component);
    grouped.set(uid, entry);
  }
  const records = new Map<string, SeriesRecord>();
  for (const [uid, entry] of grouped) {
    if (entry.masters.length === 0) continue;
    records.set(uid, { source, master: entry.masters[0]!, exceptions: entry.exceptions });
  }
  return records;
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

type SeriesOutcome = "duplicate" | "content" | "exception";

function compareSeries(existing: SeriesRecord, master: IcsComponent, exceptions: IcsComponent[]): SeriesOutcome {
  if (eventFingerprint(existing.master) !== eventFingerprint(master)) return "content";
  const known = new Set(existing.exceptions.map((entry) => `${exceptionKey(entry)}|${eventFingerprint(entry)}`));
  for (const exception of exceptions) {
    if (!known.has(`${exceptionKey(exception)}|${eventFingerprint(exception)}`)) return "exception";
  }
  return "duplicate";
}

export function planMerge(doc: CalendarDocument, incoming: IncomingBundle[]): MergePlan {
  const existingByUid = new Map<string, SeriesRecord[]>();
  for (const source of doc.sources) {
    for (const [uid, record] of collectSeries(source)) {
      const list = existingByUid.get(uid) ?? [];
      list.push(record);
      existingByUid.set(uid, list);
    }
  }
  const existingHashes = new Set(doc.sources.map(sourceHash));
  const duplicateFileHashes = [...new Set(incoming.map((bundle) => sourceHash(bundle.source)).filter((hash) => existingHashes.has(hash)))];
  const duplicateHashSet = new Set(duplicateFileHashes);
  const duplicates: MergePlan["duplicates"] = [];
  const conflicts: MergePlan["conflicts"] = [];
  let eventCount = 0;
  let newEventCount = 0;
  const seenIncoming = new Map<string, SeriesRecord[]>();
  for (const bundle of incoming) {
    if (duplicateHashSet.has(sourceHash(bundle.source))) continue;
    for (const [uid, record] of collectSeries(bundle.source)) {
      eventCount += 1;
      const signature = startSignature(record.master);
      const prior = [...(existingByUid.get(uid) ?? []), ...(seenIncoming.get(uid) ?? [])];
      const sameStart = prior.filter((entry) => startSignature(entry.master) === signature);
      const duplicateMatch = sameStart.find((entry) => compareSeries(entry, record.master, record.exceptions) === "duplicate");
      if (duplicateMatch) {
        duplicates.push({
          key: `${bundle.source.id}\u001f${uid}`,
          uid,
          summary: textValue(record.master, "SUMMARY"),
          date: (propertyOf(record.master, "DTSTART")?.value ?? "").slice(0, 8),
          sourceTitle: bundle.source.title,
          existingSourceTitle: duplicateMatch.source.title,
        });
        continue;
      }
      const contentMatch = sameStart[0] ?? prior.find((entry) => startSignature(entry.master) !== signature);
      if (contentMatch) {
        const outcome = compareSeries(contentMatch, record.master, record.exceptions);
        conflicts.push({
          key: `${bundle.source.id}\u001f${uid}`,
          uid,
          summary: textValue(record.master, "SUMMARY"),
          existingSummary: textValue(contentMatch.master, "SUMMARY"),
          date: (propertyOf(record.master, "DTSTART")?.value ?? "").slice(0, 8),
          sourceTitle: bundle.source.title,
          existingSourceTitle: contentMatch.source.title,
          reason: startSignature(contentMatch.master) === signature ? (outcome === "exception" ? "exception" : "content") : "start",
        });
        continue;
      }
      const list = seenIncoming.get(uid) ?? [];
      list.push(record);
      seenIncoming.set(uid, list);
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
