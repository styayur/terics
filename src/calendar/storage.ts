import { DEFAULT_PERIODS } from "../core/types";
import {
  CALENDAR_DOCUMENT_SCHEMA,
  DOC_MAX_BYTES,
  DOC_MAX_SOURCES,
  type CalendarDocument,
  type CalendarSource,
  type PeriodDefinition,
} from "./types";

const DB_NAME = "terics-workbench";
const DB_VERSION = 1;
const STORE = "workspace";
const KEY = "current";

interface StoredWorkspace {
  schema: typeof CALENDAR_DOCUMENT_SCHEMA;
  savedAt: string;
  doc: CalendarDocument;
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
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开本地数据库"));
  });
}

function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const tx = database.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("本地存储操作失败"));
        tx.oncomplete = () => database.close();
        tx.onerror = () => {
          database.close();
          reject(tx.error ?? new Error("本地存储事务失败"));
        };
      }),
  );
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export async function saveWorkspace(doc: CalendarDocument): Promise<void> {
  if (doc.sources.length > DOC_MAX_SOURCES) throw new Error("数据源数量超过安全上限，无法自动保存");
  const storedText = doc.sources.reduce(
    (sum, source) => sum + byteLength(source.originalText) + (source.backup ? Math.ceil((source.backup.base64.length * 3) / 4) : 0),
    0,
  );
  if (storedText > DOC_MAX_BYTES) throw new Error("工作区原始文件超过 24 MiB 安全上限，无法自动保存");
  const record: StoredWorkspace = { schema: CALENDAR_DOCUMENT_SCHEMA, savedAt: new Date().toISOString(), doc };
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

export function validateDocument(value: unknown): CalendarDocument {
  if (!value || typeof value !== "object") throw new Error("工作区数据格式无效");
  const record = value as StoredWorkspace;
  if (record.schema !== CALENDAR_DOCUMENT_SCHEMA) throw new Error("工作区版本不兼容");
  const doc = record.doc;
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.sources) || !Array.isArray(doc.groups)) {
    throw new Error("工作区文档结构无效");
  }
  if (doc.sources.length > DOC_MAX_SOURCES) throw new Error("工作区数据源数量超过安全上限");
  for (const source of doc.sources) assertSource(source);
  if (!doc.settings || typeof doc.settings.semesterStart !== "string" || typeof doc.settings.title !== "string") {
    throw new Error("工作区设置无效");
  }
  if (byteLength(JSON.stringify(doc)) > DOC_MAX_BYTES * 2) throw new Error("工作区数据超过安全上限");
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
