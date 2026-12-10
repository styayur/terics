import { el, dateWithWeekday, formatTimeRange } from "./dom";
import type { EditFieldSet, CalendarDocument, Occurrence, ProjectionResult } from "../calendar/types";

export interface InspectorHandlers {
  onSave(fields: EditFieldSet, scope: "series" | "instance"): void;
  onDelete(): void;
  onAssignGroup(groupId: string | undefined): void;
  onCreateGroup(): void;
  onClose(): void;
  onFocusOccurrence?: (occurrence: Occurrence) => void;
}

export interface InspectorOptions {
  doc: CalendarDocument;
  projection: ProjectionResult;
  selected: Occurrence[];
  handlers: InspectorHandlers;
}

function field(label: string, control: HTMLInputElement | HTMLTextAreaElement, hint?: string): HTMLElement {
  const wrapper = el("label", { class: "field" });
  wrapper.append(el("span", { class: "field-label", text: label }), control);
  if (hint) wrapper.append(el("span", { class: "field-hint", text: hint }));
  return wrapper;
}

function singleForm(occurrence: Occurrence, options: InspectorOptions): HTMLElement {
  const { handlers } = options;
  const form = el("div", { class: "inspector-form" });
  const summary = el("input", {
    class: "text-input",
    attrs: { type: "text", value: occurrence.summary, maxlength: 200, id: "inspector-summary", "aria-label": "课程名称" },
  });
  const location = el("input", {
    class: "text-input",
    attrs: { type: "text", value: occurrence.location, maxlength: 200, id: "inspector-location", "aria-label": "地点" },
  });
  const teacher = el("input", {
    class: "text-input",
    attrs: { type: "text", value: occurrence.teacher ?? "", maxlength: 120, id: "inspector-teacher", "aria-label": "教师" },
  });
  const note = el("textarea", {
    class: "text-input text-area",
    attrs: { rows: 3, maxlength: 1000, id: "inspector-note", "aria-label": "备注" },
  });
  note.value = occurrence.note ?? "";
  const structured = occurrence.structured;
  teacher.disabled = !structured;
  note.disabled = !structured;
  form.append(field("名称", summary), field("地点", location));
  form.append(
    field("教师", teacher, structured ? undefined : "该事件的 DESCRIPTION 不是 terics 结构化格式；为避免覆盖原备注，教师只读。"),
    field("备注", note, structured ? undefined : "备注同样保持只读；可先转换为 terics 结构化事件再编辑。"),
  );

  const meta = el("dl", { class: "meta-grid" });
  const addMeta = (term: string, value: string): void => {
    meta.append(el("dt", { text: term }), el("dd", { text: value }));
  };
  addMeta("日期", dateWithWeekday(occurrence.start.date) + (occurrence.week ? ` · 第 ${occurrence.week} 周` : ""));
  addMeta("时间", formatTimeRange(occurrence.start.time, occurrence.end?.time));
  addMeta("来源", occurrence.sourceTitle);
  addMeta("UID", occurrence.uid);
  if (occurrence.recurring) addMeta("重复", occurrence.exception ? "重复系列 · 例外实例" : "重复系列");
  if (occurrence.kind !== "normal") addMeta("状态", occurrence.kind === "cancelled" ? "已取消" : occurrence.kind === "rescheduled" ? "已调课" : "有变更");
  form.append(meta);

  const groupField = el("label", { class: "field" });
  const select = el("select", { class: "select-input", attrs: { id: "inspector-group", "aria-label": "课程组" } });
  select.append(el("option", { attrs: { value: "" }, text: "未分组" }));
  for (const group of options.doc.groups) {
    select.append(el("option", { attrs: { value: group.id }, text: group.title }));
  }
  if (occurrence.groupId) select.value = occurrence.groupId;
  select.addEventListener("change", () => handlers.onAssignGroup(select.value || undefined));
  const newGroup = el("button", { class: "link-button", text: "新建课程组", attrs: { type: "button" } });
  newGroup.addEventListener("click", handlers.onCreateGroup);
  groupField.append(el("span", { class: "field-label", text: "课程组" }), select, newGroup);
  form.append(groupField);

  let scopeSelect: HTMLSelectElement | undefined;
  if (occurrence.recurring) {
    const scopeField = el("label", { class: "field" });
    scopeSelect = el("select", { class: "select-input", attrs: { id: "inspector-scope", "aria-label": "编辑范围" } });
    scopeSelect.append(
      el("option", { attrs: { value: "instance" }, text: "仅此次发生" }),
      el("option", { attrs: { value: "series" }, text: "整个重复系列" }),
    );
    scopeField.append(
      el("span", { class: "field-label", text: "编辑范围" }),
      scopeSelect,
      el("span", { class: "field-hint", text: "仅此次会创建 RECURRENCE-ID 例外；整个系列会修改主事件与已有例外。" }),
    );
    form.append(scopeField);
  }

  const actions = el("div", { class: "inspector-actions" });
  const save = el("button", { class: "primary-button", text: "保存修改", attrs: { type: "button", id: "inspector-save" } });
  const remove = el("button", {
    class: "danger-text-button",
    text: occurrence.recurring ? "删除此次发生" : "删除事件",
    attrs: { type: "button", id: "inspector-delete" },
  });
  save.addEventListener("click", () => {
    const fields: EditFieldSet = {};
    if (summary.value.trim() && summary.value.trim() !== occurrence.summary) fields.summary = summary.value.trim();
    if (location.value.trim() !== occurrence.location) fields.location = location.value.trim();
    if (structured && (teacher.value.trim() || occurrence.teacher) && teacher.value.trim() !== (occurrence.teacher ?? "")) {
      fields.teacher = teacher.value.trim();
    }
    if (structured && note.value.trim() !== (occurrence.note ?? "")) fields.note = note.value.trim();
    handlers.onSave(fields, scopeSelect?.value === "series" ? "series" : "instance");
  });
  remove.addEventListener("click", handlers.onDelete);
  actions.append(save, remove);
  form.append(actions);
  return form;
}

