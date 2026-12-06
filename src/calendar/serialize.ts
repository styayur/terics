import { foldContentLine } from "./content";
import { textValue } from "./values";
import type { CalendarDocument, CalendarSource, ExportOptions, ExportResult, IcsComponent, IcsProperty, TimezoneConflict } from "./types";

const KNOWN_TOP = new Set(["VEVENT", "VTODO", "VJOURNAL", "VFREEBUSY", "VTIMEZONE"]);

export function componentTzid(component: IcsComponent): string {
  return component.properties.find((property) => property.name === "TZID")?.value.trim() ?? "";
}

function emitComponent(component: IcsComponent, out: string[], options: { includeEvents: boolean }): void {
  if (component.name === "VEVENT" && !options.includeEvents) return;
  if (component.name === "X-TERICS-INFO") return;
  out.push(`BEGIN:${component.name}`);
  for (const property of component.properties) {
    if (property.name === "X-TERICS-GROUP-DEF") continue;
    out.push(property.raw);
  }
  for (const child of component.components) {
    emitComponent(child, out, options);
  }
  out.push(`END:${component.name}`);
}

function base64UrlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

export function encodeGroupDefinition(groupId: string, title: string): string {
  return `X-TERICS-GROUP-DEF:${groupId};${base64UrlEncode(title)}`;
}

export function decodeGroupDefinition(value: string): { id: string; title: string } | null {
  const separator = value.indexOf(";");
  if (separator <= 0) return null;
  const id = value.slice(0, separator).trim();
  try {
    const title = base64UrlDecode(value.slice(separator + 1).trim());
    return id && title ? { id, title } : null;
  } catch {
    return null;
  }
}

export function groupMembershipValue(component: IcsComponent): string {
  return component.properties.find((property) => property.name === "X-TERICS-GROUP")?.value.trim() ?? "";
}

export function setGroupMembership(component: IcsComponent, groupId: string | undefined): void {
  const existing = component.properties.find((property) => property.name === "X-TERICS-GROUP");
  if (!groupId) {
    if (existing) component.properties = component.properties.filter((property) => property !== existing);
    return;
  }
  if (existing) {
    existing.value = groupId;
    existing.raw = `X-TERICS-GROUP:${groupId}`;
  } else {
    component.properties.push({ name: "X-TERICS-GROUP", params: [], value: groupId, raw: `X-TERICS-GROUP:${groupId}` });
  }
}

function calendarName(source: CalendarSource): string {
  const property = source.calendar.properties.find((entry) => entry.name === "X-WR-CALNAME");
  return property?.value.trim() || source.title;
}

export function serializeSourceCalendar(source: CalendarSource): string {
  const out: string[] = [];
  emitComponent(source.calendar, out, { includeEvents: true });
  return `${out.map(foldContentLine).join("\r\n")}\r\n`;
}

function groupTitle(doc: CalendarDocument, groupId: string): { id: string; title: string } | null {
  const group = doc.groups.find((entry) => entry.id === groupId);
  if (!group) return null;
  return { id: group.id, title: group.title };
}

function canonicalFingerprint(component: IcsComponent): string {
  const properties = component.properties
    .map((property) => {
      const params = property.params
        .map((param) => `${param.name.toUpperCase()}=${[...param.values].join(",")}`)
        .sort();
      return `${property.name.toUpperCase()};${params.join(";")}:${property.value.trim()}`;
    })
    .sort();
  const children = component.components.map((child) => canonicalFingerprint(child)).sort();
  return JSON.stringify([component.name, properties, children]);
}

interface TimezoneDefinition {
  sourceTitle: string;
  fingerprint: string;
}

export function analyzeTimezoneConflicts(doc: CalendarDocument): TimezoneConflict[] {
  const definitions = new Map<string, TimezoneDefinition[]>();
  for (const source of doc.sources) {
    for (const component of source.calendar.components) {
      if (component.name !== "VTIMEZONE") continue;
      const tzid = componentTzid(component);
      if (!tzid) continue;
      const list = definitions.get(tzid) ?? [];
      list.push({ sourceTitle: source.title, fingerprint: canonicalFingerprint(component) });
      definitions.set(tzid, list);
    }
  }
  const conflicts: TimezoneConflict[] = [];
  for (const [tzid, list] of definitions) {
    const fingerprints = new Set(list.map((entry) => entry.fingerprint));
    if (fingerprints.size < 2) continue;
    let affectedEvents = 0;
    const samples: string[] = [];
    for (const source of doc.sources) {
      for (const component of source.calendar.components) {
        if (component.name !== "VEVENT") continue;
        const usesTzid = component.properties.some(
          (property) => property.params.some((param) => param.name === "TZID" && param.values.includes(tzid)),
        );
        if (!usesTzid) continue;
        affectedEvents += 1;
        if (samples.length < 3) samples.push(textValue(component, "SUMMARY") || "（无标题事件）");
      }
    }
    conflicts.push({
      tzid,
      sourceTitles: [...new Set(list.map((entry) => entry.sourceTitle))],
      affectedEvents,
      samples,
    });
  }
  return conflicts;
}

export class TimezoneConflictError extends Error {
  conflicts: TimezoneConflict[];
  constructor(conflicts: TimezoneConflict[]) {
    super(
      `时区定义冲突（${conflicts.map((conflict) => conflict.tzid).join("、")}）：导出会被阻止，请选择保留第一份定义或取消`,
    );
    this.name = "TimezoneConflictError";
    this.conflicts = conflicts;
  }
}

