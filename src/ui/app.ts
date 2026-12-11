import { APP_VERSION } from "../core/types";
import { addDaysIso, mondayOfIso } from "../core/dates";
import { CalendarWorkspace } from "../calendar/workspace";
import { documentEventCount } from "../calendar/document";
import { planEdit, planDeletion } from "../calendar/edit";
import { planMerge, type IncomingBundle } from "../calendar/merge";
import { planCancel, planMakeup, planSemesterMigration, planTimeEdit, type TimeEditPlan } from "../calendar/time";
import { planOccurrenceDrop } from "../calendar/drag";
import { eventKeysForOccurrences } from "../calendar/project";
import { analyzeTimezoneConflicts, serializeDocument, serializeSourceCalendar, suggestedDocumentFileName } from "../calendar/serialize";
import { describeStorageError, loadWorkspace, saveArchivedDocument, saveWorkspace, serializeWorkspaceFile } from "../calendar/storage";
import type {
  CalendarDocument,
  CalendarSource,
  DocumentSettings,
  EditFieldSet,
  EditPlan,
  MergeConflictResolution,
  Occurrence,
  ProjectionResult,
  TimezoneConflict,
} from "../calendar/types";
import { importTimetableV2 } from "../calendar/import";
import { prepareImportFiles, type PrepareResult } from "./import-flow";
import { renderWeekRuler, renderWeek, maxSelectableWeek, currentWeek, type WeekHandlers } from "./week";
import { renderList, type ListHandlers } from "./list";
import { renderInspector } from "./inspector";
import { openSettingsDialog } from "./settings";
import { openInfoDialog } from "./info";
import { openArchiveDialog } from "./archive-dialog";
import { confirmDialog, promptDialog, showDialog, showToast } from "./dialogs";
import { downloadText, el, formatDate, qs } from "./dom";
import { claimHandoffFromLocation } from "../extension/web-claim";
import { readTericsHash } from "../v2/exchange";
import type { NormalizedTimetableV2 } from "../v2/types";
import { resolveSchoolUrl } from "../connectors/resolver/resolver";

type ViewMode = "week" | "list";

const workspace = new CalendarWorkspace();
let viewMode: ViewMode = "week";
let week = 1;
let selected = new Set<string>();
let expandedSeries = new Set<string>();
let inspectorOpen = false;
let filterQuery = "";
let menuOpen = false;
let importing = false;
let persistTimer: number | undefined;

const byId = <T extends HTMLElement = HTMLElement>(selector: string): T => qs<T>(selector);
const fileInput = qs<HTMLInputElement>("#file-input");
const versionLabel = qs("#version-label");
const saveState = qs<HTMLElement>("#save-state");
const undoButton = qs<HTMLButtonElement>("#undo-button");
const redoButton = qs<HTMLButtonElement>("#redo-button");
const menuButton = qs<HTMLButtonElement>("#menu-button");
const appMenu = qs<HTMLElement>("#app-menu");
const exportSelectedMenu = qs<HTMLButtonElement>("#menu-export-selected");
const emptyView = byId("#empty-view");
const workbenchView = byId("#workbench-view");
const docTitle = byId("#doc-title");
const docMeta = byId("#doc-meta");
const weekLabel = byId("#week-label");
const prevWeek = qs<HTMLButtonElement>("#prev-week");
const nextWeek = qs<HTMLButtonElement>("#next-week");
const weekRulerHost = byId("#week-ruler");
const weekHost = byId("#week-host");
const listHost = byId("#list-host");
const weekPanel = byId("#week-panel");
const listPanel = byId("#list-panel");
const weekEmpty = byId("#week-empty");
const weekNav = byId("#week-nav");
const conflictBanner = byId("#conflict-banner");
const conflictText = byId("#conflict-text");
const warningBanner = byId("#warning-banner");
const warningText = byId("#warning-text");
const selectionBar = byId("#selection-bar");
const selectionCount = byId("#selection-count");
const contextMenu = byId("#context-menu");
const dropOverlay = byId("#drop-overlay");
const filterInput = qs<HTMLInputElement>("#filter-input");

versionLabel.textContent = `v${APP_VERSION}`;

function currentProjection(): ProjectionResult {
  return workspace.snapshot;
}

function occurrencesFor(selectedKeys: ReadonlySet<string>): Occurrence[] {
  return currentProjection().occurrences.filter((occurrence) => selectedKeys.has(occurrence.key));
}

function pruneSelection(): void {
  const valid = new Set(currentProjection().occurrences.map((occurrence) => occurrence.key));
  for (const key of [...selected]) if (!valid.has(key)) selected.delete(key);
}

function filterOccurrences(projection: ProjectionResult): ProjectionResult {
  const query = filterQuery.trim().toLowerCase();
  if (!query) return projection;
  const occurrences = projection.occurrences.filter((occurrence) =>
    [occurrence.summary, occurrence.location, occurrence.teacher, occurrence.sourceTitle]
      .filter(Boolean)
      .some((value) => value!.toLowerCase().includes(query)),
  );
  return { ...projection, occurrences };
}

let saveFlashTimer = 0;

function flashSaveState(text: string): void {
  window.clearTimeout(saveFlashTimer);
  saveState.textContent = text;
  saveFlashTimer = window.setTimeout(() => {
    saveState.textContent = "";
  }, 2400);
}

function schedulePersist(): void {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    window.clearTimeout(saveFlashTimer);
    saveState.textContent = "保存中…";
    saveWorkspace(workspace.document)
      .then(() => {
        flashSaveState("已保存");
      })
      .catch((error: unknown) => {
        saveState.textContent = "本机保存失败";
        showToast(error instanceof Error ? error.message : String(error), "error");
      });
  }, 350);
}

function render(): void {
  pruneSelection();
  const doc = workspace.document;
  const projection = currentProjection();
  const hasContent = doc.sources.length > 0;
  emptyView.hidden = hasContent;
  workbenchView.hidden = !hasContent;
  document.body.classList.toggle("is-empty", !hasContent);

  undoButton.disabled = !workspace.canUndo;
  redoButton.disabled = !workspace.canRedo;
  saveState.hidden = !hasContent;
  undoButton.title = workspace.undoLabel ? `撤销：${workspace.undoLabel} (Ctrl+Z)` : "撤销 (Ctrl+Z)";
  redoButton.title = workspace.redoLabel ? `重做：${workspace.redoLabel} (Ctrl+Shift+Z)` : "重做 (Ctrl+Shift+Z)";
  exportSelectedMenu.disabled = selected.size === 0;

  if (!hasContent) {
    selectionBar.hidden = true;
    conflictBanner.hidden = true;
    warningBanner.hidden = true;
    closeInspector();
    renderMenu();
    return;
  }

  const maxWeek = maxSelectableWeek(doc, projection);
  week = Math.max(1, Math.min(maxWeek, week));
  docTitle.textContent = doc.settings.title || "我的课表";
  docMeta.textContent = `${doc.sources.length} 个来源 · ${projection.occurrences.length} 个发生事件 · ${doc.groups.length} 个课程组`;

  const weekStart = addDaysIso(mondayOfIso(doc.settings.semesterStart), (week - 1) * 7);
  const weekEnd = addDaysIso(weekStart, 6);
  weekLabel.textContent = `第 ${week} 周 · ${formatDate(weekStart)}–${formatDate(weekEnd)}`;
  prevWeek.disabled = week <= 1;
  nextWeek.disabled = week >= maxWeek;

  qs<HTMLButtonElement>("#view-week").classList.toggle("is-active", viewMode === "week");
  qs<HTMLButtonElement>("#view-list").classList.toggle("is-active", viewMode === "list");
  qs<HTMLButtonElement>("#view-week").setAttribute("aria-selected", String(viewMode === "week"));
  qs<HTMLButtonElement>("#view-list").setAttribute("aria-selected", String(viewMode === "list"));
  weekPanel.hidden = viewMode !== "week";
  listPanel.hidden = viewMode !== "list";
  weekNav.hidden = viewMode !== "week";

  const filtered = filterOccurrences(projection);
  weekRulerHost.replaceChildren(renderWeekRuler(doc, projection, week, weekHandlers));

  if (viewMode === "week") {
    weekHost.replaceChildren(renderWeek(doc, filtered, { week, today: new Date() }, selected, weekHandlers));
    const dates = new Set(Array.from({ length: 7 }, (_, index) => addDaysIso(weekStart, index)));
    const hasWeekEvents = filtered.occurrences.some((occurrence) => dates.has(occurrence.start.date));
    weekEmpty.hidden = hasWeekEvents;
    listHost.replaceChildren();
  } else {
    listHost.replaceChildren(renderList(doc, filtered, selected, listHandlers));
    weekHost.replaceChildren();
    weekEmpty.hidden = true;
  }

  const conflicts = projection.conflicts.length;
  conflictBanner.hidden = conflicts === 0;
  if (conflicts > 0) {
    conflictText.textContent = `检测到 ${conflicts} 组时间冲突`;
  }

  warningBanner.hidden = projection.warnings.length === 0;
  if (projection.warnings.length > 0) {
    warningText.textContent = `有 ${projection.warnings.length} 条解析或重复规则提示`;
  }

  selectionBar.hidden = selected.size === 0;
  selectionCount.textContent = `已选 ${selected.size} 个事件`;

  if (inspectorOpen && selected.size > 0) {
    const current = document.getElementById("inspector");
    const node = renderInspector({
      doc,
      projection,
      selected: occurrencesFor(selected),
      handlers: inspectorHandlers,
    });
    node.hidden = false;
    current?.replaceWith(node);
  } else {
    closeInspector();
  }
  renderMenu();
}

