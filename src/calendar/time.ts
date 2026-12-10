import { addDaysIso, daysBetween, mondayOfIso, weekdayZh } from "../core/dates";
import { DEFAULT_PERIODS } from "../core/types";
import { buildContentLine } from "./content";
import { parseIcsCalendar } from "./parse";
import {
  bumpSequence,
  firstParam,
  parseIcsDateTime,
  propertyOf,
  rawValue,
  textValue,
  weekdayOf,
} from "./values";
import type {
  CalendarDocument,
  CalendarSource,
  DocumentSettings,
  IcsComponent,
  IcsParameter,
  IcsProperty,
  Occurrence,
  PeriodDefinition,
  ProjectionResult,
} from "./types";

const DATE_VALUE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;

export function effectivePeriods(settings: DocumentSettings): PeriodDefinition[] {
  const periods = settings.periods;
  if (!Array.isArray(periods) || periods.length === 0) return DEFAULT_PERIODS.map((period) => ({ ...period }));
  return [...periods].sort((left, right) => left.index - right.index);
}

export function periodRange(settings: DocumentSettings, startPeriod: number, endPeriod?: number): { start: string; end: string } | null {
  const periods = effectivePeriods(settings);
  const start = periods.find((period) => period.index === Math.min(startPeriod, endPeriod ?? startPeriod));
  const end = periods.find((period) => period.index === Math.max(startPeriod, endPeriod ?? startPeriod));
  return start && end ? { start: start.start, end: end.end } : null;
}

export function periodIndicesForTime(settings: DocumentSettings, start: string, end?: string): { startPeriod: number; endPeriod: number } | null {
  const periods = effectivePeriods(settings);
  const minutes = toMinutes(start);
  if (minutes === null) return null;
  const startPeriod = periods.find((period) => minutes >= toMinutes(period.start)! && minutes < toMinutes(period.end)!)?.index;
  if (startPeriod === undefined) return null;
  const endMinutes = toMinutes(end ?? "") ?? toMinutes(start)!;
  let endPeriod = startPeriod;
  for (const period of periods) {
    if (toMinutes(period.start)! < endMinutes) endPeriod = Math.max(endPeriod, period.index);
  }
  return { startPeriod, endPeriod };
}

export function parsePeriodsFromDescription(description: string): { startPeriod: number; endPeriod: number } | null {
  const match = /节次[：:]\s*第\s*(\d+)\s*(?:[-–~至]\s*(\d+))?\s*节/.exec(description.replace(/\r\n?/g, "\n"));
  if (!match) return null;
  const startPeriod = Number(match[1]);
  const endPeriod = Number(match[2] ?? match[1]);
  if (!Number.isInteger(startPeriod) || !Number.isInteger(endPeriod) || startPeriod < 1 || endPeriod < startPeriod) return null;
  return { startPeriod, endPeriod };
}

function toMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

interface DateValue {
  date: string;
  time: string;
  utc: boolean;
  allDay: boolean;
}

function splitDateValue(value: string, params: IcsParameter[] = []): DateValue | null {
  const match = DATE_VALUE.exec(value.trim());
  if (!match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  const allDayValue = params.some((param) => param.name === "VALUE" && param.values.includes("DATE"));
  if (match[4] === undefined) return { date, time: "", utc: false, allDay: true };
  if (allDayValue) return { date, time: "", utc: false, allDay: true };
  return { date, time: `${match[4]}:${match[5]}:${match[6]}`, utc: Boolean(match[7]), allDay: false };
}

function dateDigits(date: string): string {
  return date.replace(/-/g, "");
}

function composeDateValue(date: string, time: string, utc: boolean): string {
  if (!time) return dateDigits(date);
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!match) throw new Error("时间格式必须是 HH:mm");
  return `${dateDigits(date)}T${match[1]}${match[2]}${match[3] ?? "00"}${utc ? "Z" : ""}`;
}

function wallUtcOffset(date: string, time: string, zone: string): number {
  const target = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    Number(time.slice(0, 2)),
    Number(time.slice(3, 5)),
  );
  let guess = target;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const instant = new Date(guess);
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = new Map(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
    const wallDate = `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
    const wallTime = `${parts.get("hour")}:${parts.get("minute")}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(wallDate) || !/^\d{2}:\d{2}$/.test(wallTime)) break;
    const wallAsUtc = Date.UTC(
      Number(wallDate.slice(0, 4)),
      Number(wallDate.slice(5, 7)) - 1,
      Number(wallDate.slice(8, 10)),
      Number(wallTime.slice(0, 2)),
      Number(wallTime.slice(3, 5)),
    );
    const offset = wallAsUtc - guess;
    const next = target - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