export function serializeDocument(doc: CalendarDocument, options: ExportOptions): ExportResult {
  const warnings: string[] = [];
  const timezonePolicy = options.timezonePolicy ?? "block";
  const timezoneProblems = analyzeTimezoneConflicts(doc);
  if (timezoneProblems.length > 0 && timezonePolicy !== "first") {
    throw new TimezoneConflictError(timezoneProblems);
  }
  const now = options.now ?? new Date();
  const dtstamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const selected = options.mode === "selected" ? options.selectedEventKeys ?? new Set<string>() : null;
  const includeAll = options.mode === "all";

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//terics//Course Workbench 0.7//ZH-CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeHeader(doc.settings.title || "我的课表")}`,
    `X-WR-TIMEZONE:${escapeHeader(doc.settings.timezone || "Asia/Shanghai")}`,
    "X-TERICS-DOCUMENT:1",
    `X-TERICS-EXPORTED:${dtstamp}`,
  ];
  for (const source of doc.sources) {
    lines.push(`X-TERICS-SOURCE:${base64UrlEncode(calendarName(source))}`);
  }

  const referencedGroups = new Set<string>();
  const timezones = new Map<string, IcsComponent>();
  const timezoneConflicts: string[] = [];
  const eventComponents: Array<{ source: CalendarSource; component: IcsComponent }> = [];
  const otherComponents: Array<{ source: CalendarSource; component: IcsComponent }> = [];

  for (const source of doc.sources) {
    for (const component of source.calendar.components) {
      if (component.name === "VTIMEZONE") {
        const tzid = componentTzid(component);
        if (!tzid) {
          warnings.push(`${source.title} 中有一个缺少 TZID 的 VTIMEZONE，已跳过`);
          continue;
        }
        const existing = timezones.get(tzid);
        if (existing) {
          if (canonicalFingerprint(existing) !== canonicalFingerprint(component) && !timezoneConflicts.includes(tzid)) {
            timezoneConflicts.push(tzid);
            const affected = timezoneProblems.find((conflict) => conflict.tzid === tzid)?.affectedEvents ?? 0;
            warnings.push(`时区 ${tzid} 在不同来源中的定义不一致（影响 ${affected} 个事件）；已按明确选择保留第一份定义`);
          }
          continue;
        }
        timezones.set(tzid, component);
        continue;
      }
      if (component.name === "VEVENT") {
        const selectedKey = selected ? findEventKey(component, source.id) : null;
        if (selected && (!selectedKey || !selected.has(selectedKey))) continue;
        const groupId = groupMembershipValue(component);
        if (groupId && groupTitle(doc, groupId)) referencedGroups.add(groupId);
        eventComponents.push({ source, component });
        continue;
      }
      if (!KNOWN_TOP.has(component.name)) {
        warnings.push(`保留了未知组件 ${component.name}（来自 ${source.title}）`);
      }
      if (includeAll) {
        otherComponents.push({ source, component });
      } else {
        warnings.push(`“仅导出选中事件”不含 ${component.name} 组件（来自 ${source.title}）`);
      }
    }
  }

  if (includeAll) {
    for (const group of doc.groups) referencedGroups.add(group.id);
  }

  for (const component of timezones.values()) {
    const out: string[] = [];
    emitComponent(component, out, { includeEvents: false });
    lines.push(...out);
  }

  for (const groupId of [...referencedGroups].sort()) {
    const group = groupTitle(doc, groupId);
    if (!group) continue;
    lines.push(encodeGroupDefinition(group.id, group.title));
  }

  const emitted = new Set<string>();
  for (const { source, component } of eventComponents) {
    const uid = component.properties.find((property) => property.name === "UID")?.value.trim() ?? "";
    const recurrenceId = component.properties.find((property) => property.name === "RECURRENCE-ID")?.value.trim() ?? "";
    const identity = `${source.id}\u001f${uid}\u001f${recurrenceId}`;
    if (emitted.has(identity)) {
      warnings.push(`已跳过重复事件 ${uid || "（无 UID）"}（${source.title}）`);
      continue;
    }
    emitted.add(identity);
    const out: string[] = [];
    emitComponent(component, out, { includeEvents: true });
    lines.push(...out);
  }

  for (const { component } of otherComponents) {
    const out: string[] = [];
    emitComponent(component, out, { includeEvents: false });
    lines.push(...out);
  }

  lines.push("END:VCALENDAR");
  return {
    text: `${lines.map(foldContentLine).join("\r\n")}\r\n`,
    eventCount: eventComponents.length,
    warnings,
  };
}

function escapeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/([,;\\])/g, "\\$1").slice(0, 200);
}

function findEventKey(component: IcsComponent, sourceId: string): string {
  const uid = component.properties.find((property) => property.name === "UID")?.value.trim() ?? "";
  const recurrenceId = component.properties.find((property) => property.name === "RECURRENCE-ID")?.value.trim() ?? "";
  return `${sourceId}\u001f${uid}\u001f${recurrenceId}`;
}

export function suggestedDocumentFileName(doc: CalendarDocument): string {
  const safeTitle = (doc.settings.title || "我的课表")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${safeTitle || "terics"}-${doc.settings.semesterStart}.ics`;
}

export function timezonePropertyCount(component: IcsComponent): number {
  return component.components.filter((child) => child.name === "VTIMEZONE").length;
}

export function ensurePropertyOrder(component: IcsComponent, property: IcsProperty): void {
  const index = component.properties.findIndex((entry) => entry.name === property.name);
  if (index >= 0) component.properties[index] = property;
  else component.properties.push(property);
}
