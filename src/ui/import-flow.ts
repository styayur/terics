import { CALENDAR_DOCUMENT_SCHEMA, ICS_MAX_BYTES, LEGACY_CALENDAR_DOCUMENT_SCHEMA } from "../calendar/types";
import { importIcsText, importTericsJsonText, importTimetableFile, type ImportOutcome } from "../calendar/import";
import type { IncomingBundle } from "../calendar/merge";
import { parseWorkspaceFile } from "../calendar/storage";
import type { CalendarDocument } from "../calendar/types";
import type { NormalizedTimetableV2 } from "../v2/types";

export interface ImportRequestOptions {
  semesterStart: string;
  teachingWeeks: number;
  timezone: string;
  alarmMinutes: number;
}

export interface PreparedImport {
  bundles: IncomingBundle[];
  labels: string[];
  timetable?: NormalizedTimetableV2;
  semesterStart?: string;
  warnings: string[];
}

export interface PrepareResult {
  prepared: PreparedImport;
  errors: string[];
  workspaceCandidate?: CalendarDocument;
  workspaceText?: string;
}

const READONLY_EXTENSIONS = [".ics", ".csv", ".html", ".htm", ".xls", ".xlsx", ".json"];

function decodeText(bytes: Uint8Array): string {
  const cleaned = bytes.subarray(0, 3);
  const withoutBom =
    cleaned[0] === 0xef && cleaned[1] === 0xbb && cleaned[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(withoutBom);
  } catch {
    try {
      return new TextDecoder("gb18030", { fatal: true }).decode(withoutBom);
    } catch {
      throw new Error("无法识别文件编码；请另存为 UTF-8 后重试");
    }
  }
}

function friendlyError(error: unknown): string {
  if (error instanceof Error) {
    const extra = (error as Error & { issues?: Array<{ message: string }> }).issues;
    if (Array.isArray(extra) && extra.length > 0) {
      return `${error.message}（${extra.slice(0, 2).map((issue) => issue.message).join("；")}）`;
    }
    return error.message;
  }
  return String(error);
}

function looksLikeWorkspace(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as { schema?: unknown };
    return parsed.schema === CALENDAR_DOCUMENT_SCHEMA || parsed.schema === LEGACY_CALENDAR_DOCUMENT_SCHEMA;
  } catch {
    return false;
  }
}

export async function prepareImportFiles(files: File[], options: ImportRequestOptions): Promise<PrepareResult> {
  const prepared: PreparedImport = { bundles: [], labels: [], warnings: [] };
  const errors: string[] = [];
  let workspaceCandidate: CalendarDocument | undefined;
  let workspaceText: string | undefined;
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (READONLY_EXTENSIONS.some((extension) => lower.endsWith(extension)) === false && !file.type.startsWith("text/")) {
      errors.push(`${file.name}：不支持的文件类型`);
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength === 0) throw new Error("文件为空");
      const head = new TextDecoder("utf-8").decode(bytes.subarray(0, 4096)).replace(/^\uFEFF/, "").trimStart();
      if (head.startsWith("BEGIN:VCALENDAR")) {
        if (bytes.byteLength > ICS_MAX_BYTES) throw new Error("ICS 文件超过 10 MiB 安全上限");
        const outcome = await importIcsText(decodeText(bytes), file.name, {
          semesterStart: options.semesterStart,
          alarmMinutes: options.alarmMinutes,
        });
        collect(prepared, outcome, errors, file.name);
        continue;
      }
      if (head.startsWith("{")) {
        const text = decodeText(bytes);
        if (looksLikeWorkspace(text)) {
          workspaceCandidate = parseWorkspaceFile(text);
          workspaceText = text;
          continue;
        }
        if (bytes.byteLength > ICS_MAX_BYTES) throw new Error("JSON 课表超过 10 MiB 安全上限");
        const outcome = await importTericsJsonText(text, file.name, {
          semesterStart: options.semesterStart,
          teachingWeeks: options.teachingWeeks,
          timezone: options.timezone,
          alarmMinutes: options.alarmMinutes,
        });
        collect(prepared, outcome, errors, file.name);
        continue;
      }
      const outcome = await importTimetableFile(bytes, file.name, {
        semesterStart: options.semesterStart,
        teachingWeeks: options.teachingWeeks,
        timezone: options.timezone,
        alarmMinutes: options.alarmMinutes,
      });
      collect(prepared, outcome, errors, file.name);
    } catch (error) {
      errors.push(`${file.name}：${friendlyError(error)}`);
    }
  }
  return { prepared, errors, workspaceCandidate, workspaceText };
}

function collect(prepared: PreparedImport, outcome: ImportOutcome, errors: string[], label: string): void {
  if (outcome.source.stats.events === 0) {
    errors.push(`${label}：未发现可导入的事件`);
    return;
  }
  prepared.bundles.push({ source: outcome.source, groups: outcome.groups });
  prepared.labels.push(label);
  prepared.warnings.push(...outcome.source.warnings);
  if (outcome.timetable) prepared.timetable = outcome.timetable;
  if (outcome.semesterStart) prepared.semesterStart = outcome.semesterStart;
}
