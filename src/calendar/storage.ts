import { DEFAULT_PERIODS } from "../core/types";
import { newWorkspaceId } from "./document";
import {
  ARCHIVE_LIMIT,
  CALENDAR_DOCUMENT_SCHEMA,
  DOC_MAX_BYTES,
  DOC_MAX_SOURCES,
  LEGACY_CALENDAR_DOCUMENT_SCHEMA,
  type CalendarDocument,
  type CalendarSource,
  type PeriodDefinition,
} from "./types";

const DB_NAME = "terics-workbench";
const DB_VERSION = 2;
const STORE = "workspace";
const ARCHIVE_STORE = "semesters";
const KEY = "current";

interface StoredWorkspace {
  schema: string;
  savedAt: string;
  doc: CalendarDocument;
}

interface StoredArchive extends StoredWorkspace {
  archivedAt?: string;
}

export interface SemesterSummary {
  id: string;
  title: string;
  semesterStart: string;
  eventCount: number;
  updatedAt: string;
  archived: boolean;
  revision: number;
}

export interface SemesterList {
  entries: SemesterSummary[];
  invalidCount: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前浏览器不支持 IndexedDB，工作区不会被自动保存"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
      if (!database.objectStoreNames.contains(ARCHIVE_STORE)) database.createObjectStore(ARCHIVE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开本地数据库"));
  });
}

function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
  storeName = STORE,
): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        let result: T;
        let settled = false;
        const fail = (error: unknown): void => {
          if (settled) return;
          settled = true;
          database.close();
          reject(error);
        };
        const tx = database.transaction(storeName, mode);
        const request = action(tx.objectStore(storeName));
        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () => fail(request.error ?? new Error("本地存储操作失败"));
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          database.close();
          resolve(result);
        };
        tx.onerror = () => fail(tx.error ?? new Error("本地存储事务失败"));
        tx.onabort = () => fail(tx.error ?? new Error("本地存储事务已中止"));
      }),
  );
}

function archiveTx<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return transaction(mode, action, ARCHIVE_STORE);
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function storedTextBytes(doc: CalendarDocument): number {
  return doc.sources.reduce(
    (sum, source) => sum + byteLength(source.originalText) + (source.backup ? Math.ceil((source.backup.base64.length * 3) / 4) : 0),
    0,
  );
}

export function describeStorageError(error: unknown): string {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "QuotaExceededError") {
    return "本机存储空间不足：请先导出学期备份，再删除不再需要的学期档案后重试。";
  }
  if (name === "VersionError") {
    return "本机数据库版本高于当前应用，请使用较新的 terics 版本打开，避免覆盖数据。";
  }
  if (name === "SecurityError") {
    return "浏览器阻止了本机存储：请退出隐私浏览或允许本站保存数据后重试。";
  }
  return error instanceof Error ? error.message : String(error);
}

function assertDocumentSize(doc: CalendarDocument): void {
  if (doc.sources.length > DOC_MAX_SOURCES) throw new Error("数据源数量超过安全上限，无法保存");
  if (storedTextBytes(doc) > DOC_MAX_BYTES) throw new Error("工作区原始文件超过 24 MiB 安全上限，无法保存");
}

export async function saveWorkspace(doc: CalendarDocument): Promise<void> {
  const record: StoredWorkspace = {
    schema: CALENDAR_DOCUMENT_SCHEMA,
    savedAt: new Date().toISOString(),
    doc,
  };
  const checked = validateDocument(record);
  assertDocumentSize(checked);
  await transaction("readwrite", (store) => store.put(record, KEY));
}

function assertSource(source: CalendarSource): void {
  if (!source || typeof source !== "object") throw new Error("工作区数据源格式无效");
  if (typeof source.id !== "string" || typeof source.title !== "string" || typeof source.originalText !== "string") {
    throw new Error("工作区数据源字段缺失");
  }
  if (!source.calendar || source.calendar.name !== "VCALENDAR" || !Array.isArray(source.calendar.components)) {
    throw new Error("工作区数据源缺少有效的日历结构");
  }
}

function validTimestamp(value: unknown): string | undefined {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : undefined;
}

