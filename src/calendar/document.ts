import { mondayOfIso } from "../core/dates";
import { DEFAULT_PERIODS } from "../core/types";
import { decodeGroupDefinition, groupMembershipValue, setGroupMembership } from "./serialize";
import { findProperty, parseIcsCalendar, propertyValues } from "./parse";
import { eventUid, propertyOf, rawValue, recurrenceIdOf, setRawProperty, textValue } from "./values";
import {
  CALENDAR_DOCUMENT_SCHEMA,
  type CalendarDocument,
  type CalendarSource,
  type CalendarSourceStats,
  type CourseGroup,
  type DocumentSettings,
  type IcsComponent,
  type SourceKind,
} from "./types";

export function defaultSettings(): DocumentSettings {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const autumn = month >= 7;
  const anchor = autumn ? `${year}-09-01` : `${year}-03-01`;
  return {
    title: `${year} ${autumn ? "秋季" : "春季"}课表`,
    semesterStart: mondayOfIso(anchor),
    teachingWeeks: 20,
    timezone: "Asia/Shanghai",
    alarmMinutes: 10,
    periods: DEFAULT_PERIODS.map((period) => ({ ...period })),
  };
}

export function createEmptyDocument(settings: DocumentSettings = defaultSettings(), now = new Date()): CalendarDocument {
  return {
    schema: CALENDAR_DOCUMENT_SCHEMA,
    revision: 0,
    meta: { createdAt: now.toISOString(), workspaceId: newWorkspaceId(now) },
    settings,
    sources: [],
    groups: [],
  };
}

export function newWorkspaceId(now = new Date()): string {
  const bytes = new Uint8Array(8);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `ws-${now.getTime().toString(36)}-${token}`;
}