function valueFor(date: string, time: string, template: IcsProperty | undefined, zone: string): string {
  const split = template ? splitDateValue(template.value, template.params) : null;
  if (!time) return composeDateValue(date, "", false);
  if (split?.utc) {
    const instant = new Date(wallUtcOffset(date, time, zone));
    const utc = `${instant.getUTCFullYear()}${String(instant.getUTCMonth() + 1).padStart(2, "0")}${String(instant.getUTCDate()).padStart(2, "0")}T${String(instant.getUTCHours()).padStart(2, "0")}${String(instant.getUTCMinutes()).padStart(2, "0")}${String(instant.getUTCSeconds()).padStart(2, "0")}Z`;
    return utc;
  }
  return composeDateValue(date, time, false);
}

function normalizedDateParams(params: IcsParameter[], time: string, template?: IcsProperty): IcsParameter[] {
  const filtered = params.filter((param) => param.name !== "VALUE" || time);
  if (!time) {
    const remaining = filtered.filter((param) => param.name !== "TZID");
    return [...remaining, { name: "VALUE", values: ["DATE"] }];
  }
  const keepsTimezone = filtered.some((param) => param.name === "TZID") || Boolean(template?.value.trim().endsWith("Z"));
  if (!keepsTimezone) return filtered;
  return filtered;
}

export function setComponentDate(component: IcsComponent, name: string, date: string, time: string, zone: string): void {
  const property = propertyOf(component, name);
  const template = property ?? (name !== "DTSTART" ? propertyOf(component, "DTSTART") : undefined);
  const value = valueFor(date, time, template, zone);
  if (property) {
    property.value = value;
    property.params = normalizedDateParams(property.params, time, property);
    property.raw = buildContentLine(name, value, property.params, property.group);
    return;
  }
  const tzid = time && template ? firstParam(template, "TZID") : undefined;
  const params: IcsParameter[] = time ? (tzid ? [{ name: "TZID", values: [tzid] }] : []) : [{ name: "VALUE", values: ["DATE"] }];
  component.properties.push({ name, params, value, raw: buildContentLine(name, value, params) });
}

function setRawDateProperty(component: IcsComponent, name: string, value: string, params: IcsParameter[]): void {
  const property = propertyOf(component, name);
  if (property) {
    property.value = value;
    property.params = params;
    property.raw = buildContentLine(name, value, params, property.group);
    return;
  }
  component.properties.push({ name, params, value, raw: buildContentLine(name, value, params) });
}

export function shiftIcsValue(value: string, days: number): string {
  const match = DATE_VALUE.exec(value.trim());
  if (!match || days === 0) return value;
  const date = addDaysIso(`${match[1]}-${match[2]}-${match[3]}`, days);
  return `${dateDigits(date)}${match[4] === undefined ? "" : `T${match[4]}${match[5]}${match[6]}${match[7] ?? ""}`}`;
}

function shiftProperty(component: IcsComponent, name: string, days: number): boolean {
  let changed = false;
  for (const property of component.properties) {
    if (property.name !== name) continue;
    const tokens = property.value.split(",");
    property.value = tokens.map((token) => shiftIcsValue(token, days)).join(",");
    property.raw = buildContentLine(name, property.value, property.params, property.group);
    changed = true;
  }
  return changed;
}

interface RruleShift {
  value: string;
  unsafe: string[];
}

export function shiftRrule(value: string, days: number): RruleShift {
  const unsafe: string[] = [];
  if (days === 0 || !value) return { value, unsafe };
  const offset = ((days % 7) + 7) % 7;
  const weekdays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const frequency = value
    .split(";")
    .map((part) => part.split("="))
    .find(([key]) => key?.toUpperCase() === "FREQ")?.[1]
    ?.toUpperCase();
  const weekdayFilterIsSafe = frequency === "WEEKLY" || frequency === "DAILY";
  const tokens = value.split(";").map((part) => {
    const [rawKey, rawValue] = part.split("=");
    if (!rawKey || rawValue === undefined) return part;
    const key = rawKey.toUpperCase();
    if (key === "UNTIL") return `UNTIL=${shiftIcsValue(rawValue, days)}`;
    if (key === "BYDAY" && days !== 0) {
      if (!weekdayFilterIsSafe) {
        unsafe.push(`BYDAY (${frequency ?? "UNKNOWN"})`);
        return part;
      }
      if (offset === 0) return part;
      return `BYDAY=${rawValue
        .split(",")
        .map((token) => {
          const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token.trim().toUpperCase());
          if (!match) {
            unsafe.push(`BYDAY=${token}`);
            return token;
          }
          const index = weekdays.indexOf(match[2]!);
          return `${match[1] ?? ""}${weekdays[(index + offset) % 7]}`;
        })
        .join(",")}`;
    }
    if ((key === "BYMONTHDAY" || key === "BYMONTH" || key === "BYYEARDAY" || key === "BYWEEKNO" || key === "BYSETPOS") && days !== 0) {
      unsafe.push(key);
    }
    return part;
  });
  return { value: tokens.join(";"), unsafe };
}