function normalizeMeta(doc: CalendarDocument, legacy: boolean, savedAt: unknown): void {
  const candidate = doc.meta as Partial<CalendarDocument["meta"]> | undefined;
  const createdAt = validTimestamp(candidate?.createdAt);
  if (createdAt && candidate && typeof candidate.workspaceId === "string" && /^ws-[A-Za-z0-9-]{4,80}$/.test(candidate.workspaceId)) {
    doc.meta = { createdAt, workspaceId: candidate.workspaceId };
    return;
  }
  if (!legacy) throw new Error("工作区元数据缺失或无效");
  doc.meta = {
    createdAt: validTimestamp(savedAt) ?? new Date().toISOString(),
    workspaceId: newWorkspaceId(),
  };
}

export function validateDocument(value: unknown): CalendarDocument {
  if (!value || typeof value !== "object") throw new Error("工作区数据格式无效");
  const record = value as StoredWorkspace;
  if (record.schema !== CALENDAR_DOCUMENT_SCHEMA && record.schema !== LEGACY_CALENDAR_DOCUMENT_SCHEMA) {
    throw new Error("工作区版本不兼容");
  }
  const doc = record.doc as CalendarDocument | undefined;
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.sources) || !Array.isArray(doc.groups)) {
    throw new Error("工作区文档结构无效");
  }
  const documentSchema = (doc as { schema?: unknown }).schema;
  if (documentSchema !== CALENDAR_DOCUMENT_SCHEMA && documentSchema !== LEGACY_CALENDAR_DOCUMENT_SCHEMA) {
    throw new Error("工作区版本不兼容");
  }
  const legacy = record.schema === LEGACY_CALENDAR_DOCUMENT_SCHEMA || documentSchema === LEGACY_CALENDAR_DOCUMENT_SCHEMA;
  if (doc.sources.length > DOC_MAX_SOURCES) throw new Error("工作区数据源数量超过安全上限");
  for (const source of doc.sources) assertSource(source);
  if (!doc.settings || typeof doc.settings.semesterStart !== "string" || typeof doc.settings.title !== "string") {
    throw new Error("工作区设置无效");
  }
  if (byteLength(JSON.stringify(doc)) > DOC_MAX_BYTES * 2) throw new Error("工作区数据超过安全上限");
  normalizeMeta(doc, legacy, record.savedAt);
  doc.schema = CALENDAR_DOCUMENT_SCHEMA;
  migrateSettings(doc);
  return doc;
}

function migrateSettings(doc: CalendarDocument): void {
  if (doc.settings.periods === undefined || (Array.isArray(doc.settings.periods) && doc.settings.periods.length === 0)) {
    doc.settings.periods = DEFAULT_PERIODS.map((period) => ({ ...period }));
    return;
  }
  if (!Array.isArray(doc.settings.periods) || doc.settings.periods.length > 30) throw new Error("工作区作息制度无效");
  const periods: PeriodDefinition[] = [];
  let previousEnd = -1;
  for (const [position, entry] of doc.settings.periods.entries()) {
    if (!entry || typeof entry !== "object") throw new Error("工作区作息制度无效");
    const index = Number(entry.index);
    const start = String(entry.start ?? "");
    const end = String(entry.end ?? "");
    if (index !== position + 1 || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) throw new Error("工作区作息制度无效");
    const startMinutes = minutesOf(start);
    const endMinutes = minutesOf(end);
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes || startMinutes < previousEnd) {
      throw new Error("工作区作息制度无效");
    }
    previousEnd = endMinutes;
    periods.push({ index, start, end, ...(entry.label ? { label: String(entry.label).slice(0, 40) } : {}) });
  }
  doc.settings.periods = periods;
}

function minutesOf(value: string): number | null {
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(3, 5));
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export async function loadWorkspace(): Promise<CalendarDocument | null> {
  const record = await transaction<StoredWorkspace | undefined>("readonly", (store) => store.get(KEY));
  if (!record) return null;
  return validateDocument(record);
}

export async function clearWorkspace(): Promise<void> {
  await transaction("readwrite", (store) => store.delete(KEY));
}

export function serializeWorkspaceFile(doc: CalendarDocument): string {
  const record: StoredWorkspace = { schema: CALENDAR_DOCUMENT_SCHEMA, savedAt: new Date().toISOString(), doc };
  return `${JSON.stringify(record, null, 2)}\n`;
}

export function parseWorkspaceFile(text: string): CalendarDocument {
  if (byteLength(text) > DOC_MAX_BYTES * 2) throw new Error("工作区文件超过安全上限");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("不是有效的工作区 JSON 文件");
  }
  return validateDocument(value);
}

