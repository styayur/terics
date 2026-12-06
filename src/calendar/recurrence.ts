import { daysBetween, parseIsoDate } from "../core/dates";
import { parseIcsDateTime, weekdayOf, type ParsedDateTime } from "./values";
import { SERIES_MAX_OCCURRENCES } from "./types";

export interface RecurrenceInput {
  start: ParsedDateTime;
  rrule?: string;
  rdates: string[];
  exdates: string[];
  rangeStart: string;
  rangeEnd: string;
}

export interface RecurrenceExpansion {
  dates: string[];
  unsupported: string[];
  truncated: boolean;
}

interface Rule {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count?: number;
  until?: string;
  byDay: Array<{ weekday: number; ordinal: number }>;
  byMonthDay: number[];
  byMonth: number[];
  weekStart: number;
}

const WEEKDAYS: Record<string, number> = { SU: 7, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const SUPPORTED_KEYS = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "WKST"]);
const MAX_SCAN_DAYS = 366 * 6;

export function parseRrule(value: string): { rule?: Rule; unsupported: string[] } {
  const unsupported: string[] = [];
  const fields = new Map<string, string>();
  for (const part of value.split(";")) {
    if (!part) continue;
    const [rawKey, rawValue] = part.split("=");
    if (!rawKey || rawValue === undefined) continue;
    const key = rawKey.trim().toUpperCase();
    fields.set(key, rawValue.trim().toUpperCase());
    if (!SUPPORTED_KEYS.has(key)) unsupported.push(key);
  }
  const freq = fields.get("FREQ");
  if (!freq || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) {
    if (freq) unsupported.push(`FREQ=${freq}`);
    return { unsupported };
  }
  const interval = Math.max(1, Number(fields.get("INTERVAL") ?? 1) || 1);
  const countValue = fields.get("COUNT");
  const count = countValue !== undefined ? Number(countValue) : undefined;
  if (countValue !== undefined && (!Number.isInteger(count) || (count ?? 0) < 0)) {
    unsupported.push("COUNT");
  }
  const untilValue = fields.get("UNTIL");
  const until = untilValue ? parseIcsDateTime(untilValue)?.date : undefined;
  if (untilValue && !until) unsupported.push("UNTIL");
  const byDay: Array<{ weekday: number; ordinal: number }> = [];
  const byDayRaw = fields.get("BYDAY");
  if (byDayRaw) {
    for (const token of byDayRaw.split(",")) {
      const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token.trim());
      if (!match) {
        unsupported.push(`BYDAY=${token}`);
        continue;
      }
      const ordinal = match[1] ? Number(match[1]) : 0;
      if (match[1] && Math.abs(ordinal) > 5) unsupported.push(`BYDAY=${token}`);
      if (freq === "WEEKLY" && ordinal !== 0) {
        unsupported.push(`BYDAY=${token}`);
        continue;
      }
      byDay.push({ weekday: WEEKDAYS[match[2]!]!, ordinal });
    }
  }
  if (freq === "WEEKLY" && unsupported.some((entry) => entry.startsWith("BYDAY=") && /[+-]?\d/.test(entry))) {
    return { unsupported };
  }
  const weekStartRaw = fields.get("WKST");
  let weekStart = WEEKDAYS.MO!;
  if (weekStartRaw !== undefined) {
    const parsedWeekStart = WEEKDAYS[weekStartRaw];
    if (parsedWeekStart === undefined) unsupported.push(`WKST=${weekStartRaw}`);
    else weekStart = parsedWeekStart;
  }
  const byMonthDay = (fields.get("BYMONTHDAY") ?? "")
    .split(",")
    .filter(Boolean)
    .map(Number)
    .filter((day) => Number.isInteger(day) && day !== 0 && Math.abs(day) <= 31);
  const byMonth = (fields.get("BYMONTH") ?? "")
    .split(",")
    .filter(Boolean)
    .map(Number)
    .filter((month) => Number.isInteger(month) && month >= 1 && month <= 12);
  return {
    rule: {
      freq: freq as Rule["freq"],
      interval,
      count: Number.isInteger(count) && (count ?? 0) >= 0 ? count : undefined,
      until,
      byDay,
      byMonthDay,
      byMonth,
      weekStart,
    },
    unsupported,
  };
}

function weekdayOrdinalMatch(rule: Rule, day: string): boolean {
  if (rule.byDay.length === 0) return true;
  const weekday = weekdayOf(day);
  const candidates = rule.byDay.filter((entry) => entry.weekday === weekday);
  if (candidates.length === 0) return false;
  if (candidates.some((entry) => entry.ordinal === 0)) return true;
  const date = parseIsoDate(day);
  const dayOfMonth = date.getUTCDate();
  const positive = Math.ceil(dayOfMonth / 7);
  const daysInMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  const negative = -Math.ceil((daysInMonth - dayOfMonth + 1) / 7);
  return candidates.some((entry) => entry.ordinal === positive || entry.ordinal === negative);
}

