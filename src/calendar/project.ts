import { addDaysIso, daysBetween, mondayOfIso } from "../core/dates";
import { expandRecurrence } from "./recurrence";
import { firstParam, occurrenceStart, parseIcsDateTime, propertyOf, rawValue, textValue, weekdayOf } from "./values";
import {
  DOC_MAX_OCCURRENCES,
  type CalendarDocument,
  type CalendarSource,
  type ConflictGroup,
  type IcsComponent,
  type Occurrence,
  type OccurrenceKind,
  type ProjectionResult,
} from "./types";

const STRUCTURED_MARKERS = ["课程 ID:", "上课实例 ID:"];

export interface StructuredDescription {
  structured: boolean;
  teacher?: string;
  note?: string;
  courseId?: string;
  meetingId?: string;
}

export function parseStructuredDescription(description: string): StructuredDescription {
  const normalized = description.replace(/\r\n/g, "\n").normalize("NFKC");
  const structured = STRUCTURED_MARKERS.every((marker) => normalized.includes(marker));
  if (!structured) return { structured: false };
  const lines = normalized.split("\n");
  const read = (label: string): string | undefined => {
    const line = lines.find((value) => value.startsWith(`${label}:`));
    return line ? line.slice(label.length + 1).trim() || undefined : undefined;
  };
  return {
    structured,
    teacher: read("教师"),
    note: read("备注"),
    courseId: read("课程 ID"),
    meetingId: read("上课实例 ID"),
  };
}

function statusOf(component: IcsComponent): string | undefined {
  const status = rawValue(component, "STATUS").trim().toUpperCase();
  return status || undefined;
}

function instanceDate(component: IcsComponent): string | undefined {
  const recurrence = propertyOf(component, "RECURRENCE-ID");
  if (!recurrence) return undefined;
  return parseIcsDateTime(recurrence.value)?.date;
}

function weekOf(settingsStart: string, date: string, teachingWeeks: number): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const start = mondayOfIso(settingsStart);
  const offset = daysBetween(start, date);
  if (offset < 0) return undefined;
  const week = Math.floor(offset / 7) + 1;
  return week <= teachingWeeks ? week : undefined;
}

function kindOf(master: IcsComponent, exception: IcsComponent | undefined, startDate: string, instance?: string): OccurrenceKind {
  const marker = (exception ?? master) && rawValue(exception ?? master, "X-TERICS-EVENT-KIND").trim().toUpperCase();
  if (marker === "CANCELLED" || statusOf(exception ?? master) === "CANCELLED") return "cancelled";
  if (marker === "MAKEUP") return "makeup";
  if (marker === "RESCHEDULED") return "rescheduled";
  if (marker === "CHANGED") return "changed";
  if (!exception) return "normal";
  if (instance && startDate && instance.slice(0, 10) !== startDate.replace(/-/g, "")) return "rescheduled";
  return "changed";
}

interface SeriesInfo {
  master?: IcsComponent;
  exceptions: IcsComponent[];
}

function collectSeries(source: CalendarSource): { series: Map<string, SeriesInfo>; warnings: string[] } {
  const series = new Map<string, SeriesInfo>();
  const warnings: string[] = [];
  for (const component of source.calendar.components) {
    if (component.name !== "VEVENT") continue;
    const uid = rawValue(component, "UID").trim();
    if (!uid) continue;
    const info = series.get(uid) ?? { exceptions: [] };
    if (propertyOf(component, "RECURRENCE-ID")) info.exceptions.push(component);
    else if (!info.master) info.master = component;
    else warnings.push(`来源「${source.title}」中存在重复 UID（${uid}），已保留首个主事件`);
    series.set(uid, info);
  }
  return { series, warnings };
}