function summarize(record: StoredArchive): SemesterSummary {
  return {
    id: record.doc.meta.workspaceId,
    title: record.doc.settings.title || "未命名学期",
    semesterStart: record.doc.settings.semesterStart,
    eventCount: record.doc.sources.reduce((sum, source) => sum + source.stats.events, 0),
    updatedAt: record.savedAt,
    archived: Boolean(record.archivedAt),
    revision: record.doc.revision,
  };
}

function validateArchiveRecord(value: unknown): CalendarDocument {
  if (!value || typeof value !== "object") throw new Error("学期档案格式无效");
  const record = value as StoredArchive;
  if (record.archivedAt !== undefined && !validTimestamp(record.archivedAt)) throw new Error("学期档案时间无效");
  return validateDocument(record);
}

export async function listArchivedSemesters(): Promise<SemesterList> {
  const records = await archiveTx<StoredArchive[]>("readonly", (store) => store.getAll());
  const entries: SemesterSummary[] = [];
  let invalidCount = 0;
  for (const record of records) {
    try {
      validateArchiveRecord(record);
      entries.push(summarize(record));
    } catch {
      invalidCount += 1;
    }
  }
  entries.sort((left, right) => {
    if (left.archived !== right.archived) return left.archived ? 1 : -1;
    return right.updatedAt.localeCompare(left.updatedAt);
  });
  return { entries, invalidCount };
}

export async function saveArchivedDocument(doc: CalendarDocument): Promise<SemesterSummary> {
  const checked = validateDocument({
    schema: CALENDAR_DOCUMENT_SCHEMA,
    savedAt: new Date().toISOString(),
    doc,
  });
  assertDocumentSize(checked);
  const id = checked.meta.workspaceId;
  const existing = await archiveTx<StoredArchive | undefined>("readonly", (store) => store.get(id));
  if (!existing) {
    const count = await archiveTx<number>("readonly", (store) => store.count());
    if (count >= ARCHIVE_LIMIT) {
      throw new Error(`本机学期档案已达 ${ARCHIVE_LIMIT} 个上限，请先导出并删除不再需要的学期`);
    }
  }
  const record: StoredArchive = {
    schema: CALENDAR_DOCUMENT_SCHEMA,
    savedAt: new Date().toISOString(),
    doc: checked,
    ...(existing?.archivedAt ? { archivedAt: existing.archivedAt } : {}),
  };
  await archiveTx("readwrite", (store) => store.put(record, id));
  return summarize(record);
}

export async function loadArchivedDocument(id: string): Promise<CalendarDocument> {
  const record = await archiveTx<StoredArchive | undefined>("readonly", (store) => store.get(id));
  if (!record) throw new Error("学期档案不存在或已被删除");
  const doc = validateArchiveRecord(record);
  if (doc.meta.workspaceId !== id) throw new Error("学期档案身份与索引不一致");
  return doc;
}

export async function renameArchivedDocument(id: string, title: string): Promise<SemesterSummary> {
  const name = title.trim();
  if (!name || name.length > 80) throw new Error("学期名称需为 1–80 个字符");
  const record = await archiveTx<StoredArchive | undefined>("readonly", (store) => store.get(id));
  if (!record) throw new Error("学期档案不存在或已被删除");
  validateArchiveRecord(record);
  record.doc.settings.title = name;
  record.doc.revision += 1;
  record.savedAt = new Date().toISOString();
  record.schema = CALENDAR_DOCUMENT_SCHEMA;
  await archiveTx("readwrite", (store) => store.put(record, id));
  return summarize(record);
}

export async function setArchived(id: string, archived: boolean): Promise<void> {
  const record = await archiveTx<StoredArchive | undefined>("readonly", (store) => store.get(id));
  if (!record) throw new Error("学期档案不存在或已被删除");
  validateArchiveRecord(record);
  if (archived) record.archivedAt = new Date().toISOString();
  else delete record.archivedAt;
  record.schema = CALENDAR_DOCUMENT_SCHEMA;
  await archiveTx("readwrite", (store) => store.put(record, id));
}

export async function deleteArchivedDocument(id: string): Promise<void> {
  const record = await archiveTx<StoredArchive | undefined>("readonly", (store) => store.get(id));
  if (!record) throw new Error("学期档案不存在或已被删除");
  await archiveTx("readwrite", (store) => store.delete(id));
}