function componentDuration(start: DateValue, end: DateValue): number | null {
  if (!start.time || !end.time) return null;
  const startMinutes = toMinutes(start.time.slice(0, 5));
  const endMinutes = toMinutes(end.time.slice(0, 5));
  if (startMinutes === null || endMinutes === null) return null;
  const duration = endMinutes - startMinutes + daysBetween(start.date, end.date) * 1440;
  return duration > 0 ? duration : null;
}

function shiftSeriesComponent(component: IcsComponent, days: number, zone: string, startTime?: string, endTime?: string): string[] {
  const unsafe: string[] = [];
  const start = propertyOf(component, "DTSTART");
  const parsedStart = start ? splitDateValue(start.value, start.params) : null;
  if (parsedStart && days !== 0) {
    const nextDate = addDaysIso(parsedStart.date, days);
    const nextTime = startTime ?? parsedStart.time;
    setComponentDate(component, "DTSTART", nextDate, nextTime, zone);
    const end = propertyOf(component, "DTEND");
    const parsedEnd = end ? splitDateValue(end.value, end.params) : null;
    if (parsedEnd && endTime !== undefined) {
      setComponentDate(component, "DTEND", addDaysIso(parsedEnd.date, days), endTime, zone);
    } else if (parsedEnd && startTime !== undefined) {
      const duration = componentDuration(parsedStart, parsedEnd);
      if (duration !== null) {
        const shiftedEnd = addMinutes(nextDate, nextTime, duration);
        setComponentDate(component, "DTEND", shiftedEnd.date, shiftedEnd.time, zone);
      } else {
        setComponentDate(component, "DTEND", addDaysIso(parsedEnd.date, days), parsedEnd.time, zone);
      }
    } else if (parsedEnd) {
      setComponentDate(component, "DTEND", addDaysIso(parsedEnd.date, days), parsedEnd.time, zone);
    } else if (endTime) {
      setComponentDate(component, "DTEND", nextDate, endTime, zone);
    }
  } else if (parsedStart && (startTime !== undefined || endTime !== undefined)) {
    const nextTime = startTime ?? parsedStart.time;
    setComponentDate(component, "DTSTART", parsedStart.date, nextTime, zone);
    const end = propertyOf(component, "DTEND");
    const parsedEnd = end ? splitDateValue(end.value, end.params) : null;
    if (parsedEnd && endTime !== undefined) {
      setComponentDate(component, "DTEND", parsedEnd.date, endTime, zone);
    } else if (parsedEnd && startTime !== undefined) {
      const duration = componentDuration(parsedStart, parsedEnd);
      if (duration !== null) {
        const shiftedEnd = addMinutes(parsedStart.date, nextTime, duration);
        setComponentDate(component, "DTEND", shiftedEnd.date, shiftedEnd.time, zone);
      }
    }
  }
  if (days !== 0) {
    shiftProperty(component, "RECURRENCE-ID", days);
    shiftProperty(component, "RDATE", days);
    shiftProperty(component, "EXDATE", days);
    const rrule = propertyOf(component, "RRULE");
    if (rrule) {
      const shifted = shiftRrule(rrule.value, days);
      rrule.value = shifted.value;
      rrule.raw = buildContentLine("RRULE", rrule.value, rrule.params, rrule.group);
      unsafe.push(...shifted.unsafe);
    }
  }
  return unsafe;
}

function addDaysToDescription(component: IcsComponent, days: number): void {
  const property = propertyOf(component, "DESCRIPTION");
  if (!property) return;
  property.value = property.value.replace(/(日期[：:]\s*)(\d{4})(\d{2})(\d{2})/g, (_match, prefix: string, y: string, m: string, d: string) => {
    const next = addDaysIso(`${y}-${m}-${d}`, days);
    return `${prefix}${next.replace(/-/g, "")}`;
  }).replace(/(日期[：:]\s*)(\d{4}-\d{2}-\d{2})/g, (_match, prefix: string, date: string) => `${prefix}${addDaysIso(date, days)}`);
  property.raw = buildContentLine("DESCRIPTION", property.value, property.params, property.group);
}

function updateDescriptionDate(component: IcsComponent, date: string): void {
  const property = propertyOf(component, "DESCRIPTION");
  if (!property) return;
  const weekday = weekdayZh(weekdayOf(date));
  property.value = property.value.replace(
    /(日期[：:]\s*)\d{4}-?\d{2}-?\d{2}(?:（[^）]*）)?/g,
    `$1${date}（${weekday}）`,
  );
  property.raw = buildContentLine("DESCRIPTION", property.value, property.params, property.group);
}

function findMaster(source: CalendarSource, uid: string): IcsComponent | undefined {
  return source.calendar.components.find(
    (component) => component.name === "VEVENT" && rawValue(component, "UID").trim() === uid && !propertyOf(component, "RECURRENCE-ID"),
  );
}