function matchesRule(rule: Rule, start: ParsedDateTime, day: string): boolean {
  const offset = daysBetween(start.date, day);
  if (offset < 0) return false;
  const startWeekday = weekdayOf(start.date);
  const date = parseIsoDate(day);
  const startDate = parseIsoDate(start.date);
  switch (rule.freq) {
    case "DAILY":
      return offset % rule.interval === 0;
    case "WEEKLY": {
      const startWeekdayOffset = (((startWeekday - rule.weekStart) % 7) + 7) % 7;
      const weekOffset = Math.floor((offset + startWeekdayOffset) / 7);
      if (weekOffset % rule.interval !== 0) return false;
      return rule.byDay.length
        ? rule.byDay.some((entry) => entry.weekday === weekdayOf(day))
        : weekdayOf(day) === startWeekday;
    }
    case "MONTHLY": {
      const monthOffset =
        (date.getUTCFullYear() - startDate.getUTCFullYear()) * 12 + (date.getUTCMonth() - startDate.getUTCMonth());
      if (monthOffset < 0 || monthOffset % rule.interval !== 0) return false;
      const dayOfMonth = date.getUTCDate();
      const startDay = startDate.getUTCDate();
      const dayMatch = rule.byMonthDay.length
        ? rule.byMonthDay.some((value) => (value > 0 ? value === dayOfMonth : 32 + value === dayOfMonth))
        : rule.byDay.length > 0
          ? true
          : dayOfMonth === startDay;
      const weekdayMatch = weekdayOrdinalMatch(rule, day);
      return dayMatch && weekdayMatch;
    }
    case "YEARLY": {
      const yearOffset = date.getUTCFullYear() - startDate.getUTCFullYear();
      if (yearOffset < 0 || yearOffset % rule.interval !== 0) return false;
      const month = date.getUTCMonth() + 1;
      const dayOfMonth = date.getUTCDate();
      const monthMatch = rule.byMonth.length ? rule.byMonth.includes(month) : month === startDate.getUTCMonth() + 1;
      const startDay = startDate.getUTCDate();
      const dayMatch = rule.byMonthDay.length
        ? rule.byMonthDay.some((value) => (value > 0 ? value === dayOfMonth : 32 + value === dayOfMonth))
        : rule.byDay.length > 0
          ? true
          : dayOfMonth === startDay;
      const weekdayMatch = weekdayOrdinalMatch(rule, day);
      return monthMatch && dayMatch && weekdayMatch;
    }
    default:
      return false;
  }
}

function parseDateList(values: string[]): string[] {
  const dates: string[] = [];
  for (const value of values) {
    for (const token of value.split(",")) {
      const part = token.split("/")[0]?.trim() ?? "";
      if (!part) continue;
      const parsed = parseIcsDateTime(part);
      if (parsed) dates.push(parsed.date);
    }
  }
  return dates;
}

export function expandRecurrence(input: RecurrenceInput): RecurrenceExpansion {
  const excluded = new Set(parseDateList(input.exdates));
  const extraDates = parseDateList(input.rdates).filter((date) => !excluded.has(date));
  const result: RecurrenceExpansion = { dates: [], unsupported: [], truncated: false };
  const push = (date: string): void => {
    if (date < input.rangeStart || date > input.rangeEnd) return;
    if (excluded.has(date)) return;
    if (!result.dates.includes(date)) result.dates.push(date);
  };

  if (!input.rrule) {
    push(input.start.date);
    for (const date of extraDates) push(date);
    result.dates.sort();
    return result;
  }

  const { rule, unsupported } = parseRrule(input.rrule);
  result.unsupported = unsupported;
  if (!rule) {
    push(input.start.date);
    for (const date of extraDates) push(date);
    result.dates.sort();
    return result;
  }

  const scanEnd = input.rangeEnd;
  let cursor = input.start.date;
  let matched = 0;
  let scanned = 0;
  const effectiveCount = rule.count ?? Number.POSITIVE_INFINITY;
  while (cursor <= scanEnd && scanned < MAX_SCAN_DAYS) {
    if (rule.until && cursor > rule.until) break;
    if (matched >= effectiveCount) break;
    if (matchesRule(rule, input.start, cursor)) {
      matched += 1;
      if (matched <= effectiveCount) push(cursor);
      if (result.dates.length >= SERIES_MAX_OCCURRENCES) {
        result.truncated = true;
        break;
      }
    }
    cursor = new Date(parseIsoDate(cursor).getTime() + 86_400_000).toISOString().slice(0, 10);
    scanned += 1;
  }
  for (const date of extraDates) {
    if (excluded.has(date)) continue;
    const matches = rule.until ? date <= rule.until : true;
    if (matches) push(date);
  }
  if (result.dates.length > SERIES_MAX_OCCURRENCES) {
    result.dates.length = SERIES_MAX_OCCURRENCES;
    result.truncated = true;
  }
  if (!result.dates.includes(input.start.date) && !excluded.has(input.start.date)) {
    push(input.start.date);
  }
  result.dates.sort();
  return result;
}
