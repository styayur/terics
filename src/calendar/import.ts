import { APP_VERSION, type PeriodTime } from "../core/types";
import { mondayOfIso } from "../core/dates";
import { generateIcsV2 } from "../v2/ics";
import { parseTimetableFile } from "../core/parsers";
import { parseTericsJson } from "../v2/exchange";
import { rawCoursesToV2 } from "../v2/convert";
import type { NormalizedTimetableV2 } from "../v2/types";
import { defaultSettings, hashBytes, hashText, parseSource } from "./document";
import type { CalendarSource, CourseGroup, SourceKind } from "./types";

export interface ImportOptions {
  semesterStart?: string;
  periods?: PeriodTime[];
  teachingWeeks?: number;
  timezone?: string;
  title?: string;
  now?: Date;
  alarmMinutes?: number;
  kind?: SourceKind;
}

export interface ImportOutcome {
  source: CalendarSource;
  groups: CourseGroup[];
  timetable?: NormalizedTimetableV2;
  semesterStart?: string;
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").replace(/[\\/]+/g, "-");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function textBackup(text: string, fileName: string, mime: string) {
  return { base64: toBase64(new TextEncoder().encode(text)), fileName, mime };
}

function resolveSemesterStart(options: ImportOptions): string {
  return mondayOfIso(options.semesterStart ?? defaultSettings().semesterStart);
}

export async function importTimetableFile(
  bytes: Uint8Array,
  fileName: string,
  options: ImportOptions = {},
): Promise<ImportOutcome> {
  const parsed = await parseTimetableFile({ bytes, fileName });
  const semesterStart = resolveSemesterStart(options);
  const timetable = await rawCoursesToV2(parsed, {
    sourceKind: "file",
    adapterId: "generic-file",
    adapterVersion: APP_VERSION,
    title: options.title ?? `${baseName(fileName)} 课表`,
    semesterStart,
    periods: options.periods,
    teachingWeeks: options.teachingWeeks,
    timezone: options.timezone,
  });
  const outcome = await importTimetableV2(timetable, {
    ...options,
    kind: parsed.format === "xlsx" ? "xlsx" : parsed.format === "html" ? "html" : "csv",
    title: options.title ?? timetable.term.termName,
  });
  outcome.source.backup = {
    base64: toBase64(bytes),
    fileName,
    mime: parsed.format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/plain",
  };
  outcome.source.originHash = await hashBytes(bytes);
  return outcome;
}

export async function importTericsJsonText(
  text: string,
  fileName: string,
  options: ImportOptions = {},
): Promise<ImportOutcome> {
  const timetable = parseTericsJson(text);
  if (options.semesterStart) timetable.term.semesterStart = mondayOfIso(options.semesterStart);
  const outcome = await importTimetableV2(timetable, {
    ...options,
    fileName: `${baseName(fileName)}.ics`,
    kind: "terics-json",
    title: options.title ?? timetable.term.termName,
  });
  outcome.source.backup = textBackup(text, fileName, "application/json");
  outcome.source.originHash = await hashText(text);
  return outcome;
}

export async function importTimetableV2(
  timetable: NormalizedTimetableV2,
  options: ImportOptions & { fileName?: string } = {},
): Promise<ImportOutcome> {
  const now = options.now ?? new Date();
  const generated = await generateIcsV2(timetable, { now, alarmMinutes: options.alarmMinutes ?? 0 });
  const fileName = options.fileName ?? `${timetable.term.termName || "terics"}.ics`;
  const parsed = await parseSource({
    text: generated.ics,
    fileName,
    kind: options.kind ?? "terics-json",
    title: options.title ?? timetable.term.termName,
    now,
    timetable,
  });
  return {
    source: parsed.source,
    groups: parsed.groups,
    timetable,
    semesterStart: timetable.term.semesterStart,
  };
}

export async function importIcsText(
  text: string,
  fileName: string,
  options: ImportOptions = {},
): Promise<ImportOutcome> {
  const parsed = await parseSource({
    text,
    fileName,
    kind: options.kind ?? "ics",
    title: options.title,
    now: options.now,
  });
  return { source: parsed.source, groups: parsed.groups };
}