function findExceptionByInstance(source: CalendarSource, uid: string, instanceDate: string): IcsComponent | undefined {
  return source.calendar.components.find((component) => {
    if (component.name !== "VEVENT" || rawValue(component, "UID").trim() !== uid) return false;
    const recurrence = propertyOf(component, "RECURRENCE-ID");
    const parsed = recurrence ? parseIcsDateTime(recurrence.value) : null;
    return Boolean(parsed && parsed.date === instanceDate);
  });
}

function recurrenceValue(template: IcsProperty, date: string): { value: string; params: IcsParameter[] } {
  const split = splitDateValue(template.value, template.params);
  if (!split) return { value: dateDigits(date), params: [{ name: "VALUE", values: ["DATE"] }] };
  if (split.allDay) return { value: dateDigits(date), params: [{ name: "VALUE", values: ["DATE"] }] };
  const params = template.params.filter((param) => param.name === "TZID");
  return { value: `${dateDigits(date)}T${split.time.replace(/:/g, "")}${split.utc ? "Z" : ""}`, params };
}

function addException(source: CalendarSource, master: IcsComponent, instanceDate: string): IcsComponent {
  const exception = structuredClone(master);
  exception.properties = exception.properties.filter((property) => !["RRULE", "RDATE", "EXDATE", "RECURRENCE-ID"].includes(property.name));
  const start = propertyOf(master, "DTSTART");
  if (!start) throw new Error("重复系列缺少 DTSTART，无法创建单次例外");
  const recurrence = recurrenceValue(start, instanceDate);
  exception.properties.push({
    name: "RECURRENCE-ID",
    params: recurrence.params,
    value: recurrence.value,
    raw: buildContentLine("RECURRENCE-ID", recurrence.value, recurrence.params),
  });
  const splitStart = splitDateValue(start.value, start.params);
  if (splitStart) {
    const delta = daysBetween(splitStart.date, instanceDate);
    setRawDateProperty(exception, "DTSTART", shiftIcsValue(start.value, delta), start.params);
    const end = propertyOf(master, "DTEND");
    if (end) setRawDateProperty(exception, "DTEND", shiftIcsValue(end.value, delta), end.params);
  }
  setRawPropertySafe(exception, "SEQUENCE", "0");
  const index = source.calendar.components.indexOf(master);
  source.calendar.components.splice(index >= 0 ? index + 1 : source.calendar.components.length, 0, exception);
  return exception;
}

function ensureException(source: CalendarSource, uid: string, instanceDate: string): { component: IcsComponent; created: boolean } {
  const existing = findExceptionByInstance(source, uid, instanceDate);
  if (existing) return { component: existing, created: false };
  const master = findMaster(source, uid);
  if (!master) throw new Error(`找不到重复系列 ${uid}`);
  return { component: addException(source, master, instanceDate), created: true };
}

export function materializeOccurrence(doc: CalendarDocument, sourceId: string, uid: string, instanceDate: string): IcsComponent {
  const source = doc.sources.find((candidate) => candidate.id === sourceId);
  if (!source) throw new Error("找不到事件所在的数据源");
  const { component } = ensureException(source, uid, instanceDate);
  refreshSourceStats(source);
  return component;
}

export function excludeOccurrence(doc: CalendarDocument, sourceId: string, uid: string, instanceDate: string, now = new Date()): boolean {
  const source = doc.sources.find((candidate) => candidate.id === sourceId);
  if (!source) return false;
  const master = findMaster(source, uid);
  const start = master ? propertyOf(master, "DTSTART") : undefined;
  if (!master || !start) return false;
  const { value, params } = recurrenceValue(start, instanceDate);
  const exists = master.properties.some(
    (property) => property.name === "EXDATE" && property.value.split(",").map((token) => token.trim()).includes(value),
  );
  if (exists) return false;
  master.properties.push({ name: "EXDATE", params, value, raw: buildContentLine("EXDATE", value, params) });
  bumpSequence(master, now);
  refreshSourceStats(source);
  return true;
}

function setRawPropertySafe(component: IcsComponent, name: string, value: string): void {
  const property = propertyOf(component, name);
  if (property) {
    property.value = value;
    property.raw = buildContentLine(name, value, property.params, property.group);
  } else {
    component.properties.push({ name, value, params: [], raw: buildContentLine(name, value) });
  }
}

function setKind(component: IcsComponent, kind: "rescheduled" | "changed" | "cancelled" | "makeup"): void {
  setRawPropertySafe(component, "X-TERICS-EVENT-KIND", kind.toUpperCase());
}

function removeStatus(component: IcsComponent): void {
  component.properties = component.properties.filter((property) => property.name !== "STATUS");
}

export function refreshSourceStats(source: CalendarSource): void {
  let events = 0;
  let todos = 0;
  let journals = 0;
  let timezones = 0;
  const visit = (component: IcsComponent): void => {
    if (component.name === "VEVENT") events += 1;
    else if (component.name === "VTODO") todos += 1;
    else if (component.name === "VJOURNAL") journals += 1;
    else if (component.name === "VTIMEZONE") timezones += 1;
    for (const child of component.components) visit(child);
  };
  visit(source.calendar);
  source.stats = { ...source.stats, events, todos, journals, timezones, components: events + todos + journals + timezones };
}