function closeInspector(): void {
  inspectorOpen = false;
  const current = document.getElementById("inspector") as HTMLElement | null;
  if (current) current.hidden = true;
}

function renderMenu(): void {
  appMenu.hidden = !menuOpen;
  menuButton.setAttribute("aria-expanded", String(menuOpen));
  exportSelectedMenu.disabled = selected.size === 0;
  const hasDoc = workspace.document.sources.length > 0;
  for (const id of [
    "menu-save-workspace",
    "menu-import",
    "menu-export-all",
    "menu-export-selected",
    "menu-settings",
    "menu-migrate",
    "menu-recompute",
    "menu-restore",
    "menu-week-info",
  ]) {
    const item = document.getElementById(id);
    if (item) item.hidden = !hasDoc;
  }
}

function openInspector(): void {
  if (selected.size === 0) {
    showToast("请先选择事件");
    return;
  }
  inspectorOpen = true;
  render();
  window.requestAnimationFrame(() => {
    const focus = document.getElementById("inspector-summary") as HTMLElement | null;
    focus?.focus();
  });
}

function toggleMenu(force?: boolean): void {
  menuOpen = force ?? !menuOpen;
  renderMenu();
}

function handleOccurrenceSelect(occurrence: Occurrence, event: MouseEvent): void {
  if (event.shiftKey || event.ctrlKey || event.metaKey) {
    if (selected.has(occurrence.key)) selected.delete(occurrence.key);
    else selected.add(occurrence.key);
  } else {
    selected = new Set([occurrence.key]);
  }
  render();
}

function handleSeriesSelect(series: Occurrence[], event: MouseEvent): void {
  const keys = series.map((occurrence) => occurrence.key);
  const allSelected = keys.every((key) => selected.has(key));
  if (event.shiftKey || event.ctrlKey || event.metaKey) {
    for (const key of keys) {
      if (allSelected) selected.delete(key);
      else selected.add(key);
    }
  } else {
    selected = new Set(keys);
  }
  render();
}

function openInspectorFor(occurrence: Occurrence): void {
  const projection = currentProjection();
  let group = [occurrence];
  if (occurrence.meetingId) {
    group = projection.occurrences.filter(
      (item) => item.sourceId === occurrence.sourceId && item.meetingId === occurrence.meetingId,
    );
  } else if (occurrence.recurring) {
    group = projection.occurrences.filter(
      (item) => item.sourceId === occurrence.sourceId && item.uid === occurrence.uid,
    );
  }
  selected = new Set(group.map((item) => item.key));
  inspectorOpen = true;
  render();
}

const weekHandlers: WeekHandlers = {
  onSelect: handleOccurrenceSelect,
  onOpen: openInspectorFor,
  onContext: openContextMenu,
  onWeekChange: (nextWeek) => {
    week = nextWeek;
    render();
  },
  onDrop: handleOccurrenceDrop,
  onDropCancelled: () => showToast("已取消拖动，课程未修改"),
};

const listHandlers: ListHandlers = {
  onSelectSeries: handleSeriesSelect,
  onSelect: handleOccurrenceSelect,
  onOpen: openInspectorFor,
  onContext: openContextMenu,
  onToggleSeries: (key) => {
    if (expandedSeries.has(key)) expandedSeries.delete(key);
    else expandedSeries.add(key);
    render();
  },
  expanded: expandedSeries,
};

const inspectorHandlers = {
  onSave: saveEdit,
  onDelete: () => requestDelete("instance"),
  onAssignGroup: (groupId: string | undefined) => assignGroup(groupId),
  onCreateGroup: () => createGroupForSelection(),
  onClose: () => {
    closeInspector();
    render();
  },
};

function saveEdit(fields: EditFieldSet, scope: "series" | "instance" = "series"): void {
  if (Object.keys(fields).length === 0) {
    showToast("没有需要保存的修改");
    return;
  }
  let plan: EditPlan;
  try {
    plan = planEdit(workspace.document, currentProjection(), selected, fields, { scope });
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
    return;
  }
  if (plan.blocked.length > 0) {
    showToast(plan.blocked[0]!.reason, "error");
    return;
  }
  const apply = (): void => {
    try {
      const count = workspace.edit(plan, fields);
      showToast(`已更新 ${count} 个事件（可撤销）`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), "error");
    }
  };
  if (plan.eventCount > 1 || plan.warnings.length > 0) {
    const details = el("div", { class: "confirm-body" });
    details.append(
      el("p", {
        text:
          plan.scope === "instance"
            ? `将只修改选中的 ${plan.eventCount} 个实例，并保留系列中的其他发生。`
            : `将修改 ${plan.eventCount} 个 VEVENT，其中 ${plan.seriesCount} 个是重复系列的主事件或例外。`,
      }),
      el("ul", { class: "sync-warnings" }, plan.warnings.map((warning) => el("li", { text: warning }))),
      el("p", {
        class: "field-hint",
        text: plan.scope === "instance" ? "单次修改会创建 RECURRENCE-ID 例外事件。" : "重复系列的整体修改会影响该系列在学期内的所有发生实例。",
      }),
    );
    void confirmDialog({
      title: "确认编辑范围",
      message: plan.scope === "instance" ? "仅修改选中的单次发生实例。" : "批量或系列编辑会写入 VEVENT 主事件。",
      details,
      confirmLabel: "应用修改",
    }).then((ok) => {
      if (ok) apply();
    });
    return;
  }
  apply();
}

function chooseMoveScope(occurrence: Occurrence, date: string, periodIndex: number): Promise<"instances" | "series" | null> {
  return new Promise((resolve) => {
    let settled = false;
    let handle: ReturnType<typeof showDialog>;
    const finish = (value: "instances" | "series" | null): void => {
      if (settled) return;
      settled = true;
      handle.close();
      resolve(value);
    };
    const body = el("div", { class: "confirm-body" });
    body.append(
      el("p", { text: `「${occurrence.summary}」属于重复系列。拖动到 ${formatDate(date)} 第 ${periodIndex} 节，要如何应用？` }),
      el("ul", { class: "sync-warnings" }, [
        el("li", { text: "仅此次：写入 RECURRENCE-ID 例外，系列其他发生保持不变。" }),
        el("li", { text: "整个系列：平移该系列的全部发生，保留原 UID 与重复规则。" }),
      ]),
    );
    const footer = el("div", { class: "dialog-actions" }, [
      actionButton("取消", "secondary-button", () => finish(null)),
      actionButton("整个系列", "secondary-button", () => finish("series")),
      actionButton("仅此次", "primary-button", () => finish("instances")),
    ]);
    handle = showDialog({
      title: "移动重复课程",
      body,
      footer,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });
  });
}

