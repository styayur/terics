export const CALENDAR_DOCUMENT_SCHEMA = "terics.calendar.document/2";
export const LEGACY_CALENDAR_DOCUMENT_SCHEMA = "terics.calendar.document/1";
export const ARCHIVE_LIMIT = 20;
export const ICS_MAX_BYTES = 10 * 1024 * 1024;
export const DOC_MAX_BYTES = 24 * 1024 * 1024;
export const DOC_MAX_SOURCES = 8;
export const DOC_MAX_COMPONENTS = 20_000;
export const DOC_MAX_OCCURRENCES = 12_000;
export const SERIES_MAX_OCCURRENCES = 500;
export const ICS_MAX_DEPTH = 8;
export const ICS_MAX_UNFOLDED_LINE = 65_536;

export interface IcsParameter {
  name: string;
  values: string[];
}

export interface IcsProperty {
  name: string;
  group?: string;
  params: IcsParameter[];
  value: string;
  /** Original unfolded content line, reused verbatim while the property is untouched. */
  raw: string;
}

export interface IcsComponent {
  name: string;
  properties: IcsProperty[];
  components: IcsComponent[];
}

export type SourceKind = "ics" | "terics-json" | "csv" | "html" | "xlsx" | "handoff" | "sample" | "created";

export interface CalendarSourceStats {
  components: number;
  events: number;
  todos: number;
  journals: number;
  timezones: number;
}

export interface SourceBackup {
  /** Base64 of the untouched input bytes, kept so the original can be downloaded again. */
  base64: string;
  fileName: string;
  mime: string;
}

export interface CalendarSource {
  id: string;
  title: string;
  fileName: string;
  kind: SourceKind;
  importedAt: string;
  originalText: string;
  calendar: IcsComponent;
  hash: string;
  /** SHA-256 of the original input bytes; used to detect re-imported source files even when generated UIDs differ. */
  originHash?: string;
  warnings: string[];
  stats: CalendarSourceStats;
  /** Present only for terics-native sources; kept for diagnostics and future re-normalization. */
  timetable?: unknown;
  /** Present for converted formats (CSV/HTML/XLSX/terics JSON), whose raw bytes are not the ICS. */
  backup?: SourceBackup;
}

export type GroupOrigin = "terics" | "user" | "import";

export interface CourseGroup {
  id: string;
  title: string;
  origin: GroupOrigin;
  createdAt: string;
}

export interface PeriodDefinition {
  index: number;
  start: string;
  end: string;
  label?: string;
}

export interface DocumentSettings {
  title: string;
  semesterStart: string;
  teachingWeeks: number;
  timezone: string;
  alarmMinutes: number;
  /** Editable period schedule used by the week grid, time edits and time recomputation. */
  periods?: PeriodDefinition[];
}

export interface DocumentMeta {
  /** ISO timestamp of the first creation of this workspace identity. */
  createdAt: string;
  /** Stable identity used by local semester archives; never reused for another semester. */
  workspaceId: string;
}

export interface CalendarDocument {
  schema: typeof CALENDAR_DOCUMENT_SCHEMA;
  revision: number;
  meta: DocumentMeta;
  settings: DocumentSettings;
  sources: CalendarSource[];
  groups: CourseGroup[];
}

export interface OccurrenceStart {
  /** Wall-clock date in the event's own time zone (YYYY-MM-DD). */
  date: string;
  /** Wall-clock time (HH:mm) or empty for all-day values. */
  time: string;
  tzid?: string;
  utc: boolean;
  allDay: boolean;
  sortKey: string;
}

export type OccurrenceKind = "normal" | "cancelled" | "rescheduled" | "makeup" | "changed";