export interface TimeEditOptions {
  date?: string;
  shiftDays?: number;
  startTime?: string;
  endTime?: string;
  recomputePeriods?: boolean;
  scope?: "instances" | "series";
}

export type TimeEditEntry =
  | {
      mode: "instance";
      sourceId: string;
      uid: string;
      instanceDate: string;
      startDate: string;
      startTime: string;
      endDate: string;
      endTime: string;
      kind: "rescheduled" | "changed";
    }
  | {
      mode: "standalone";
      sourceId: string;
      uid: string;
      startDate: string;
      startTime: string;
      endDate: string;
      endTime: string;
      kind: "rescheduled" | "changed";
    }
  | {
      mode: "series";
      sourceId: string;
      uid: string;
      shiftDays: number;
      startTime?: string;
      endTime?: string;
    };

export interface TimeEditPlan {
  scope: "instances" | "series";
  entries: TimeEditEntry[];
  occurrenceKeys: string[];
  warnings: string[];
  blocked: string[];
}

function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  const [hours, mins] = time.split(":").map(Number);
  const base = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), hours ?? 0, mins ?? 0);
  const result = new Date(base + minutes * 60_000);
  const nextDate = `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, "0")}-${String(result.getUTCDate()).padStart(2, "0")}`;
  const nextTime = `${String(result.getUTCHours()).padStart(2, "0")}:${String(result.getUTCMinutes()).padStart(2, "0")}`;
  return { date: nextDate, time: nextTime };
}

function occurrenceDuration(occurrence: Occurrence): number {
  if (occurrence.start.time && occurrence.end?.time) {
    const start = toMinutes(occurrence.start.time);
    const end = toMinutes(occurrence.end.time);
    if (start !== null && end !== null) {
      const dayOffset = occurrence.end.date ? daysBetween(occurrence.start.date, occurrence.end.date) : 0;
      const duration = end - start + dayOffset * 1440;
      if (duration > 0) return duration;
    }
  }
  return 45;
}