function handleOccurrenceDrop(occurrenceKey: string, date: string, periodIndex: number): void {
  void (async () => {
    const occurrence = currentProjection().occurrences.find((item) => item.key === occurrenceKey);
    if (!occurrence) {
      showToast("要移动的课程已不存在", "error");
      return;
    }
    try {
      planOccurrenceDrop(workspace.document, currentProjection(), occurrenceKey, date, periodIndex, "instances");
      let scope: "instances" | "series" = "instances";
      if (occurrence.recurring) {
        const choice = await chooseMoveScope(occurrence, date, periodIndex);
        if (!choice) return;
        scope = choice;
      }
      const plan = planOccurrenceDrop(workspace.document, currentProjection(), occurrenceKey, date, periodIndex, scope);
      if (plan.blocked.length > 0) {
        showToast(plan.blocked[0]!, "error");
        return;
      }
      if (plan.entries.length === 0) {
        showToast(plan.warnings[0] ?? "课程位置没有变化", "error");
        return;
      }
      selected = new Set([occurrenceKey]);
      const count = workspace.timeEdit(plan, "拖动课程");
      showToast(`已移动「${occurrence.summary}」到 ${formatDate(date)} 第 ${periodIndex} 节${count > 0 ? "（可撤销）" : ""}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), "error");
    }
  })();
}

function requestDelete(scope: "instance" | "series" = "instance"): void {
  if (selected.size === 0) return;
  const plan = planDeletion(workspace.document, currentProjection(), selected, { scope });
  if (plan.eventCount === 0) {
    showToast("选中事件已不存在", "error");
    return;
  }
  const details = el("div", { class: "confirm-body" });
  const list = el("ul", { class: "sync-warnings" });
  if (plan.scope === "series") {
    list.append(el("li", { text: `将删除 ${plan.eventCount} 个重复系列的全部 VEVENT（含例外），覆盖 ${plan.occurrenceKeys.length} 个发生事件` }));
  } else {
    list.append(el("li", { text: `将执行 ${plan.eventCount} 条删除或排除操作（覆盖 ${plan.occurrenceKeys.length} 个发生事件）` }));
    if (plan.excludedCount > 0) {
      list.append(el("li", { text: `其中 ${plan.excludedCount} 个重复实例会写入 EXDATE，系列其余发生保留` }));
    }
  }
  if (plan.dateRange) list.append(el("li", { text: `日期范围：${plan.dateRange.from} 至 ${plan.dateRange.to}` }));
  if (plan.groupTitles.length > 0) list.append(el("li", { text: `涉及课程组：${plan.groupTitles.join("、")}` }));
  list.append(el("li", { text: "原始文件备份仍保留在数据源中；删除可通过撤销恢复。" }));
  details.append(el("p", { text: "删除会直接修改本地 ICS 文档中的 VEVENT，不会改动你的原始备份文件。" }), list);
  void confirmDialog({
    title: plan.scope === "series" ? "删除整个重复系列" : "删除选中事件",
    message: plan.scope === "series" ? `确定删除 ${plan.eventCount} 个重复系列吗？` : `确定删除 ${plan.occurrenceKeys.length} 个发生事件吗？`,
    details,
    confirmLabel: "删除",
    danger: true,
  }).then((ok) => {
    if (!ok) return;
    const removed = workspace.remove(plan);
    selected.clear();
    inspectorOpen = false;
    showToast(`已删除 ${removed} 个事件（可撤销）`);
  });
}

function assignGroup(groupId: string | undefined): void {
  if (selected.size === 0) {
    showToast("请先选择事件");
    return;
  }
  try {
    const result = workspace.assignGroup(selected, groupId);
    const skipped = result.skipped.length > 0 ? `，${result.skipped.length} 个事件跳过` : "";
    showToast(`已更新 ${result.updated} 个事件的分组${skipped}`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  }
}

function createGroupForSelection(): void {
  void promptDialog({
    title: "新建课程组",
    label: "课程组名称",
    placeholder: "例如：必修 / 专业选修 / 实验",
    confirmLabel: "创建",
  }).then((title) => {
    if (!title) return;
    try {
      const groupId = workspace.addGroup(title);
      if (selected.size > 0) {
        const result = workspace.assignGroup(selected, groupId);
        showToast(`已创建「${title}」并加入 ${result.updated} 个事件`);
      } else {
        showToast(`已创建课程组「${title}」`);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), "error");
    }
  });
}

function openGroupDialog(): void {
  if (selected.size === 0) {
    showToast("请先选择事件");
    return;
  }
  const doc = workspace.document;
  const body = el("div", { class: "settings-body" });
  const select = el("select", { class: "select-input", attrs: { id: "group-select" } });
  select.append(el("option", { attrs: { value: "" }, text: "移出课程组" }));
  for (const group of doc.groups) select.append(el("option", { attrs: { value: group.id }, text: group.title }));
  const input = el("input", {
    class: "text-input",
    attrs: { type: "text", maxlength: 80, placeholder: "或输入新组名称", id: "group-new" },
  });
  body.append(
    el("p", { class: "dialog-desc", text: `将 ${selected.size} 个选中事件调整分组。外部 ICS 不会按名称自动合并。` }),
    el("label", { class: "field" }, [el("span", { class: "field-label", text: "现有课程组" }), select]),
    el("label", { class: "field" }, [el("span", { class: "field-label", text: "新建课程组" }), input]),
  );
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton("应用分组", "primary-button", () => {
      const newTitle = input.value.trim();
      try {
        const groupId = newTitle ? workspace.addGroup(newTitle) : select.value || undefined;
        const result = workspace.assignGroup(selected, groupId);
        showToast(`已更新 ${result.updated} 个事件的分组`);
        handle.close();
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
      }
    }),
  ]);
  handle = showDialog({ title: "调整课程组", body, footer });
}

function applyTimePlan(plan: TimeEditPlan, label?: string): void {
  const run = (): void => {
    try {
      const changed = workspace.timeEdit(plan, label);
      showToast(`已调整 ${changed} 个事件（可撤销）`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), "error");
    }
  };
  if (plan.entries.length === 1 && plan.scope !== "series" && plan.warnings.length === 0) {
    run();
    return;
  }
  const details = el("div", { class: "confirm-body" });
  details.append(
    el("p", {
      text: `将更新 ${plan.entries.length} 个事件${plan.scope === "series" ? "（整个重复系列，含例外）" : "（单次发生或独立事件）"}。`,
    }),
  );
  if (plan.warnings.length > 0) {
    details.append(el("ul", { class: "sync-warnings" }, plan.warnings.map((warning) => el("li", { text: warning }))));
  }
  details.append(el("p", { class: "field-hint", text: plan.scope === "series" ? "系列修改会平移重复规则和已有例外。" : "单次修改会创建 RECURRENCE-ID 例外事件。" }));
  void confirmDialog({
    title: "确认时间调整",
    message: "时间调整会写入本地 ICS 文档，可通过撤销恢复。",
    details,
    confirmLabel: "应用调整",
  }).then((ok) => {
    if (ok) run();
  });
}

function openTimeDialog(options: { recompute?: boolean } = {}): void {
  if (selected.size === 0) {
    showToast("请先选择要调整的事件", "error");
    return;
  }
  const doc = workspace.document;
  const projection = currentProjection();
  const picked = occurrencesFor(selected);
  const hasRecurring = picked.some((occurrence) => occurrence.recurring);
  const body = el("div", { class: "settings-body" });
  body.append(
    el("p", {
      class: "dialog-desc",
      text: options.recompute
        ? "按当前作息制度把结构化事件重算为节次时间；节次取自事件的 DESCRIPTION 或名称中的节次信息。"
        : "可以修改日期、起止时间或按天平移。单次修改只影响一个发生；整个系列平移会同时移动重复规则与已有例外。",
    }),
  );
  const dateInput = el("input", { class: "text-input", attrs: { type: "date", id: "time-date" } });
  const shiftInput = el("input", {
    class: "text-input",
    attrs: { type: "number", step: 1, value: "0", id: "time-shift", "aria-label": "平移天数" },
  });
  const startInput = el("input", { class: "text-input", attrs: { type: "time", id: "time-start" } });
  const endInput = el("input", { class: "text-input", attrs: { type: "time", id: "time-end" } });
  const recompute = el("input", { attrs: { type: "checkbox", id: "time-recompute" } });
  recompute.checked = options.recompute ?? false;
  const syncRecompute = (): void => {
    startInput.disabled = recompute.checked;
    endInput.disabled = recompute.checked;
  };
  recompute.addEventListener("change", syncRecompute);
  syncRecompute();
  let scopeSelect: HTMLSelectElement | undefined;
  if (hasRecurring) {
    scopeSelect = el("select", { class: "select-input", attrs: { id: "time-scope", "aria-label": "调整范围" } });
    scopeSelect.append(
      el("option", { attrs: { value: "instances" }, text: "仅调整选中实例" }),
      el("option", { attrs: { value: "series" }, text: "整个重复系列" }),
    );
  }
  body.append(
    el("label", { class: "field" }, [el("span", { class: "field-label", text: "新日期（留空则不平移）" }), dateInput]),
    el("label", { class: "field" }, [
      el("span", { class: "field-label", text: "平移天数（正数向后、负数向前）" }),
      shiftInput,
    ]),
    el("div", { class: "field-row" }, [
      el("label", { class: "field" }, [el("span", { class: "field-label", text: "开始时间（留空不修改）" }), startInput]),
      el("label", { class: "field" }, [el("span", { class: "field-label", text: "结束时间（留空自动保持时长）" }), endInput]),
    ]),
    el("label", { class: "check-field" }, [
      recompute,
      el("span", { text: "按当前作息制度重算开始与结束时间" }),
    ]),
  );
  if (scopeSelect) {
    body.append(el("label", { class: "field" }, [el("span", { class: "field-label", text: "调整范围" }), scopeSelect]));
  }
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton(options.recompute ? "按作息重算" : "应用时间调整", "primary-button", () => {
      if (!recompute.checked) {
        for (const [input, label] of [
          [startInput, "开始时间"],
          [endInput, "结束时间"],
        ] as const) {
          if (input.value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.value)) {
            showToast(`${label}格式无效`, "error");
            return;
          }
        }
      }
      const shiftDays = Number(shiftInput.value || "0");
      if (!Number.isInteger(shiftDays)) {
        showToast("平移天数必须是整数", "error");
        return;
      }
      let plan: TimeEditPlan;
      try {
        plan = planTimeEdit(doc, projection, selected, {
          date: dateInput.value || undefined,
          shiftDays,
          startTime: recompute.checked ? undefined : startInput.value || undefined,
          endTime: recompute.checked ? undefined : endInput.value || undefined,
          recomputePeriods: recompute.checked,
          scope: scopeSelect?.value === "series" ? "series" : "instances",
        });
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
        return;
      }
      if (plan.blocked.length > 0) {
        showToast(plan.blocked[0]!, "error");
        return;
      }
      if (plan.entries.length === 0) {
        showWarnings("没有可调整的事件", plan.warnings.length > 0 ? plan.warnings : ["选中的事件没有可调整的时间。"]);
        return;
      }
      handle.close();
      applyTimePlan(plan, options.recompute ? "按作息重算课程时间" : undefined);
    }),
  ]);
  handle = showDialog({
    title: options.recompute ? "按作息重算课程时间" : "调整事件时间",
    description: "本地 ICS 时间编辑",
    body,
    footer,
    className: "time-dialog",
  });
}

function requestCancel(): void {
  if (selected.size === 0) {
    showToast("请先选择要取消的事件", "error");
    return;
  }
  const plan = planCancel(workspace.document, currentProjection(), selected);
  if (plan.blocked.length > 0) {
    showToast(plan.blocked[0]!, "error");
    return;
  }
  if (plan.entries.length === 0) {
    showToast(plan.warnings[0] ?? "没有可取消的事件", "error");
    return;
  }
  const details = el("div", { class: "confirm-body" });
  details.append(
    el("p", { text: `将取消 ${plan.entries.length} 次发生事件。` }),
    el("p", { class: "field-hint", text: "取消会写入 STATUS:CANCELLED；事件仍保留在文档中并显示为已取消，可撤销。" }),
  );
  if (plan.warnings.length > 0) {
    details.append(el("ul", { class: "sync-warnings" }, plan.warnings.map((warning) => el("li", { text: warning }))));
  }
  void confirmDialog({
    title: "取消本次课程",
    message: "取消不会删除 VEVENT，而是标记为已取消。",
    details,
    confirmLabel: "取消本次",
    danger: true,
  }).then((ok) => {
    if (!ok) return;
    try {
      const changed = workspace.cancel(plan);
      showToast(`已取消 ${changed} 次事件（可撤销）`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), "error");
    }
  });
}

function openMakeupDialog(): void {
  const picked = occurrencesFor(selected);
  if (picked.length !== 1) {
    showToast("安排补课时只能选择 1 个事件", "error");
    return;
  }
  const base = picked[0]!;
  if (base.allDay) {
    showToast("全天事件暂不支持安排补课", "error");
    return;
  }
  const body = el("div", { class: "settings-body" });
  body.append(
    el("p", { class: "dialog-desc", text: `为「${base.summary}」创建一次新的补课事件，使用新的 UID，不影响原系列。` }),
  );
  const dateInput = el("input", { class: "text-input", attrs: { type: "date", value: base.start.date, id: "makeup-date" } });
  const startInput = el("input", { class: "text-input", attrs: { type: "time", value: base.start.time, id: "makeup-start" } });
  const endInput = el("input", { class: "text-input", attrs: { type: "time", value: base.end?.time ?? "", id: "makeup-end" } });
  body.append(
    el("label", { class: "field" }, [el("span", { class: "field-label", text: "补课日期" }), dateInput]),
    el("div", { class: "field-row" }, [
      el("label", { class: "field" }, [el("span", { class: "field-label", text: "开始时间" }), startInput]),
      el("label", { class: "field" }, [el("span", { class: "field-label", text: "结束时间" }), endInput]),
    ]),
  );
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton("创建补课", "primary-button", () => {
      const plan = planMakeup(currentProjection(), base.key, {
        date: dateInput.value,
        startTime: startInput.value || undefined,
        endTime: endInput.value || undefined,
      });
      if (plan.blocked.length > 0) {
        showToast(plan.blocked[0]!, "error");
        return;
      }
      try {
        const uid = workspace.makeup(plan);
        handle.close();
        showToast(`已创建补课事件（新 UID ${uid.slice(0, 18)}…，可撤销）`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
      }
    }),
  ]);
  handle = showDialog({ title: "安排补课", description: "创建独立补课事件", body, footer, className: "time-dialog" });
}

function openMigrationDialog(): void {
  const body = el("div", { class: "settings-body" });
  body.append(
    el("p", {
      class: "dialog-desc",
      text: "学期迁移会把所有事件日期整体平移到新学期第 1 周，并同步调整重复规则与例外；不支持平移的重复规则会阻止迁移。",
    }),
  );
  const dateInput = el("input", {
    class: "text-input",
    attrs: { type: "date", value: workspace.document.settings.semesterStart, id: "migrate-start" },
  });
  const preview = el("dl", { class: "meta-grid" });
  const warnList = el("ul", { class: "sync-warnings" });
  const update = (): void => {
    preview.replaceChildren();
    warnList.replaceChildren();
    const plan = planSemesterMigration(workspace.document, dateInput.value);
    preview.append(
      el("dt", { text: "新学期第 1 周" }),
      el("dd", { text: plan.newStart || "—" }),
      el("dt", { text: "日期平移" }),
      el("dd", { text: `${plan.shiftDays} 天` }),
      el("dt", { text: "涉及事件" }),
      el("dd", { text: String(plan.eventCount) }),
    );
    for (const warning of [...plan.blocked.map((text) => `无法迁移：${text}`), ...plan.warnings]) {
      warnList.append(el("li", { text: warning }));
    }
  };
  dateInput.addEventListener("change", update);
  update();
  body.append(
    el("label", { class: "field" }, [el("span", { class: "field-label", text: "新学期开始日期（非周一自动对齐）" }), dateInput]),
    preview,
    warnList,
  );
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton("执行学期迁移", "primary-button", () => {
      const plan = planSemesterMigration(workspace.document, dateInput.value);
      if (plan.blocked.length > 0) {
        showToast(plan.blocked[0]!, "error");
        return;
      }
      try {
        const moved = workspace.migrateSemester(plan);
        week = currentWeek(workspace.document);
        handle.close();
        showToast(`已迁移 ${moved} 个事件到新的学期开始日期（可撤销）`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
      }
    }),
  ]);
  handle = showDialog({ title: "学期迁移", description: "整体平移日历日期", body, footer, className: "time-dialog" });
}

function openRestoreDialog(): void {
  const doc = workspace.document;
  if (doc.sources.length === 0) {
    showToast("还没有可恢复的数据源", "error");
    return;
  }
  const body = el("div", { class: "settings-body" });
  body.append(
    el("p", {
      class: "dialog-desc",
      text: "恢复会用导入时的原始文本重建该数据源，丢弃之后的本地编辑；其他数据源不受影响。该操作可通过撤销恢复。",
    }),
  );
  const select = el("select", { class: "select-input", attrs: { id: "restore-source" } });
  for (const source of doc.sources) {
    select.append(el("option", { attrs: { value: source.id }, text: `${source.title}（${source.stats.events} 个事件）` }));
  }
  body.append(el("label", { class: "field" }, [el("span", { class: "field-label", text: "选择数据源" }), select]));
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton("恢复原始数据（丢弃本地修改）", "danger-text-button", () => {
      const sourceId = select.value;
      const source = doc.sources.find((entry) => entry.id === sourceId);
      if (!source) return;
      try {
        const restored = workspace.restoreSource(sourceId);
        handle.close();
        showToast(`已从导入原文恢复「${source.title}」（${restored} 个事件，可撤销）`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
      }
    }),
  ]);
  handle = showDialog({ title: "恢复导入原始数据", description: "重建数据源", body, footer, className: "time-dialog" });
}

function openContextMenu(occurrence: Occurrence, event: MouseEvent): void {
  if (!selected.has(occurrence.key)) {
    selected = new Set([occurrence.key]);
    render();
  }
  contextMenu.replaceChildren();
  const addItem = (label: string, action: () => void, danger = false): void => {
    const item = el("button", { text: label, attrs: { type: "button", role: "menuitem" } });
    if (danger) item.classList.add("danger");
    item.addEventListener("click", () => {
      closeContextMenu();
      action();
    });
    contextMenu.append(item);
  };
  addItem("查看与编辑", openInspector);
  addItem("调整时间…", () => openTimeDialog());
  if (occurrencesFor(selected).some((item) => item.recurring)) {
    addItem("取消本次课程…", requestCancel);
  }
  if (selected.size === 1) {
    addItem("安排补课…", openMakeupDialog);
  }
  addItem("调整课程组…", openGroupDialog);
  if (occurrencesFor(selected).some((item) => item.groupId)) {
    addItem("移出课程组", () => assignGroup(undefined));
  }
  addItem("导出选中事件", () => exportIcs("selected"));
  addItem("删除事件…", () => requestDelete("instance"), true);
  if (occurrencesFor(selected).some((item) => item.recurring)) {
    addItem("删除整个系列…", () => requestDelete("series"), true);
  }
  contextMenu.hidden = false;
  const width = contextMenu.offsetWidth;
  const height = contextMenu.offsetHeight;
  contextMenu.style.left = `${Math.max(6, Math.min(event.clientX, window.innerWidth - width - 8))}px`;
  contextMenu.style.top = `${Math.max(6, Math.min(event.clientY, window.innerHeight - height - 8))}px`;
}

function closeContextMenu(): void {
  contextMenu.hidden = true;
}

function openWeekInfo(): void {
  const doc = workspace.document;
  const projection = currentProjection();
  const weekStart = addDaysIso(mondayOfIso(doc.settings.semesterStart), (week - 1) * 7);
  const start = weekStart;
  const end = addDaysIso(weekStart, 6);
  const occurrences = projection.occurrences.filter((occurrence) => occurrence.start.date >= start && occurrence.start.date <= end);
  const conflicts = projection.conflicts.filter((conflict) => conflict.date >= start && conflict.date <= end);
  const body = el("div", { class: "settings-body" });
  const summary = el("dl", { class: "meta-grid" });
  summary.append(
    el("dt", { text: "日期" }),
    el("dd", { text: `${start} 至 ${end}` }),
    el("dt", { text: "发生事件" }),
    el("dd", { text: String(occurrences.length) }),
    el("dt", { text: "时间冲突" }),
    el("dd", { text: String(conflicts.length) }),
  );
  body.append(summary);
  if (occurrences.length === 0) {
    body.append(el("p", { class: "empty-note", text: "这一周没有事件。" }));
  } else {
    const list = el("ul", { class: "sync-warnings" });
    for (const occurrence of occurrences.slice(0, 30)) {
      list.append(
        el("li", {
          text: `${occurrence.start.date.slice(5)} ${occurrence.start.time || "全天"} · ${occurrence.summary}${occurrence.location ? ` · ${occurrence.location}` : ""}`,
        }),
      );
    }
    if (occurrences.length > 30) list.append(el("li", { text: `…另有 ${occurrences.length - 30} 个事件` }));
    body.append(list);
  }
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("关闭", "secondary-button", () => handle.close()),
  ]);
  handle = showDialog({ title: `第 ${week} 周概览`, body, footer });
}

function showConflicts(): void {
  const keys = new Set(currentProjection().conflicts.flatMap((conflict) => conflict.keys));
  if (keys.size === 0) {
    showToast("没有检测到时间冲突");
    return;
  }
  selected = keys;
  inspectorOpen = true;
  viewMode = "list";
  render();
  showToast(`已选中 ${keys.size} 个冲突事件；可在检查器中批量调整`);
}

function exportIcs(mode: "all" | "selected"): void {
  const doc = workspace.document;
  if (doc.sources.length === 0) {
    showToast("还没有可导出的事件", "error");
    return;
  }
  let keys: Set<string> | undefined;
  if (mode === "selected") {
    if (selected.size === 0) {
      showToast("请先选择要导出的事件", "error");
      return;
    }
    keys = eventKeysForOccurrences(currentProjection().occurrences, selected);
    if (keys.size === 0) {
      showToast("选中事件没有可导出的 VEVENT", "error");
      return;
    }
  }
  const timezoneConflicts = analyzeTimezoneConflicts(doc);
  if (timezoneConflicts.length > 0) {
    openTimezoneConflictDialog(mode, keys, timezoneConflicts);
    return;
  }
  runExport(mode, keys);
}

function runExport(mode: "all" | "selected", keys?: Set<string>, timezonePolicy?: "first"): void {
  const doc = workspace.document;
  try {
    const result = serializeDocument(
      doc,
      mode === "selected" ? { mode: "selected", selectedEventKeys: keys, timezonePolicy } : { mode: "all", timezonePolicy },
    );
    if (result.eventCount === 0) {
      showToast("没有可导出的事件", "error");
      return;
    }
    const base = suggestedDocumentFileName(doc);
    const fileName = mode === "selected" ? base.replace(/\.ics$/i, "-选中.ics") : base;
    downloadText(fileName, result.text, "text/calendar;charset=utf-8");
    showToast(`已导出 ${result.eventCount} 个事件`);
    if (result.warnings.length > 0) showWarnings("导出提示", result.warnings);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  }
}

function openTimezoneConflictDialog(mode: "all" | "selected", keys: Set<string> | undefined, conflicts: TimezoneConflict[]): void {
  let handle: ReturnType<typeof showDialog>;
  const body = el("div", { class: "settings-body" });
  body.append(
    el("p", {
      text: "不同来源对同一时区给出了不同定义。为避免把事件导出到错误的时间，导出已被暂时阻止。请选择一种明确的处理方式。",
    }),
  );
  const list = el("ul", { class: "sync-conflicts" });
  for (const conflict of conflicts) {
    const samples = conflict.samples.length > 0 ? `；例如：${conflict.samples.join("、")}` : "";
    list.append(
      el("li", {
        text: `${conflict.tzid} · 来源：${conflict.sourceTitles.join("、")} · 影响 ${conflict.affectedEvents} 个事件${samples}`,
      }),
    );
  }
  body.append(list);
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton("分别导出各来源", "secondary-button", () => {
      handle.close();
      exportSourcesSeparately();
    }),
    actionButton("保留第一份定义并导出", "primary-button", () => {
      handle.close();
      runExport(mode, keys, "first");
    }),
  ]);
  handle = showDialog({ title: "时区定义冲突", body, footer, className: "confirm-dialog" });
}

function exportSourcesSeparately(): void {
  const doc = workspace.document;
  const sources = doc.sources.filter((source) => source.stats.events > 0);
  if (sources.length === 0) {
    showToast("没有含事件的来源可导出", "error");
    return;
  }
  for (const source of sources) {
    const safe = source.title.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").slice(0, 60) || "terics-source";
    downloadText(`${safe}.ics`, serializeSourceCalendar(source), "text/calendar;charset=utf-8");
  }
  showToast(`已分别导出 ${sources.length} 个来源，请勿将它们合并导入`);
}

function actionButton(label: string, className: string, onClick: () => void | Promise<void>): HTMLButtonElement {
  const node = el("button", { class: className, text: label, attrs: { type: "button" } });
  node.addEventListener("click", () => void onClick());
  return node;
}

function showWarnings(title: string, warnings: string[]): void {
  let handle: ReturnType<typeof showDialog>;
  const body = el("div", { class: "settings-body" });
  const list = el("ul", { class: "sync-warnings" });
  for (const warning of warnings) list.append(el("li", { text: warning }));
  body.append(list);
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("关闭", "secondary-button", () => handle.close()),
  ]);
  handle = showDialog({ title, body, footer });
}

function saveWorkspaceFile(): void {
  const doc = workspace.document;
  if (doc.sources.length === 0) {
    showToast("工作区为空，没有可保存的内容", "error");
    return;
  }
  try {
    const text = serializeWorkspaceFile(doc);
    const safe = (doc.settings.title || "terics").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").slice(0, 60);
    downloadText(`${safe}-workspace.json`, text, "application/json");
    showToast("已下载工作区 JSON（含原始备份）");
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  }
}

async function snapshotCurrentSemester(): Promise<boolean> {
  const current = workspace.document;
  if (current.sources.length === 0) return true;
  try {
    await saveArchivedDocument(current);
    return true;
  } catch (error) {
    showToast(`切换前保存当前学期失败：${describeStorageError(error)}`, "error");
    return false;
  }
}

async function switchToDocument(doc: CalendarDocument, label: string): Promise<void> {
  if (!(await snapshotCurrentSemester())) throw new Error("当前学期未能保存，已取消切换");
  workspace.replaceDocument(doc, label);
  selected.clear();
  expandedSeries.clear();
  inspectorOpen = false;
  week = currentWeek(doc);
  viewMode = "week";
  showToast(label);
}

function pickFiles(): void {
  fileInput.value = "";
  fileInput.click();
}

function importOptions() {
  const settings = workspace.document.settings;
  return {
    semesterStart: settings.semesterStart,
    teachingWeeks: settings.teachingWeeks,
    timezone: settings.timezone,
    alarmMinutes: settings.alarmMinutes,
  };
}

async function handleFiles(files: File[]): Promise<void> {
  if (importing || files.length === 0) return;
  importing = true;
  toggleMenu(false);
  saveState.textContent = `正在解析 ${files.length} 个文件…`;
  try {
    const result = await prepareImportFiles(files, importOptions());
    await handlePrepared(result);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  } finally {
    importing = false;
    if (workspace.document.sources.length === 0) saveState.textContent = "";
  }
}

async function handlePrepared(result: PrepareResult): Promise<void> {
  if (result.workspaceCandidate) {
    const candidate = result.workspaceCandidate;
    const ok = await confirmDialog({
      title: "打开工作区文件？",
      message: "该 JSON 是完整的 terics 工作区，打开后会替换当前文档（当前文档可撤销恢复）。",
      details: el("ul", { class: "sync-warnings" }, [
        el("li", { text: `来源：${candidate.sources.length} 个` }),
        el("li", { text: `事件：${documentEventCount(candidate)} 个` }),
        el("li", { text: `修订：${candidate.revision}` }),
      ]),
      confirmLabel: "打开工作区",
    });
    if (!ok) {
      if (result.prepared.bundles.length === 0) return;
    } else {
      if (!(await snapshotCurrentSemester())) return;
      workspace.replaceDocument(candidate, "打开工作区");
      selected.clear();
      expandedSeries.clear();
      inspectorOpen = false;
      week = currentWeek(candidate);
      showToast("已打开工作区");
      return;
    }
  }

  if (result.prepared.bundles.length === 0) {
    if (result.errors.length === 0) showToast("没有发现可导入的事件", "error");
    else showWarnings("文件未导入", result.errors);
    return;
  }
  await previewMerge(result.prepared.bundles, result.prepared.labels, result.prepared.semesterStart, result.prepared.timetable, result.errors);
}

async function previewMerge(
  bundles: IncomingBundle[],
  labels: string[],
  semesterStart: string | undefined,
  timetable: NormalizedTimetableV2 | undefined,
  errors: string[],
): Promise<void> {
  const plan = planMerge(workspace.document, bundles);
  const body = el("div", { class: "settings-body" });
  const summary = el("dl", { class: "meta-grid" });
  summary.append(
    el("dt", { text: "待导入文件" }),
    el("dd", { text: labels.join("、") }),
    el("dt", { text: "事件总数" }),
    el("dd", { text: String(plan.eventCount) }),
    el("dt", { text: "预计新增" }),
    el("dd", { text: String(plan.newEventCount) }),
    el("dt", { text: "重复文件" }),
    el("dd", { text: plan.duplicateFileHashes.length === 0 ? "无" : `${plan.duplicateFileHashes.length} 个（内容相同，将跳过）` }),
  );
  body.append(summary);

  if (errors.length > 0) {
    const errorBox = el("div", { class: "sync-warning-box" });
    errorBox.append(el("h4", { text: "部分文件未导入" }), el("ul", { class: "sync-warnings" }, errors.map((error) => el("li", { text: error }))));
    body.append(errorBox);
  }

  if (plan.duplicates.length > 0) {
    const duplicates = el("div", { class: "sync-warning-box" });
    duplicates.append(el("h4", { text: `内容完全相同的事件（${plan.duplicates.length} 个，将跳过）` }));
    duplicates.append(
      el("ul", { class: "sync-warnings" }, plan.duplicates.slice(0, 8).map((duplicate) => el("li", { text: `${duplicate.summary} · ${duplicate.date} · ${duplicate.uid}` }))),
    );
    if (plan.duplicates.length > 8) duplicates.append(el("p", { class: "field-hint", text: `…另有 ${plan.duplicates.length - 8} 个重复事件` }));
    body.append(duplicates);
  }

  let resolution: MergeConflictResolution = "skip";
  if (plan.conflicts.length > 0) {
    const conflictBox = el("div", { class: "sync-conflict-box" });
    conflictBox.append(el("h4", { text: `UID 冲突（${plan.conflicts.length} 个）` }));
    const list = el("ul", { class: "sync-conflicts" });
    const reasonLabels: Record<string, string> = { start: "开始时间不同", content: "内容已变更", exception: "新增例外事件" };
    for (const conflict of plan.conflicts.slice(0, 8)) {
      const source = conflict.existingSourceTitle ? `（现有来源：${conflict.existingSourceTitle}）` : "";
      list.append(el("li", { text: `${conflict.summary} · ${conflict.date} · 现有「${conflict.existingSummary}」${source} · ${reasonLabels[conflict.reason] ?? ""}` }));
    }
    if (plan.conflicts.length > 8) list.append(el("li", { text: `…另有 ${plan.conflicts.length - 8} 个冲突` }));
    const select = el("select", { class: "select-input", attrs: { id: "merge-resolution" } });
    select.append(
      el("option", { attrs: { value: "skip" }, text: "跳过冲突事件（推荐）" }),
      el("option", { attrs: { value: "replace" }, text: "用导入文件替换现有事件" }),
      el("option", { attrs: { value: "rename" }, text: "保留两者，为导入事件生成新 UID" }),
    );
    select.addEventListener("change", () => {
      resolution = select.value as MergeConflictResolution;
    });
    conflictBox.append(list, el("label", { class: "field" }, [el("span", { class: "field-label", text: "冲突处理" }), select]));
    body.append(conflictBox);
  }

  if (bundles.some((bundle) => bundle.source.warnings.length > 0)) {
    const warnings = el("div", { class: "sync-warning-box" });
    warnings.append(el("h4", { text: "导入提示" }));
    const list = el("ul", { class: "sync-warnings" });
    for (const bundle of bundles) for (const warning of bundle.source.warnings) list.append(el("li", { text: warning }));
    warnings.append(list);
    body.append(warnings);
  }

  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("取消", "secondary-button", () => handle.close()),
    actionButton(`导入 ${plan.newEventCount} 个新事件`, "primary-button", async () => {
      try {
        const wasEmpty = workspace.document.sources.length === 0;
        const run = workspace.merge(bundles, resolution);
        if (wasEmpty) {
          const patch: Partial<DocumentSettings> = {};
          if (semesterStart) patch.semesterStart = semesterStart;
          if (timetable?.term.termName) patch.title = timetable.term.termName;
          if (Object.keys(patch).length > 0) workspace.updateSettings(patch);
          week = currentWeek(workspace.document);
        }
        handle.close();
        selected.clear();
        inspectorOpen = false;
        const added = run.applied.addedEvents;
        const skipped = run.applied.skippedEvents;
        showToast(added > 0 ? `已导入 ${added} 个事件${skipped > 0 ? `，跳过 ${skipped} 个重复` : ""}` : "没有新增事件（重复文件或重复 UID 已跳过）");
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
      }
    }),
  ]);
  handle = showDialog({
    title: "导入预览",
    description: "导入不会强制把第三方 ICS 改成 Schema 2.0；原始事件行会保留。",
    body,
    footer,
    className: "merge-dialog",
  });
}

async function loadSample(): Promise<void> {
  if (importing) return;
  try {
    const response = await fetch("./samples/csv-sample.csv");
    if (!response.ok) throw new Error(`示例文件加载失败（HTTP ${response.status}）`);
    const text = await response.text();
    const file = new File([text], "csv-sample.csv", { type: "text/csv" });
    await handleFiles([file]);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  }
}

function downloadSource(source: CalendarSource): void {
  try {
    if (source.backup) {
      const binary = atob(source.backup.base64);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const blob = new Blob([bytes], { type: source.backup.mime || "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = source.backup.fileName || `${source.title}.ics`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
      return;
    }
    const text = serializeSourceCalendar(source);
    downloadText(`${source.title || "source"}.ics`, text, "text/plain;charset=utf-8");
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  }
}

function openSettings(): void {
  if (workspace.document.sources.length === 0) {
    showToast("先导入课表，再调整学期与数据源", "error");
    return;
  }
  openSettingsDialog(workspace.document, {
    onApply: (settings) => workspace.updateSettings(settings),
    onRemoveSource: async (sourceId) => {
      const source = workspace.document.sources.find((entry) => entry.id === sourceId);
      if (!source) return false;
      const ok = await confirmDialog({
        title: "移除数据源？",
        message: `将移除「${source.title}」及其 ${source.stats.events} 个事件；可通过撤销恢复。`,
        details: el("p", { class: "field-hint", text: "原始文件如果已下载则不受影响；工作区内的备份会随数据源一起移除。" }),
        confirmLabel: "移除",
        danger: true,
      });
      if (!ok) return false;
      const removed = workspace.removeSource(sourceId);
      if (removed) showToast("已移除数据源（可撤销）");
      return removed;
    },
    onDownloadSource: downloadSource,
    onRestoreSource: async (sourceId) => {
      const source = workspace.document.sources.find((entry) => entry.id === sourceId);
      if (!source) return false;
      const ok = await confirmDialog({
        title: "恢复导入原始数据？",
        message: `将用导入原文重建「${source.title}」，丢弃之后的本地编辑（可通过撤销恢复）。`,
        details: el("p", {
          class: "field-hint",
          text: "其他数据源与课程组不会受影响；原始文件备份保持不变。",
        }),
        confirmLabel: "恢复原始数据",
        danger: true,
      });
      if (!ok) return false;
      try {
        const restored = workspace.restoreSource(sourceId);
        showToast(`已恢复「${source.title}」（${restored} 个事件，可撤销）`);
        return true;
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
        return false;
      }
    },
  });
}

function openUrlDialog(): void {
  const body = el("div", { class: "settings-body" });
  const input = el("input", {
    class: "text-input",
    attrs: { type: "url", inputmode: "url", spellcheck: "false", placeholder: "https://jwxt.example.edu.cn/…", id: "url-input" },
  });
  const result = el("div", { class: "settings-sources", attrs: { hidden: true, "aria-live": "polite" } });
  const recognize = actionButton("识别学校", "primary-button", () => {
      try {
        const resolution = resolveSchoolUrl(input.value.trim());
        result.replaceChildren();
        const summary = el("dl", { class: "meta-grid" });
        summary.append(
          el("dt", { text: "学校" }),
          el("dd", { text: resolution.schoolName ?? "未识别" }),
          el("dt", { text: "系统" }),
          el("dd", { text: resolution.vendorLabel ?? resolution.vendor ?? "未知" }),
          el("dt", { text: "Connector" }),
          el("dd", { text: resolution.connectorId ?? "generic-dom" }),
          el("dt", { text: "置信度" }),
          el("dd", { text: `${Math.round(resolution.confidence * 100)}% · ${resolution.status}` }),
        );
        const actions = el("div", { class: "dialog-actions" });
        const open = el("a", {
          class: "secondary-button",
          text: "打开教务系统",
          attrs: { href: resolution.normalizedUrl, target: "_blank", rel: "noreferrer noopener" },
        });
        actions.append(open);
        const notes = el("ul", { class: "sync-warnings" }, [el("li", { text: resolution.nextAction }), ...resolution.evidence.map((item) => el("li", { text: item }))]);
        result.append(summary, notes, actions, el("p", { class: "field-hint", text: "Web 端不读取 Cookie 或密码；登录后请使用浏览器扩展提取，或下载课表文件导入。" }));
        result.hidden = false;
      } catch (error) {
        result.replaceChildren(el("p", { class: "field-hint", text: error instanceof Error ? error.message : String(error) }));
        result.hidden = false;
      }
  });
  body.append(
    el("p", { class: "dialog-desc", text: "识别只做本地域名匹配与 Connector 提示，不会向目标网址发起后台请求。" }),
    el("label", { class: "field" }, [el("span", { class: "field-label", text: "教务系统网址" }), input]),
    el("div", { class: "dialog-actions" }, [recognize]),
    result,
  );
  let handle: ReturnType<typeof showDialog>;
  const footer = el("div", { class: "dialog-actions" }, [
    actionButton("关闭", "secondary-button", () => handle.close()),
  ]);
  handle = showDialog({ title: "识别教务网址", body, footer, className: "url-dialog" });
}

async function handleIncomingHash(): Promise<void> {
  try {
    const claimed = await claimHandoffFromLocation({ hash: window.location.hash, href: window.location.href });
    if (claimed) {
      const outcome = await importTimetableV2(claimed, {
        ...importOptions(),
        kind: "handoff",
        fileName: "extension-handoff.ics",
        title: claimed.term.termName || "扩展交接课表",
      });
      await previewMerge(
        [{ source: outcome.source, groups: outcome.groups }],
        ["extension-handoff"],
        outcome.semesterStart,
        outcome.timetable,
        [],
      );
      return;
    }
    const handoff = readTericsHash(window.location.hash);
    if (!handoff) return;
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    const outcome = await importTimetableV2(handoff, {
      ...importOptions(),
      kind: "handoff",
      fileName: "extension-handoff.ics",
      title: handoff.term.termName || "扩展交接课表",
    });
    await previewMerge([{ source: outcome.source, groups: outcome.groups }], ["extension-handoff"], outcome.semesterStart, outcome.timetable, []);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  }
}

function bindEvents(): void {
  qs("#empty-import").addEventListener("click", pickFiles);
  qs("#import-button").addEventListener("click", pickFiles);
  qs("#info-button").addEventListener("click", () => openInfoDialog(workspace.document));
  fileInput.addEventListener("change", () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = "";
    void handleFiles(files);
  });

  undoButton.addEventListener("click", undo);
  redoButton.addEventListener("click", redo);
  menuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleMenu();
  });
  document.addEventListener("click", (event) => {
    const target = event.target as Node;
    if (menuOpen && !appMenu.contains(target) && target !== menuButton) toggleMenu(false);
    if (!contextMenu.hidden && !contextMenu.contains(target)) closeContextMenu();
  });
  qs("#menu-open-workspace").addEventListener("click", () => {
    toggleMenu(false);
    pickFiles();
  });
  qs("#menu-save-workspace").addEventListener("click", () => {
    toggleMenu(false);
    saveWorkspaceFile();
  });
  qs("#menu-archive").addEventListener("click", () => {
    toggleMenu(false);
    openArchiveDialog({
      current: () => workspace.document,
      switchTo: switchToDocument,
      renameCurrent: (title) => workspace.updateSettings({ title }),
    });
  });
  qs("#menu-import").addEventListener("click", () => {
    toggleMenu(false);
    pickFiles();
  });
  qs("#menu-export-all").addEventListener("click", () => {
    toggleMenu(false);
    exportIcs("all");
  });
  exportSelectedMenu.addEventListener("click", () => {
    toggleMenu(false);
    exportIcs("selected");
  });
  qs("#menu-settings").addEventListener("click", () => {
    toggleMenu(false);
    openSettings();
  });
  qs("#menu-url").addEventListener("click", () => {
    toggleMenu(false);
    openUrlDialog();
  });
  qs("#menu-migrate").addEventListener("click", () => {
    toggleMenu(false);
    openMigrationDialog();
  });
  qs("#menu-recompute").addEventListener("click", () => {
    toggleMenu(false);
    openTimeDialog({ recompute: true });
  });
  qs("#menu-restore").addEventListener("click", () => {
    toggleMenu(false);
    openRestoreDialog();
  });
  qs("#menu-week-info").addEventListener("click", () => {
    toggleMenu(false);
    openWeekInfo();
  });
  qs("#menu-sample").addEventListener("click", () => {
    toggleMenu(false);
    void loadSample();
  });

  qs("#view-week").addEventListener("click", () => {
    viewMode = "week";
    render();
  });
  qs("#view-list").addEventListener("click", () => {
    viewMode = "list";
    render();
  });
  prevWeek.addEventListener("click", () => {
    week -= 1;
    render();
  });
  nextWeek.addEventListener("click", () => {
    week += 1;
    render();
  });
    qs("#conflict-open").addEventListener("click", showConflicts);
    qs("#warning-open").addEventListener("click", () => {
      showWarnings("解析与重复规则提示", currentProjection().warnings);
    });

  qs("#selection-edit").addEventListener("click", openInspector);
  qs("#selection-time").addEventListener("click", () => openTimeDialog());
  qs("#selection-group").addEventListener("click", openGroupDialog);
  qs("#selection-delete").addEventListener("click", () => requestDelete());
  qs("#selection-export").addEventListener("click", () => exportIcs("selected"));
  qs("#selection-clear").addEventListener("click", () => {
    selected.clear();
    render();
  });

  filterInput.value = filterQuery;
  let filterTimer: number | undefined;
  filterInput.addEventListener("input", () => {
    window.clearTimeout(filterTimer);
    filterTimer = window.setTimeout(() => {
      filterQuery = filterInput.value;
      render();
    }, 160);
  });

  document.addEventListener("keydown", (event) => {
    const dialog = document.getElementById("dialog-root") as HTMLDialogElement | null;
    if (dialog?.open && event.key === "Escape") return;
    if (event.key === "Escape") {
      if (menuOpen) {
        toggleMenu(false);
        return;
      }
      if (!contextMenu.hidden) {
        closeContextMenu();
        return;
      }
      if (inspectorOpen) {
        closeInspector();
        render();
        return;
      }
      if (selected.size > 0) {
        selected.clear();
        render();
      }
      return;
    }
    const target = event.target as HTMLElement | null;
    const typing = Boolean(target && (target.matches("input, textarea, select") || target.isContentEditable));
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (key === "s") {
        event.preventDefault();
        saveWorkspaceFile();
        return;
      }
      if (key === "o") {
        event.preventDefault();
        pickFiles();
        return;
      }
    }
    if (!typing && (event.key === "Delete" || event.key === "Backspace") && selected.size > 0) {
      event.preventDefault();
      requestDelete();
    }
  });

  let dragDepth = 0;
  window.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    dragDepth += 1;
    dropOverlay.hidden = false;
  });
  window.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.hidden = true;
  });
  window.addEventListener("drop", (event) => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    dragDepth = 0;
    dropOverlay.hidden = true;
    void handleFiles(Array.from(event.dataTransfer.files));
  });

  window.addEventListener("hashchange", () => void handleIncomingHash());
  window.addEventListener("pagehide", () => {
    void saveWorkspace(workspace.document).catch(() => undefined);
  });
}

function undo(): void {
  if (!workspace.undo()) return;
  selected.clear();
  inspectorOpen = false;
  showToast("已撤销");
}

function redo(): void {
  if (!workspace.redo()) return;
  selected.clear();
  inspectorOpen = false;
  showToast("已重做");
}

async function boot(): Promise<void> {
  bindEvents();
  try {
    const loaded = await loadWorkspace();
    if (loaded && loaded.sources.length > 0) {
      workspace.replaceDocument(loaded, "恢复本机工作区");
      week = currentWeek(loaded);
      flashSaveState("已恢复本机工作区");
    } else {
      week = currentWeek(workspace.document);
      saveState.textContent = "";
    }
  } catch (error) {
    showToast(`读取本机工作区失败：${error instanceof Error ? error.message : String(error)}`, "error");
  }
  workspace.subscribe(() => {
    render();
    schedulePersist();
  });
  render();
  await handleIncomingHash();
}

void boot();