export interface Occurrence {
  /** Stable UI identity: sourceId + uid + instance. */
  key: string;
  sourceId: string;
  sourceTitle: string;
  uid: string;
  recurrenceId?: string;
  summary: string;
  location: string;
  description: string;
  teacher?: string;
  note?: string;
  courseId?: string;
  meetingId?: string;
  calendarName?: string;
  start: OccurrenceStart;
  end?: OccurrenceStart;
  weekday: number;
  week?: number;
  groupId?: string;
  generated: boolean;
  exception: boolean;
  recurring: boolean;
  /** Original series instance date (YYYY-MM-DD) for recurring masters and exceptions. */
  instanceDate?: string;
  kind: OccurrenceKind;
  allDay: boolean;
  structured: boolean;
  status?: string;
  locationTzid?: string;
}

export interface ConflictGroup {
  date: string;
  start: string;
  end: string;
  keys: string[];
  labels: string[];
}

export interface ProjectionResult {
  occurrences: Occurrence[];
  conflicts: ConflictGroup[];
  warnings: string[];
  maxWeek: number;
  minDate: string;
  maxDate: string;
}

export interface GroupSuggestion {
  id: string;
  summary: string;
  occurrenceKeys: string[];
  sampleLocation: string;
  sampleWeekdays: number[];
}

export interface EditFieldSet {
  summary?: string;
  location?: string;
  teacher?: string;
  note?: string;
}

export interface EditTarget {
  sourceId: string;
  uid: string;
  recurrenceId?: string;
  /** Original instance date used to materialize a single-occurrence exception. */
  instanceDate?: string;
  mode?: "series" | "instance";
  /** Apply the edit to the series master and every existing exception with the same UID. */
  series?: boolean;
}

export interface EditPlan {
  scope: "series" | "instance";
  targets: EditTarget[];
  /** Occurrences whose master/exception VEVENT receives the edit. */
  occurrenceKeys: string[];
  seriesCount: number;
  eventCount: number;
  fields: Array<keyof EditFieldSet>;
  blocked: Array<{ field: keyof EditFieldSet; reason: string }>;
  warnings: string[];
}

export type DeletionOperation =
  | { type: "remove"; sourceId: string; uid: string; recurrenceId?: string }
  | { type: "exclude"; sourceId: string; uid: string; instanceDate: string };

export interface DeletionPlan {
  scope: "instance" | "series";
  targets: EditTarget[];
  operations: DeletionOperation[];
  occurrenceKeys: string[];
  eventCount: number;
  excludedCount: number;
  groupTitles: string[];
  dateRange: { from: string; to: string } | null;
}

export type MergeConflictResolution = "skip" | "replace" | "rename";

export interface MergeConflict {
  key: string;
  uid: string;
  summary: string;
  existingSummary: string;
  date: string;
  sourceTitle: string;
  existingSourceTitle?: string;
  /** start: same UID but different DTSTART; content: same UID/start but different content; exception: new RECURRENCE-ID entry for an otherwise identical series. */
  reason: "start" | "content" | "exception";
}

export interface MergeDuplicate {
  key: string;
  uid: string;
  summary: string;
  date: string;
  sourceTitle: string;
  existingSourceTitle: string;
}

export interface MergePlan {
  incoming: CalendarSource[];
  duplicates: MergeDuplicate[];
  conflicts: MergeConflict[];
  duplicateFileHashes: string[];
  eventCount: number;
  newEventCount: number;
}

export interface TimezoneConflict {
  tzid: string;
  sourceTitles: string[];
  affectedEvents: number;
  samples: string[];
}

export interface ExportOptions {
  mode: "all" | "selected";
  selectedEventKeys?: ReadonlySet<string>;
  now?: Date;
  /** "block" (default) refuses to export ambiguous timezone definitions; "first" keeps the first definition after an explicit choice. */
  timezonePolicy?: "block" | "first";
}

export interface ExportResult {
  text: string;
  eventCount: number;
  warnings: string[];
}

export interface EventIndexEntry {
  sourceId: string;
  uid: string;
  recurrenceId?: string;
  startValue: string;
  summary: string;
  event: IcsComponent;
}