export function planTimeEdit(
  doc: CalendarDocument,
  projection: ProjectionResult,
  occurrenceKeys: Iterable<string>,
  options: TimeEditOptions,
): TimeEditPlan {
  const scope = options.scope ?? "instances";
  const keys = [...occurrenceKeys];
  const wanted = new Set(keys);
  const selected = projection.occurrences.filter((occurrence) => wanted.has(occurrence.key));
  const shiftDays = options.shiftDays ?? 0;
  if (!Number.isInteger(shiftDays)) throw new Error("日期平移必须是整数天");
  if (!options.date && shiftDays === 0 && options.startTime === undefined && options.endTime === undefined && !options.recomputePeriods) {
    throw new Error("没有需要调整的时间");
  }
  const warnings: string[] = [];
  const blocked: string[] = [];
  const entries: TimeEditEntry[] = [];
  const seriesSeen = new Set<string>();

  for (const occurrence of selected) {
    if (occurrence.kind === "cancelled") {
      warnings.push(`已取消的事件「${occurrence.summary}」未调整`);
      continue;
    }
    if (occurrence.allDay && (options.startTime !== undefined || options.endTime !== undefined || options.recomputePeriods)) {
      blocked.push(`全天事件「${occurrence.summary}」不能改为节次时间`);
      continue;
    }
    let startTime = options.startTime ?? occurrence.start.time;
    let endTime = options.endTime ?? occurrence.end?.time ?? "";
    if (options.recomputePeriods) {
      const parsed = parsePeriodsFromDescription(occurrence.description);
      if (!parsed) {
        warnings.push(`「${occurrence.summary}」缺少可解析的节次，已跳过`);
        continue;
      }
      const range = periodRange(doc.settings, parsed.startPeriod, parsed.endPeriod);
      if (!range) {
        warnings.push(`「${occurrence.summary}」的节次不在当前作息制度中，已跳过`);
        continue;
      }
      startTime = range.start;
      endTime = range.end;
    }
    const startDate = options.date ?? addDaysIso(occurrence.start.date, shiftDays);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      blocked.push(`事件「${occurrence.summary}」缺少有效日期`);
      continue;
    }
    let endDate: string;
    if (!endTime) {
      endDate = occurrence.end?.date ? addDaysIso(occurrence.end.date, daysBetween(occurrence.start.date, startDate)) : startDate;
    } else if (options.startTime !== undefined && options.endTime === undefined && startTime !== occurrence.start.time) {
      const shifted = addMinutes(startDate, startTime, occurrenceDuration(occurrence));
      endDate = shifted.date;
      endTime = shifted.time;
    } else {
      const delta = daysBetween(occurrence.start.date, startDate);
      endDate = occurrence.end?.date ? addDaysIso(occurrence.end.date, delta) : startDate;
      if (endTime < startTime && endDate === startDate) endDate = addDaysIso(startDate, 1);
    }
    if (startTime && toMinutes(startTime) === null) {
      blocked.push(`事件「${occurrence.summary}」的开始时间无效`);
      continue;
    }
    if (endTime && toMinutes(endTime) === null) {
      blocked.push(`事件「${occurrence.summary}」的结束时间无效`);
      continue;
    }
    const kind = startDate !== occurrence.start.date || startTime !== occurrence.start.time ? "rescheduled" : "changed";

    if (scope === "series" && occurrence.recurring && occurrence.uid) {
      const key = `${occurrence.sourceId}\u001f${occurrence.uid}`;
      if (seriesSeen.has(key)) continue;
      seriesSeen.add(key);
      const source = doc.sources.find((entry) => entry.id === occurrence.sourceId);
      const master = source ? findMaster(source, occurrence.uid) : undefined;
      if (!master) {
        blocked.push(`找不到「${occurrence.summary}」所属的重复系列`);
        continue;
      }
      const rrule = propertyOf(master, "RRULE");
      let seriesUnsafe = false;
      if (rrule && shiftDays !== 0) {
        const shifted = shiftRrule(rrule.value, shiftDays);
        if (shifted.unsafe.length > 0) {
          blocked.push(`「${occurrence.summary}」的重复规则 ${[...new Set(shifted.unsafe)].join("、")} 不支持整体日期平移，请改为单次调课`);
          seriesUnsafe = true;
        }
        for (const property of master.properties) {
          if (property.name !== "RDATE" && property.name !== "EXDATE") continue;
          if (property.value.includes("/")) {
            blocked.push(`「${occurrence.summary}」的 RDATE / EXDATE 周期值不支持整体平移`);
            seriesUnsafe = true;
            break;
          }
        }
      }
      if (seriesUnsafe) continue;
      entries.push({
        mode: "series",
        sourceId: occurrence.sourceId,
        uid: occurrence.uid,
        shiftDays,
        ...(options.startTime !== undefined || options.recomputePeriods ? { startTime } : {}),
        ...(options.endTime !== undefined || options.recomputePeriods ? { endTime } : {}),
      });
      continue;
    }

    if (occurrence.recurring && occurrence.instanceDate) {
      entries.push({
        mode: "instance",
        sourceId: occurrence.sourceId,
        uid: occurrence.uid,
        instanceDate: occurrence.instanceDate,
        startDate,
        startTime,
        endDate,
        endTime,
        kind,
      });
      continue;
    }
    entries.push({
      mode: "standalone",
      sourceId: occurrence.sourceId,
      uid: occurrence.uid,
      startDate,
      startTime,
      endDate,
      endTime,
      kind,
    });
  }

  if (selected.length > 0 && entries.length === 0 && warnings.length > 0 && blocked.length === 0) {
    warnings.push("没有可调整的事件");
  }
  return { scope, entries, occurrenceKeys: keys, warnings, blocked };
}

export function applyTimeEdit(doc: CalendarDocument, plan: TimeEditPlan, now = new Date()): number {
  if (plan.blocked.length > 0) throw new Error(plan.blocked[0]!);
  let changed = 0;
  for (const entry of plan.entries) {
    const source = doc.sources.find((candidate) => candidate.id === entry.sourceId);
    if (!source) continue;
    if (entry.mode === "series") {
      const master = findMaster(source, entry.uid);
      if (!master) throw new Error(`找不到重复系列 ${entry.uid}，调整已取消`);
      const targets = [master, ...source.calendar.components.filter((component) => component.name === "VEVENT" && rawValue(component, "UID").trim() === entry.uid && propertyOf(component, "RECURRENCE-ID"))];
      for (const component of targets) {
        shiftSeriesComponent(component, entry.shiftDays, doc.settings.timezone, entry.startTime, entry.endTime);
        if (entry.shiftDays !== 0) addDaysToDescription(component, entry.shiftDays);
        const start = propertyOf(component, "DTSTART");
        const parsed = start ? parseIcsDateTime(start.value) : null;
        if (parsed && entry.startTime !== undefined) updateDescriptionDate(component, parsed.date);
        bumpSequence(component, now);
        changed += 1;
      }
      continue;
    }
    let component: IcsComponent | undefined;
    if (entry.mode === "instance") {
      const ensured = ensureException(source, entry.uid, entry.instanceDate);
      component = ensured.component;
    } else {
      component = source.calendar.components.find(
        (candidate) => candidate.name === "VEVENT" && rawValue(candidate, "UID").trim() === entry.uid && !propertyOf(candidate, "RECURRENCE-ID"),
      );
    }
    if (!component) throw new Error(`找不到事件 ${entry.uid}，调整已取消`);
    setComponentDate(component, "DTSTART", entry.startDate, entry.startTime, doc.settings.timezone);
    if (entry.endTime || propertyOf(component, "DTEND")) setComponentDate(component, "DTEND", entry.endDate, entry.endTime, doc.settings.timezone);
    setKind(component, entry.kind);
    removeStatus(component);
    updateDescriptionDate(component, entry.startDate);
    bumpSequence(component, now);
    changed += 1;
    refreshSourceStats(source);
  }
  return changed;
}