export function projectDocument(doc: CalendarDocument): ProjectionResult {
  const occurrences: Occurrence[] = [];
  const warnings: string[] = [];
  const semesterStart = mondayOfIso(doc.settings.semesterStart);
  const semesterEnd = addDaysIso(semesterStart, Math.max(1, doc.settings.teachingWeeks) * 7);
  let truncated = false;

  for (const source of doc.sources) {
    const { series: authored, warnings: seriesWarnings } = collectSeries(source);
    warnings.push(...seriesWarnings);
    for (const [uid, info] of authored) {
      if (occurrences.length >= DOC_MAX_OCCURRENCES) {
        truncated = true;
        break;
      }
      const master = info.master ?? info.exceptions[0];
      if (!master) continue;
      const startProperty = propertyOf(master, "DTSTART");
      const parsed = startProperty ? parseIcsDateTime(startProperty.value) : null;
      if (!parsed) {
        warnings.push(`忽略缺少有效 DTSTART 的事件 ${uid}`);
        continue;
      }

      const displayTz = doc.settings.timezone;
      const masterStart = occurrenceStart(startProperty, displayTz);
      const recurring = Boolean(propertyOf(master, "RRULE") || propertyOf(master, "RDATE"));
      const seriesRangeStart = recurring ? (parsed.date < addDaysIso(semesterStart, -30) ? addDaysIso(semesterStart, -30) : parsed.date) : parsed.date;
      const rangeEndMs = Math.max(
        Date.parse(`${semesterEnd}T00:00:00Z`),
        Date.parse(`${parsed.date}T00:00:00Z`),
      );
      const rangeEnd = new Date(rangeEndMs).toISOString().slice(0, 10);
      const expansion = expandRecurrence({
        start: parsed,
        rrule: rawValue(master, "RRULE"),
        rdates: master.properties.filter((property) => property.name === "RDATE").map((property) => property.value),
        exdates: master.properties.filter((property) => property.name === "EXDATE").map((property) => property.value),
        rangeStart: seriesRangeStart,
        rangeEnd,
      });
      if (expansion.unsupported.length > 0) {
        warnings.push(`事件「${textValue(master, "SUMMARY") || uid}」包含暂不支持的重复规则：${[...new Set(expansion.unsupported)].join(", ")}`);
      }
      if (expansion.truncated) warnings.push(`事件「${textValue(master, "SUMMARY") || uid}」的重复发生次数已截断（上限 ${DOC_MAX_OCCURRENCES}）`);

      const exceptionByInstance = new Map<string, IcsComponent>();
      const exceptionByDate = new Map<string, IcsComponent>();
      const exceptionComponents: IcsComponent[] = [...info.exceptions];
      for (const exception of info.exceptions) {
        const recurrenceProperty = propertyOf(exception, "RECURRENCE-ID");
        if (recurrenceProperty) exceptionByInstance.set(recurrenceProperty.value.trim(), exception);
        const parsedInstance = instanceDate(exception);
        if (parsedInstance) exceptionByDate.set(parsedInstance, exception);
      }

      const emittedInstances = new Set<string>();
      // Exceptions share the meeting identity of their master even when their own DESCRIPTION is unstructured.
      const masterStructured = parseStructuredDescription(textValue(master, "DESCRIPTION"));
      const pushOccurrence = (component: IcsComponent, start: ReturnType<typeof occurrenceStart>, exception: boolean, instanceDateValue?: string, generated = false, overrideKind?: OccurrenceKind): void => {
        if (occurrences.length >= DOC_MAX_OCCURRENCES) {
          truncated = true;
          return;
        }
        const end = occurrenceEnd(component, start, displayTz);
        const summary = textValue(component, "SUMMARY").trim();
        const description = textValue(component, "DESCRIPTION");
        const structured = parseStructuredDescription(description);
        const location = textValue(component, "LOCATION").trim();
        const uidValue = rawValue(component, "UID").trim() || uid;
        const recurrenceId = rawValue(component, "RECURRENCE-ID").trim() || undefined;
        const exceptionIdentity = recurrenceId ?? instanceDateValue?.replace(/-/g, "") ?? "";
        const key = `${source.id}\u001f${uidValue}\u001f${exceptionIdentity}`;
        const cancellation = overrideKind === "cancelled" || statusOf(component) === "CANCELLED";
        occurrences.push({
          key,
          sourceId: source.id,
          sourceTitle: source.title,
          uid: uidValue,
          recurrenceId,
          summary: summary || "(无标题)",
          location,
          description,
          teacher: structured.teacher,
          note: structured.note,
          courseId: structured.courseId ?? masterStructured.courseId,
          meetingId: structured.meetingId ?? masterStructured.meetingId,
          calendarName: source.title,
          start,
          end,
          weekday: weekdayOf(start.date),
          week: weekOf(doc.settings.semesterStart, start.date, Math.max(1, doc.settings.teachingWeeks)),
          groupId: rawValue(master, "X-TERICS-GROUP").trim() || undefined,
          generated,
          exception,
          recurring,
          instanceDate: recurring && instanceDateValue ? instanceDateValue : undefined,
          kind: cancellation ? "cancelled" : overrideKind ?? kindOf(master, exception ? component : undefined, start.date, instanceDateValue),
          allDay: start.allDay,
          structured: structured.structured,
          status: statusOf(component),
          locationTzid: firstParam(propertyOf(component, "DTSTART") ?? { name: "", params: [], value: "", raw: "" }, "TZID"),
        });
      };

      for (const date of expansion.dates) {
        const exception =
          exceptionByInstance.get(`${date.replace(/-/g, "")}`) ??
          exceptionByDate.get(date) ??
          info.exceptions.find((candidate) => {
            const value = propertyOf(candidate, "RECURRENCE-ID");
            return value ? (parseIcsDateTime(value.value)?.date === date) : false;
          });
        const dateStart = date === parsed.date ? masterStart : shiftedStart(masterStart, parsed.date, date);
        if (exception) {
          emittedInstances.add(date);
          const exceptionStart = occurrenceStart(propertyOf(exception, "DTSTART"), displayTz);
          pushOccurrence(
            exception,
            exceptionStart.date ? exceptionStart : dateStart,
            true,
            date,
            date !== parsed.date,
          );
        } else {
          pushOccurrence(master, dateStart, false, date, date !== parsed.date);
        }
      }
      for (const exception of exceptionComponents) {
        const instance = instanceDate(exception);
        if (instance && emittedInstances.has(instance)) continue;
        if (!instance && info.master) continue;
        const exceptionStart = occurrenceStart(propertyOf(exception, "DTSTART"), displayTz);
        if (exceptionStart.date) pushOccurrence(exception, exceptionStart, true, instance);
      }
    }
  }

  if (truncated) warnings.push(`文档事件数量超过上限 ${DOC_MAX_OCCURRENCES}，仅显示部分事件`);

  occurrences.sort((left, right) => {
    const dateCompare = left.start.sortKey.localeCompare(right.start.sortKey);
    return dateCompare !== 0 ? dateCompare : left.summary.localeCompare(right.summary);
  });
  const blockers = occurrences.filter((occurrence) => occurrence.kind !== "cancelled" && !occurrence.allDay && occurrence.start.time);
  const conflicts = detectConflicts(blockers);
  const maxWeek = occurrences.reduce((max, occurrence) => (occurrence.week && occurrence.week > max ? occurrence.week : max), 0);
  const dated = occurrences.filter((occurrence) => /^\d{4}-\d{2}-\d{2}$/.test(occurrence.start.date));
  return {
    occurrences,
    conflicts,
    warnings: [...new Set(warnings)],
    maxWeek,
    minDate: dated[0]?.start.date ?? "",
    maxDate: dated[dated.length - 1]?.start.date ?? "",
  };
}