export async function hashText(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashBytes(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

let sourceCounter = 0;

export function nextSourceId(now = new Date()): string {
  sourceCounter += 1;
  return `src-${now.getTime().toString(36)}-${sourceCounter.toString(36)}`;
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function sanitizeGroupId(value: string): string {
  const cleaned = value.trim().replace(/[^A-Za-z0-9_-]/g, "");
  return cleaned.length >= 1 && cleaned.length <= 64 ? cleaned : `g-${fnv1a(value)}`;
}

function ensureEventUids(calendar: IcsComponent, sourceId: string): number {
  let missing = 0;
  const visit = (component: IcsComponent): void => {
    if (component.name === "VEVENT" && !eventUid(component)) {
      missing += 1;
      const start = rawValue(component, "DTSTART");
      const recurrence = rawValue(component, "RECURRENCE-ID");
      const title = textValue(component, "SUMMARY");
      setRawProperty(component, "UID", `${fnv1a(`${sourceId}|${title}|${start}|${recurrence}|${missing}`)}@terics.local`);
    }
    for (const child of component.components) visit(child);
  };
  visit(calendar);
  return missing;
}

export interface ParsedSourceInput {
  text: string;
  fileName: string;
  kind: SourceKind;
  title?: string;
  now?: Date;
  id?: string;
  timetable?: unknown;
}

export async function parseSource(input: ParsedSourceInput): Promise<{ source: CalendarSource; groups: CourseGroup[] }> {
  const parsed = parseIcsCalendar(input.text);
  const id = input.id ?? nextSourceId(input.now);
  const missing = ensureEventUids(parsed.calendar, id);
  const warnings = [...parsed.warnings];
  if (missing > 0) warnings.push(`已为 ${missing} 个缺少 UID 的事件生成稳定临时 UID`);
  const groups = collectAndNormalizeGroups(parsed.calendar, warnings);
  const title = input.title ?? findProperty(parsed.calendar, "X-WR-CALNAME")?.value.trim() ?? input.fileName.replace(/\.[^.]+$/, "");
  const hash = await hashText(input.text);
  return {
    source: {
      id,
      title: title || "未命名日历",
      fileName: input.fileName,
      kind: input.kind,
      importedAt: (input.now ?? new Date()).toISOString(),
      originalText: input.text,
      calendar: parsed.calendar,
      hash,
      warnings,
      stats: parsed.stats,
      timetable: input.timetable,
    },
    groups,
  };
}

function collectAndNormalizeGroups(calendar: IcsComponent, warnings: string[]): CourseGroup[] {
  const groups = new Map<string, CourseGroup>();
  const membershipRemap = new Map<string, string>();
  const usedIds = new Set<string>();
  const ensureGroup = (rawId: string, title: string, origin: CourseGroup["origin"]): string => {
    const base = sanitizeGroupId(rawId);
    let id = base;
    let suffix = 1;
    while (usedIds.has(id) && groups.get(id)?.title !== title) {
      suffix += 1;
      id = `${base}-${suffix}`;
    }
    usedIds.add(id);
    if (!groups.has(id)) {
      groups.set(id, { id, title: title || id, origin, createdAt: new Date().toISOString() });
    }
    membershipRemap.set(rawId, id);
    membershipRemap.set(base, id);
    return id;
  };

  for (const property of propertyValues(calendar, "X-TERICS-GROUP-DEF")) {
    const decoded = decodeGroupDefinition(property.value);
    if (!decoded) {
      warnings.push("忽略了一个无法解码的课程组定义");
      continue;
    }
    ensureGroup(decoded.id, decoded.title, "import");
  }

  const visit = (component: IcsComponent): void => {
    if (component.name === "VEVENT") {
      const membership = groupMembershipValue(component);
      const courseId = rawValue(component, "X-TERICS-COURSE-ID").trim();
      const summary = textValue(component, "SUMMARY").trim() || "未命名课程";
      if (membership) {
        const known = membershipRemap.get(membership);
        if (known) {
          setGroupMembership(component, known);
        } else {
          const id = ensureGroup(membership, summary, "import");
          setGroupMembership(component, id);
        }
      } else if (courseId) {
        const id = ensureGroup(`course-${courseId}`, summary, "terics");
        setGroupMembership(component, id);
      }
    }
    for (const child of component.components) visit(child);
  };
  visit(calendar);
  return [...groups.values()];
}

export function sourceStats(source: CalendarSource): CalendarSourceStats {
  return source.stats;
}

export function documentEventCount(doc: CalendarDocument): number {
  return doc.sources.reduce((sum, source) => sum + source.stats.events, 0);
}

export function cloneDocument(doc: CalendarDocument): CalendarDocument {
  return structuredClone(doc);
}

export function touch(doc: CalendarDocument): CalendarDocument {
  doc.revision += 1;
  return doc;
}

export function removeSource(doc: CalendarDocument, sourceId: string): boolean {
  const before = doc.sources.length;
  doc.sources = doc.sources.filter((source) => source.id !== sourceId);
  if (doc.sources.length === before) return false;
  doc.revision += 1;
  return true;
}

export function updateSettings(doc: CalendarDocument, patch: Partial<DocumentSettings>): void {
  doc.settings = { ...doc.settings, ...patch };
  if (!doc.settings.periods || doc.settings.periods.length === 0) {
    doc.settings.periods = DEFAULT_PERIODS.map((period) => ({ ...period }));
  }
  doc.revision += 1;
}

export function findEventComponent(source: CalendarSource, uid: string, recurrenceId?: string): IcsComponent | undefined {
  const wanted = recurrenceId ?? "";
  return source.calendar.components.find(
    (component) =>
      component.name === "VEVENT" && eventUid(component) === uid && (recurrenceIdOf(component) ?? "") === wanted,
  ) ?? source.calendar.components.find(
    (component) => component.name === "VEVENT" && eventUid(component) === uid && (recurrenceIdOf(component) ?? "") === "",
  );
}

export function removeEventComponent(source: CalendarSource, uid: string, recurrenceId?: string): boolean {
  const before = source.calendar.components.length;
  source.calendar.components = source.calendar.components.filter(
    (component) => !(component.name === "VEVENT" && eventUid(component) === uid && (recurrenceIdOf(component) ?? "") === (recurrenceId ?? "")),
  );
  return source.calendar.components.length !== before;
}

export function sourceMonthRange(source: CalendarSource): { min: string; max: string } | null {
  let min: string | null = null;
  let max: string | null = null;
  for (const component of source.calendar.components) {
    if (component.name !== "VEVENT") continue;
    const start = propertyOf(component, "DTSTART");
    if (!start) continue;
    const value = start.value.trim();
    const date = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!min || date < min) min = date;
    if (!max || date > max) max = date;
  }
  return min && max ? { min, max } : null;
}
