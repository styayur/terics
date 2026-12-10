import { cloneDocument, createEmptyDocument, removeSource, updateSettings } from "./document";
import { applyDeletion, applyEdit } from "./edit";
import { assignOccurrencesToGroup, createGroup, deleteGroup, renameGroup } from "./groups";
import { applyMerge, planMerge, type ApplyMergeResult, type IncomingBundle } from "./merge";
import { projectDocument } from "./project";
import {
  applyCancel,
  applyMakeup,
  applySemesterMigration,
  applyTimeEdit,
  restoreSourceOriginal,
  type CancelPlan,
  type MakeupPlan,
  type SemesterMigrationPlan,
  type TimeEditPlan,
} from "./time";
import type {
  CalendarDocument,
  DeletionPlan,
  EditFieldSet,
  EditPlan,
  MergeConflictResolution,
  MergePlan,
  ProjectionResult,
} from "./types";

const HISTORY_LIMIT = 40;

interface HistoryEntry {
  label: string;
  doc: CalendarDocument;
}

export interface MergeRunResult {
  plan: MergePlan;
  applied: ApplyMergeResult;
}

export class CalendarWorkspace {
  private doc: CalendarDocument;
  private projection: ProjectionResult;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<(workspace: CalendarWorkspace) => void>();

  constructor(doc: CalendarDocument = createEmptyDocument()) {
    this.doc = doc;
    this.projection = projectDocument(doc);
  }

  get document(): CalendarDocument {
    return this.doc;
  }

  get snapshot(): ProjectionResult {
    return this.projection;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoLabel(): string | undefined {
    return this.undoStack[this.undoStack.length - 1]?.label;
  }

  get redoLabel(): string | undefined {
    return this.redoStack[this.redoStack.length - 1]?.label;
  }

  subscribe(listener: (workspace: CalendarWorkspace) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this);
  }

  run<T>(label: string, action: (draft: CalendarDocument) => T): T {
    const next = cloneDocument(this.doc);
    const result = action(next);
    next.revision += 1;
    this.undoStack.push({ label, doc: this.doc });
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
    this.doc = next;
    this.projection = projectDocument(next);
    this.notify();
    return result;
  }

  merge(bundles: IncomingBundle[], resolution: MergeConflictResolution): MergeRunResult {
    const plan = planMerge(this.doc, bundles);
    const applied = this.run("导入日历", (draft) => applyMerge(draft, plan, bundles, resolution));
    return { plan, applied };
  }

  edit(plan: EditPlan, fields: EditFieldSet): number {
    return this.run("编辑事件", (draft) => applyEdit(draft, plan, fields));
  }

  remove(plan: DeletionPlan): number {
    return this.run(plan.scope === "series" ? "删除系列" : "删除事件", (draft) => applyDeletion(draft, plan));
  }

  timeEdit(plan: TimeEditPlan, label = "调整事件时间"): number {
    return this.run(label, (draft) => applyTimeEdit(draft, plan));
  }

  cancel(plan: CancelPlan): number {
    return this.run("取消单次课程", (draft) => applyCancel(draft, plan));
  }

  makeup(plan: MakeupPlan): string {
    return this.run("安排补课", (draft) => applyMakeup(draft, plan));
  }

  migrateSemester(plan: SemesterMigrationPlan): number {
    return this.run("学期迁移", (draft) => applySemesterMigration(draft, plan));
  }

  restoreSource(sourceId: string): number {
    return this.run("恢复原始数据", (draft) => restoreSourceOriginal(draft, sourceId));
  }

  addGroup(title: string): string {
    return this.run("新建课程组", (draft) => createGroup(draft, title).id);
  }

  renameGroup(groupId: string, title: string): void {
    this.run("重命名课程组", (draft) => renameGroup(draft, groupId, title));
  }

  deleteGroup(groupId: string): number {
    return this.run("删除课程组", (draft) => deleteGroup(draft, groupId));
  }

  assignGroup(occurrenceKeys: Iterable<string>, groupId: string | undefined): { updated: number; skipped: string[] } {
    const keys = [...occurrenceKeys];
    return this.run(groupId ? "加入课程组" : "移出课程组", (draft) => {
      const projection = projectDocument(draft);
      return assignOccurrencesToGroup(draft, projection, keys, groupId);
    });
  }

  removeSource(sourceId: string): boolean {
    return this.run("移除数据源", (draft) => removeSource(draft, sourceId));
  }

  updateSettings(patch: Parameters<typeof updateSettings>[1]): void {
    this.run("更新课表设置", (draft) => updateSettings(draft, patch));
  }

  replaceDocument(doc: CalendarDocument, label = "打开工作区"): void {
    this.undoStack.push({ label, doc: this.doc });
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
    this.doc = doc;
    this.projection = projectDocument(doc);
    this.notify();
  }

  undo(): boolean {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    this.redoStack.push({ label: entry.label, doc: this.doc });
    this.doc = entry.doc;
    this.projection = projectDocument(this.doc);
    this.notify();
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    this.undoStack.push({ label: entry.label, doc: this.doc });
    this.doc = entry.doc;
    this.projection = projectDocument(this.doc);
    this.notify();
    return true;
  }
}