export interface CancelPlan {
  entries: Array<{ sourceId: string; uid: string; instanceDate?: string }>;
  occurrenceKeys: string[];
  warnings: string[];
  blocked: string[];
}

export function planCancel(_doc: CalendarDocument, projection: ProjectionResult, occurrenceKeys: Iterable<string>): CancelPlan {
  const keys = [...occurrenceKeys];
  const wanted = new Set(keys);
  const selected = projection.occurrences.filter((occurrence) => wanted.has(occurrence.key));
  const warnings: string[] = [];
  const blocked: string[] = [];
  const entries: CancelPlan["entries"] = [];
  for (const occurrence of selected) {
    if (occurrence.kind === "cancelled") {
      warnings.push(`「${occurrence.summary}」已经是取消状态`);
      continue;
    }
    if (occurrence.recurring && !occurrence.instanceDate) {
      blocked.push(`「${occurrence.summary}」缺少可识别的系列实例日期，无法单次取消`);
      continue;
    }
    entries.push({
      sourceId: occurrence.sourceId,
      uid: occurrence.uid,
      ...(occurrence.recurring && occurrence.instanceDate ? { instanceDate: occurrence.instanceDate } : {}),
    });
  }
  if (entries.length === 0 && warnings.length === 0 && blocked.length === 0) blocked.push("没有可取消的事件");
  return { entries, occurrenceKeys: keys, warnings, blocked };
}

export function applyCancel(doc: CalendarDocument, plan: CancelPlan, now = new Date()): number {
  if (plan.blocked.length > 0) throw new Error(plan.blocked[0]!);
  let changed = 0;
  for (const entry of plan.entries) {
    const source = doc.sources.find((candidate) => candidate.id === entry.sourceId);
    if (!source) continue;
    const component = entry.instanceDate
      ? ensureException(source, entry.uid, entry.instanceDate).component
      : source.calendar.components.find(
          (candidate) => candidate.name === "VEVENT" && rawValue(candidate, "UID").trim() === entry.uid && !propertyOf(candidate, "RECURRENCE-ID"),
        );
    if (!component) throw new Error(`找不到事件 ${entry.uid}，取消已中止`);
    setRawPropertySafe(component, "STATUS", "CANCELLED");
    setKind(component, "cancelled");
    bumpSequence(component, now);
    refreshSourceStats(source);
    changed += 1;
  }
  return changed;
}

export interface MakeupPlan {
  sourceId: string;
  uid: string;
  instanceDate?: string;
  date: string;
  startTime: string;
  endTime: string;
  warnings: string[];
  blocked: string[];
}

export function planMakeup(
  projection: ProjectionResult,
  occurrenceKey: string,
  options: { date: string; startTime?: string; endTime?: string },
): MakeupPlan {
  const occurrence = projection.occurrences.find((candidate) => candidate.key === occurrenceKey);
  const blocked: string[] = [];
  const warnings: string[] = [];
  if (!occurrence) return { sourceId: "", uid: "", date: options.date, startTime: "", endTime: "", warnings, blocked: ["找不到要补课的事件"] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.date)) blocked.push("补课日期无效");
  const startTime = options.startTime ?? occurrence.start.time;
  const endTime = options.endTime ?? occurrence.end?.time ?? "";
  if (startTime && toMinutes(startTime) === null) blocked.push("补课开始时间无效");
  if (endTime && toMinutes(endTime) === null) blocked.push("补课结束时间无效");
  if (!startTime && endTime) blocked.push("全天补课不能设置结束时间");
  return {
    sourceId: occurrence.sourceId,
    uid: occurrence.uid,
    ...(occurrence.recurring && occurrence.instanceDate ? { instanceDate: occurrence.instanceDate } : {}),
    date: options.date,
    startTime,
    endTime,
    warnings,
    blocked,
  };
}

let makeupUidCounter = 0;

function newMakeupUid(): string {
  const webCrypto = typeof crypto !== "undefined" ? (crypto as Crypto & { randomUUID?: () => string }) : undefined;
  if (webCrypto) {
    if (typeof webCrypto.randomUUID === "function") return `terics-makeup-${webCrypto.randomUUID()}@terics.local`;
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `terics-makeup-${token}@terics.local`;
  }
  makeupUidCounter += 1;
  return `terics-makeup-${Date.now().toString(36)}-${makeupUidCounter.toString(36)}@terics.local`;
}