function shiftedStart(masterStart: ReturnType<typeof occurrenceStart>, masterDate: string, date: string): ReturnType<typeof occurrenceStart> {
  if (!masterStart.date) return masterStart;
  if (masterDate === date) return masterStart;
  const offset = daysBetween(masterDate, date);
  const shifted = addDaysIso(masterStart.date, offset);
  return { ...masterStart, date: shifted, sortKey: `${shifted}T${masterStart.time || "00:00"}` };
}

function occurrenceEnd(component: IcsComponent, start: ReturnType<typeof occurrenceStart>, displayTz: string): ReturnType<typeof occurrenceStart> | undefined {
  const endProperty = propertyOf(component, "DTEND");
  if (endProperty) return occurrenceStart(endProperty, displayTz);
  const duration = propertyOf(component, "DURATION");
  if (!duration) return undefined;
  const minutes = parseDurationMinutes(duration.value);
  if (minutes === null) return undefined;
  return addMinutes(start, minutes);
}

function parseDurationMinutes(value: string): number | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const total =
    Number(match[2] ?? 0) * 7 * 24 * 60 +
    Number(match[3] ?? 0) * 24 * 60 +
    Number(match[4] ?? 0) * 60 +
    Number(match[5] ?? 0) +
    Number(match[6] ?? 0) / 60;
  return sign * total;
}

function addMinutes(start: ReturnType<typeof occurrenceStart>, minutes: number): ReturnType<typeof occurrenceStart> {
  if (!start.date || start.allDay) return start;
  const [year, month, day] = start.date.split("-").map(Number);
  const [hours, mins] = start.time.split(":").map(Number);
  const base = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, hours ?? 0, mins ?? 0);
  const result = new Date(base + minutes * 60_000);
  const date = `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, "0")}-${String(result.getUTCDate()).padStart(2, "0")}`;
  const time = `${String(result.getUTCHours()).padStart(2, "0")}:${String(result.getUTCMinutes()).padStart(2, "0")}`;
  return { ...start, date, time, sortKey: `${date}T${time}` };
}