function bulkForm(selected: Occurrence[], options: InspectorOptions): HTMLElement {
  const { handlers } = options;
  const form = el("div", { class: "inspector-form" });
  const summary = el("input", {
    class: "text-input",
    attrs: { type: "text", placeholder: "留空则不修改", maxlength: 200, id: "inspector-summary" },
  });
  const location = el("input", {
    class: "text-input",
    attrs: { type: "text", placeholder: "留空则不修改", maxlength: 200, id: "inspector-location" },
  });
  const teacher = el("input", {
    class: "text-input",
    attrs: { type: "text", placeholder: "留空则不修改；仅对结构化事件生效", maxlength: 120, id: "inspector-teacher" },
  });
  const note = el("textarea", {
    class: "text-input text-area",
    attrs: { rows: 2, placeholder: "留空则不修改；仅对结构化事件生效", maxlength: 1000, id: "inspector-note" },
  });
  form.append(
    field("批量名称", summary),
    field("批量地点", location),
    field("批量教师", teacher),
    field("批量备注", note),
  );

  const affected = new Set(selected.map((occurrence) => occurrence.uid)).size;
  const groups = new Set(selected.map((occurrence) => occurrence.groupId).filter(Boolean));
  const structuredCount = selected.filter((occurrence) => occurrence.structured).length;
  const stats = el("dl", { class: "meta-grid" });
  stats.append(
    el("dt", { text: "已选事件" }),
    el("dd", { text: `${selected.length} 个发生事件 · ${affected} 个系列` }),
    el("dt", { text: "结构化事件" }),
    el("dd", { text: `${structuredCount} / ${selected.length}（教师与备注仅修改结构化事件）` }),
    el("dt", { text: "涉及课程组" }),
    el("dd", { text: groups.size === 0 ? "无" : String(groups.size) }),
  );
  form.append(stats);

  const groupField = el("label", { class: "field" });
  const select = el("select", { class: "select-input", attrs: { id: "inspector-group", "aria-label": "批量课程组" } });
  select.append(el("option", { attrs: { value: "keep" }, text: "保持现有分组" }));
  select.append(el("option", { attrs: { value: "" }, text: "移出课程组" }));
  for (const group of options.doc.groups) {
    select.append(el("option", { attrs: { value: group.id }, text: group.title }));
  }
  select.addEventListener("change", () => {
    if (select.value === "keep") return;
    handlers.onAssignGroup(select.value || undefined);
  });
  const newGroup = el("button", { class: "link-button", text: "新建课程组并加入", attrs: { type: "button" } });
  newGroup.addEventListener("click", handlers.onCreateGroup);
  groupField.append(el("span", { class: "field-label", text: "课程组" }), select, newGroup);
  form.append(groupField);

  const actions = el("div", { class: "inspector-actions" });
  const save = el("button", { class: "primary-button", text: "应用批量修改", attrs: { type: "button", id: "inspector-save" } });
  const remove = el("button", { class: "danger-text-button", text: "删除选中事件", attrs: { type: "button", id: "inspector-delete" } });
  save.addEventListener("click", () => {
    const fields: EditFieldSet = {};
    if (summary.value.trim()) fields.summary = summary.value.trim();
    if (location.value.trim()) fields.location = location.value.trim();
    if (teacher.value.trim()) fields.teacher = teacher.value.trim();
    if (note.value.trim()) fields.note = note.value.trim();
    handlers.onSave(fields, "series");
  });
  remove.addEventListener("click", handlers.onDelete);
  actions.append(save, remove);
  form.append(actions);
  return form;
}

export function renderInspector(options: InspectorOptions): HTMLElement {
  const panel = el("aside", { class: "inspector", attrs: { id: "inspector", "aria-label": "事件检查器" } });
  const { selected, handlers } = options;
  const head = el("header", { class: "inspector-head" });
  const title = selected.length === 1 ? selected[0]!.summary : `已选 ${selected.length} 个事件`;
  head.append(el("h2", { text: title }));
  const close = el("button", { class: "icon-button", text: "✕", attrs: { type: "button", "aria-label": "关闭检查器" } });
  close.addEventListener("click", handlers.onClose);
  head.append(close);
  panel.append(head);
  if (selected.length === 0) {
    panel.append(el("p", { class: "empty-note", text: "选择一个课程块或列表事件以查看与编辑。" }));
    return panel;
  }
  panel.append(selected.length === 1 ? singleForm(selected[0]!, options) : bulkForm(selected, options));
  const source = selected[0]!.sourceTitle;
  panel.append(el("p", { class: "inspector-footnote", text: `编辑会直接写入本地日历文档，并保留原始文件备份；来源：${source}。` }));
  return panel;
}