export function applyMakeup(doc: CalendarDocument, plan: MakeupPlan, now = new Date()): string {
  if (plan.blocked.length > 0) throw new Error(plan.blocked[0]!);
  const source = doc.sources.find((candidate) => candidate.id === plan.sourceId);
  if (!source) throw new Error("找不到补课事件的数据源");
  let base = plan.instanceDate ? findExceptionByInstance(source, plan.uid, plan.instanceDate) : undefined;
  base ??= findMaster(source, plan.uid);
  if (!base) throw new Error("找不到补课事件的原事件");
  const component = structuredClone(base);
  component.properties = component.properties.filter(
    (property) => !["UID", "RECURRENCE-ID", "RRULE", "RDATE", "EXDATE", "STATUS", "SEQUENCE", "DTSTAMP", "X-TERICS-EVENT-KIND", "X-TERICS-MAKEUP-FOR"].includes(property.name),
  );
  const uid = newMakeupUid();
  component.properties.unshift({ name: "UID", params: [], value: uid, raw: buildContentLine("UID", uid) });
  setComponentDate(component, "DTSTART", plan.date, plan.startTime, doc.settings.timezone);
  if (plan.endTime) setComponentDate(component, "DTEND", plan.date, plan.endTime, doc.settings.timezone);
  else component.properties = component.properties.filter((property) => property.name !== "DTEND" && property.name !== "DURATION");
  setRawPropertySafe(component, "STATUS", "CONFIRMED");
  setKind(component, "makeup");
  setRawPropertySafe(component, "X-TERICS-MAKEUP-FOR", plan.uid);
  setRawPropertySafe(component, "SEQUENCE", "0");
  updateDescriptionDate(component, plan.date);
  bumpSequence(component, now);
  source.calendar.components.push(component);
  refreshSourceStats(source);
  return uid;
}

export interface SemesterMigrationPlan {
  newStart: string;
  shiftDays: number;
  eventCount: number;
  warnings: string[];
  blocked: string[];
}

export function planSemesterMigration(doc: CalendarDocument, newStart: string): SemesterMigrationPlan {
  const blocked: string[] = [];
  const warnings: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newStart)) blocked.push("新学期开始日期无效");
  let normalized = newStart;
  try {
    normalized = mondayOfIso(newStart);
  } catch {
    blocked.push("新学期开始日期无效");
  }
  const shiftDays = blocked.length === 0 ? daysBetween(mondayOfIso(doc.settings.semesterStart), normalized) : 0;
  let eventCount = 0;
  for (const source of doc.sources) {
    for (const component of source.calendar.components) {
      if (component.name !== "VEVENT") continue;
      eventCount += 1;
      const label = rawValue(component, "UID") || textValue(component, "SUMMARY") || "(无 UID)";
      const start = propertyOf(component, "DTSTART");
      if (!start || !parseIcsDateTime(start.value)) warnings.push(`事件 ${label} 缺少有效 DTSTART，日期未平移`);
      const rrule = propertyOf(component, "RRULE");
      if (rrule && shiftDays !== 0) {
        const shifted = shiftRrule(rrule.value, shiftDays);
        if (shifted.unsafe.length > 0) blocked.push(`事件 ${label} 的重复规则 ${[...new Set(shifted.unsafe)].join("、")} 不支持学期迁移`);
      }
      for (const property of component.properties) {
        if ((property.name === "RDATE" || property.name === "EXDATE") && property.value.includes("/")) {
          blocked.push(`事件 ${label} 的 ${property.name} 周期值不支持学期迁移`);
        }
      }
    }
  }
  if (shiftDays === 0) warnings.push("新学期开始日期与当前一致，事件日期不变");
  return { newStart: normalized, shiftDays, eventCount, warnings, blocked };
}

export function applySemesterMigration(doc: CalendarDocument, plan: SemesterMigrationPlan, now = new Date()): number {
  if (plan.blocked.length > 0) throw new Error(plan.blocked[0]!);
  if (plan.shiftDays !== 0) {
    for (const source of doc.sources) {
      for (const component of source.calendar.components) {
        if (component.name !== "VEVENT") continue;
        const unsafe = shiftSeriesComponent(component, plan.shiftDays, doc.settings.timezone);
        if (unsafe.length > 0) throw new Error(`事件 ${rawValue(component, "UID")} 的重复规则不支持学期迁移`);
        addDaysToDescription(component, plan.shiftDays);
        bumpSequence(component, now);
      }
      refreshSourceStats(source);
    }
  }
  doc.settings = { ...doc.settings, semesterStart: plan.newStart };
  doc.revision += 1;
  return plan.eventCount;
}

export function restoreSourceOriginal(doc: CalendarDocument, sourceId: string): number {
  const source = doc.sources.find((candidate) => candidate.id === sourceId);
  if (!source) throw new Error("找不到要恢复的数据源");
  if (!source.originalText.trim()) throw new Error("该数据源没有可恢复的原始文本");
  const parsed = parseIcsCalendar(source.originalText);
  source.calendar = parsed.calendar;
  source.warnings = [...parsed.warnings, "已从导入原始文本恢复，未保留之后的本地编辑"];
  source.stats = parsed.stats;
  doc.revision += 1;
  return parsed.stats.events;
}
