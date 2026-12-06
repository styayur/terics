import { addDaysIso, parseIsoDate } from "../core/dates";
import { buildContentLine, escapeTextValue, unescapeTextValue } from "./content";
import type { IcsComponent, IcsProperty, OccurrenceStart } from "./types";

export interface ParsedDateTime {
  date: string;
  time: string;
  allDay: boolean;
  utc: boolean;
}

const DATE_TIME_PATTERN = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;

export function parseIcsDateTime(value: string): ParsedDateTime | null {
  const match = DATE_TIME_PATTERN.exec(value.trim());
  if (!match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  try {
    parseIsoDate(date);
  } catch {
    return null;
  }
  if (match[4] === undefined) return { date, time: "", allDay: true, utc: false };
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const seconds = Number(match[6]);
  if (hours > 23 || minutes > 59 || seconds > 60) return null;
  return {
    date,
    time: `${match[4]}:${match[5]}`,
    allDay: false,
    utc: Boolean(match[7]),
  };
}

export function firstParam(property: IcsProperty, name: string): string | undefined {
  return property.params.find((param) => param.name === name)?.values[0];
}

export function propertyOf(component: IcsComponent, name: string): IcsProperty | undefined {
  return component.properties.find((property) => property.name === name);
}

export function textValue(component: IcsComponent, name: string): string {
  const property = propertyOf(component, name);
  return property ? unescapeTextValue(property.value) : "";
}

export function rawValue(component: IcsComponent, name: string): string {
  return propertyOf(component, name)?.value ?? "";
}

export function setTextProperty(component: IcsComponent, name: string, value: string, params: IcsProperty["params"] = []): void {
  const property = propertyOf(component, name);
  const line = buildContentLine(name, escapeTextValue(value), params);
  if (property) {
    property.value = escapeTextValue(value);
    property.params = params;
    property.raw = line;
  } else {
    component.properties.push({ name: name.toUpperCase(), params, value: escapeTextValue(value), raw: line });
  }
}

export function setRawProperty(component: IcsComponent, name: string, value: string, params: IcsProperty["params"] = []): void {
  const property = propertyOf(component, name);
  const line = buildContentLine(name, value, params);
  if (property) {
    property.value = value;
    property.params = params;
    property.raw = line;
  } else {
    component.properties.push({ name: name.toUpperCase(), params, value, raw: line });
  }
}

export function removeProperty(component: IcsComponent, name: string): void {
  component.properties = component.properties.filter((property) => property.name !== name);
}

export function bumpSequence(component: IcsComponent, now: Date): void {
  const sequence = propertyOf(component, "SEQUENCE");
  if (sequence) {
    const current = Number(sequence.value);
    const next = Number.isFinite(current) ? current + 1 : 0;
    setRawProperty(component, "SEQUENCE", String(next));
  } else {
    setRawProperty(component, "SEQUENCE", "0");
  }
  const stamp = `${now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`;
  setRawProperty(component, "DTSTAMP", stamp);
}

export function wallInZone(date: string, time: string, zone: string): { date: string; time: string } {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  if (!year || !month || !day || Number.isNaN(hours) || Number.isNaN(minutes)) return { date, time };
  const instant = Date.UTC(year, month - 1, day, hours, minutes);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(new Date(instant));
  const values = new Map(parts.map((part) => [part.type, part.value]));
  const zonedDate = `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
  const zonedTime = `${values.get("hour")}:${values.get("minute")}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(zonedDate) || !/^\d{2}:\d{2}$/.test(zonedTime)) return { date, time };
  return { date: zonedDate, time: zonedTime };
}

export function occurrenceStart(
  property: IcsProperty | undefined,
  displayTimezone: string,
): OccurrenceStart {
  if (!property) return { date: "", time: "", utc: false, allDay: true, sortKey: "" };
  const parsed = parseIcsDateTime(property.value);
  const tzid = firstParam(property, "TZID");
  if (!parsed) {
    return { date: "", time: "", tzid, utc: false, allDay: true, sortKey: "" };
  }
  if (parsed.allDay) {
    return { date: parsed.date, time: "", tzid, utc: false, allDay: true, sortKey: `${parsed.date}T00:00` };
  }
  if (parsed.utc) {
    const zoned = wallInZone(parsed.date, parsed.time, displayTimezone);
    return { date: zoned.date, time: zoned.time, utc: true, allDay: false, sortKey: `${zoned.date}T${zoned.time}` };
  }
  return { date: parsed.date, time: parsed.time, tzid, utc: false, allDay: false, sortKey: `${parsed.date}T${parsed.time}` };
}

const DURATION_PATTERN = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

export function durationMinutes(value: string): number | null {
  const match = DURATION_PATTERN.exec(value.trim());
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const weeks = Number(match[2] ?? 0);
  const days = Number(match[3] ?? 0);
  const hours = Number(match[4] ?? 0);
  const minutes = Number(match[5] ?? 0);
  const seconds = Number(match[6] ?? 0);
  const total = weeks * 7 * 24 * 60 + days * 24 * 60 + hours * 60 + minutes + seconds / 60;
  return sign * total;
}

export function endOfOccurrence(
  start: OccurrenceStart,
  endProperty: IcsProperty | undefined,
  durationProperty: IcsProperty | undefined,
  displayTimezone: string,
): OccurrenceStart | undefined {
  if (endProperty) {
    const end = occurrenceStart(endProperty, displayTimezone);
    return end.date ? end : undefined;
  }
  if (durationProperty) {
    const minutes = durationMinutes(durationProperty.value);
    if (minutes === null || minutes < 0) return undefined;
    const startParsed = parseIcsDateTime(start.date.replace(/-/g, "") + (start.time ? `T${start.time.replace(":", "")}00` : ""));
    if (!startParsed) return undefined;
    const base = Date.UTC(
      Number(start.date.slice(0, 4)),
      Number(start.date.slice(5, 7)) - 1,
      Number(start.date.slice(8, 10)),
      start.time ? Number(start.time.slice(0, 2)) : 0,
      start.time ? Number(start.time.slice(3, 5)) : 0,
    );
    const endInstant = base + minutes * 60_000;
    const endDate = new Date(endInstant);
    const date = `${endDate.getUTCFullYear()}-${String(endDate.getUTCMonth() + 1).padStart(2, "0")}-${String(endDate.getUTCDate()).padStart(2, "0")}`;
    const time = start.allDay ? "" : `${String(endDate.getUTCHours()).padStart(2, "0")}:${String(endDate.getUTCMinutes()).padStart(2, "0")}`;
    return { date, time, utc: false, allDay: start.allDay, sortKey: `${date}T${time || "00:00"}` };
  }
  return undefined;
}

export function addDaysToDate(date: string, days: number): string {
  return addDaysIso(date, days);
}

export function weekdayOf(date: string): number {
  const day = parseIsoDate(date).getUTCDay();
  return day === 0 ? 7 : day;
}

export function compareWall(left: { date: string; time: string }, right: { date: string; time: string }): number {
  return left.date.localeCompare(right.date) || left.time.localeCompare(right.time);
}

export function eventUid(component: IcsComponent): string {
  return rawValue(component, "UID").trim();
}

export function recurrenceIdOf(component: IcsComponent): string | undefined {
  const property = propertyOf(component, "RECURRENCE-ID");
  return property ? property.value.trim() : undefined;
}

export function instanceKey(sourceId: string, uid: string, instance: string): string {
  return `${sourceId}\u001f${uid}\u001f${instance}`;
}