function detectConflicts(occurrences: Occurrence[]): ConflictGroup[] {
  const byDate = new Map<string, Occurrence[]>();
  for (const occurrence of occurrences) {
    if (!occurrence.start.date || !occurrence.start.time) continue;
    const list = byDate.get(occurrence.start.date) ?? [];
    list.push(occurrence);
    byDate.set(occurrence.start.date, list);
  }
  const conflicts: ConflictGroup[] = [];
  for (const [date, list] of byDate) {
    list.sort((left, right) => left.start.time.localeCompare(right.start.time));
    let cluster: Occurrence[] = [];
    let clusterEnd = "";
    const flush = (): void => {
      if (cluster.length <= 1) return;
      const first = cluster[0]!;
      const end = cluster.reduce((max, item) => {
        const itemEnd = item.end?.time && item.end.date === date ? item.end.time : item.start.time;
        return itemEnd > max ? itemEnd : max;
      }, first.start.time);
      conflicts.push({
        date,
        start: first.start.time,
        end,
        keys: cluster.map((item) => item.key),
        labels: cluster.map((item) => item.summary),
      });
      cluster = [];
      clusterEnd = "";
    };
    for (const occurrence of list) {
      const end = occurrence.end?.time && occurrence.end.date === date ? occurrence.end.time : occurrence.start.time;
      if (cluster.length === 0 || occurrence.start.time < clusterEnd) {
        cluster.push(occurrence);
        if (end > clusterEnd) clusterEnd = end;
      } else {
        flush();
        cluster = [occurrence];
        clusterEnd = end;
      }
    }
    flush();
  }
  return conflicts.sort((left, right) => left.date.localeCompare(right.date) || left.start.localeCompare(right.start));
}

export function groupSuggestions(occurrences: Occurrence[], existingGroups: ReadonlySet<string>): import("./types").GroupSuggestion[] {  const map = new Map<string, { summary: string; keys: string[]; locations: Map<string, number>; weekdays: Map<number, number> }>();
  for (const occurrence of occurrences) {
    if (occurrence.groupId && existingGroups.has(occurrence.groupId)) continue;
    if (occurrence.generated || occurrence.exception) continue;
    const identity = occurrence.summary.trim();
    if (!identity) continue;
    const entry: { summary: string; keys: string[]; locations: Map<string, number>; weekdays: Map<number, number> } =
      map.get(identity) ?? {
        summary: identity,
        keys: [],
        locations: new Map<string, number>(),
        weekdays: new Map<number, number>(),
      };
    entry.keys.push(occurrence.key);
    if (occurrence.location) entry.locations.set(occurrence.location, (entry.locations.get(occurrence.location) ?? 0) + 1);
    entry.weekdays.set(occurrence.weekday, (entry.weekdays.get(occurrence.weekday) ?? 0) + 1);
    map.set(identity, entry);
  }
  const top = <T>(values: Map<T, number>): T | undefined => [...values.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
  return [...map.values()]
    .filter((entry) => entry.keys.length >= 2)
    .sort((left, right) => right.keys.length - left.keys.length)
    .map((entry) => ({
      id: `suggest-${entry.keys.length}-${entry.summary}`,
      summary: entry.summary,
      occurrenceKeys: entry.keys,
      sampleLocation: top(entry.locations) ?? "",
      sampleWeekdays: [...entry.weekdays.entries()].sort((left, right) => left[0] - right[0]).map(([weekday]) => weekday),
    }));
}

/** Maps selected occurrence keys to VEVENT identities; exceptions also pull in their master. */
export function eventKeysForOccurrences(
  occurrences: Occurrence[],
  occurrenceKeys: Iterable<string>,
): Set<string> {
  const wanted = new Set(occurrenceKeys);
  const keys = new Set<string>();
  for (const occurrence of occurrences) {
    if (!wanted.has(occurrence.key)) continue;
    keys.add(`${occurrence.sourceId}\u001f${occurrence.uid}\u001f`);
    if (occurrence.exception && occurrence.recurrenceId) {
      keys.add(`${occurrence.sourceId}\u001f${occurrence.uid}\u001f${occurrence.recurrenceId}`);
    }
  }
  return keys;
}

