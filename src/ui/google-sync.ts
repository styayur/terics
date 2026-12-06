import { buildV2Events } from "../v2/events";
import type { NormalizedTimetableV2 } from "../v2/types";
import { GoogleCalendarRestClient } from "../google/client";
import { executeSyncPlan, planGoogleSync, type SyncPlan } from "../google/planner";
import { clearGoogleToken, googleOAuthConfigured, requestGoogleAccessToken } from "../google/auth-web";
import { button, el } from "./dom";
import { showDialog, showToast } from "./dialogs";
import type { CalendarDocument, CalendarSource } from "../calendar/types";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function openGoogleSyncDialog(doc: CalendarDocument): void {
  const timetableSources = doc.sources.filter((source): source is CalendarSource & { timetable: NormalizedTimetableV2 } => Boolean(source.timetable));
  if (timetableSources.length === 0) {
    showToast("当前文档没有可同步的结构化课表数据源；请先导入 CSV/HTML/XLSX 或 .terics.json", "error");
    return;
  }

  let client: GoogleCalendarRestClient | undefined;
  let plan: SyncPlan | undefined;
  let busy = false;

  const body = el("div", { class: "google-body" });
  body.append(
    el("p", {
      class: "dialog-desc",
      text: "只在本地保存操作计划；执行前必须预览并确认。仅修改带 terics 私有属性的事件，检测到手动修改时会冲突而不是覆盖。",
    }),
  );

  let selectedSource = timetableSources[0]!;
  const sourceSelect = el("select", { class: "select-input", attrs: { id: "google-source", "aria-label": "同步数据源" } });
  for (const source of timetableSources) {
    sourceSelect.append(el("option", { attrs: { value: source.id }, text: `${source.title}（${source.fileName}）` }));
  }
  sourceSelect.value = selectedSource.id;
  const sourceField = el("label", { class: "field" }, [el("span", { class: "field-label", text: "结构化数据源" }), sourceSelect]);

  const connectStatus = el("span", { class: "sync-status", text: "尚未连接 Google" });
  const connectButton = button("连接 Google", "secondary-button", () => void connect());
  const connectRow = el("div", { class: "sync-row" }, [connectStatus, connectButton]);

  const calendarSelect = el("select", { class: "select-input", attrs: { id: "google-calendar-select", "aria-label": "目标日历" } });
  const createButton = button("新建 terics 日历", "secondary-button small", () => void createCalendar());
  const targetRow = el("div", { class: "sync-row", attrs: { hidden: true } }, [calendarSelect, createButton]);
  const targetField = el("div", { class: "field", attrs: { hidden: true } }, [
    el("span", { class: "field-label", text: "目标日历" }),
    targetRow,
    el("span", { class: "field-hint", text: "只会写入你在这里选择或新建的日历。" }),
  ]);

  const deleteRow = el("label", { class: "check-row", attrs: { hidden: true } }, [
    el("input", { attrs: { type: "checkbox", id: "google-allow-deletes" } }),
    el("span", { text: "允许删除已取消的 terics 事件（仍会单独列出候选并要求确认）" }),
  ]);
  const planButton = button("预览同步计划", "primary-button", () => void previewPlan());
  planButton.disabled = true;
  const planStatus = el("span", { class: "sync-status", text: "连接并选择日历后可预览" });
  const planRow = el("div", { class: "sync-row", attrs: { hidden: true } }, [planButton, planStatus]);

  const planPanel = el("div", { class: "sync-plan", attrs: { hidden: true } });
  const metrics = el("div", { class: "sync-metrics" });
  const countCells: Record<string, HTMLElement> = {};
  for (const label of ["新建", "更新", "跳过", "冲突", "删除候选"]) {
    const value = el("strong", { text: "0" });
    countCells[label] = value;
    metrics.append(el("div", { class: "sync-metric" }, [el("span", { text: label }), value]));
  }
  const warnings = el("ul", { class: "sync-warnings" });
  const conflictList = el("ul", { class: "sync-conflicts" });
  const deleteConfirm = el("label", { class: "check-row", attrs: { hidden: true } }, [
    el("input", { attrs: { type: "checkbox", id: "google-confirm-deletes" } }),
    el("span", { text: "我确认上述删除候选确实是已取消的课程，并同意执行删除" }),
  ]);
  const applyButton = button("执行已预览计划", "primary-button", () => void applyPlan());
  applyButton.disabled = true;
  const applyStatus = el("span", { class: "sync-status", text: "尚未执行" });
  planPanel.append(metrics, el("div", { class: "sync-warning-box" }, [el("h4", { text: "提示" }), warnings]), el("div", { class: "sync-conflict-box" }, [el("h4", { text: "冲突与跳过" }), conflictList]), deleteConfirm, el("div", { class: "sync-row" }, [applyButton, applyStatus]));

  body.append(sourceField, connectRow, targetField, deleteRow, planRow, planPanel);

  const footer = el("div", { class: "dialog-actions" }, [
    button("关闭", "secondary-button", () => handle.close()),
  ]);
  const handle = showDialog({
    title: "Google Calendar 增量同步",
    description: "可选功能；默认完全离线",
    body,
    footer,
    className: "google-dialog",
  });

  const configNote = el("p", { class: "field-hint" });
  if (!googleOAuthConfigured()) {
    configNote.textContent = "此构建未配置 VITE_GOOGLE_CLIENT_ID，Google 同步不可用。离线 ICS 导出不受影响。";
    body.prepend(configNote);
    connectButton.disabled = true;
    connectStatus.textContent = "OAuth 未配置";
  }

  function resetPlan(): void {
    plan = undefined;
    planPanel.hidden = true;
    applyButton.disabled = true;
    deleteConfirm.hidden = true;
    applyStatus.textContent = "尚未执行";
  }

  async function connect(): Promise<void> {
    if (busy) return;
    busy = true;
    connectButton.disabled = true;
    connectStatus.textContent = "等待 Google 授权…";
    try {
      const token = await requestGoogleAccessToken();
      client = new GoogleCalendarRestClient(token);
      connectStatus.textContent = "已连接（令牌仅存于本页内存）";
      targetField.hidden = false;
      planRow.hidden = false;
      await loadCalendars();
    } catch (error) {
      connectStatus.textContent = "连接失败";
      showToast(errorText(error), "error");
      connectButton.disabled = false;
    } finally {
      busy = false;
    }
  }

  async function loadCalendars(): Promise<void> {
    if (!client) return;
    calendarSelect.replaceChildren(el("option", { attrs: { value: "" }, text: "正在读取日历…" }));
    try {
      const calendars = await client.listCalendars();
      calendarSelect.replaceChildren(el("option", { attrs: { value: "" }, text: "选择目标日历" }));
      for (const calendar of calendars) {
        calendarSelect.append(el("option", { attrs: { value: calendar.id }, text: calendar.summary || calendar.id }));
      }
      const writable = calendars.find((calendar) => calendar.summary.includes("terics")) ?? calendars[0];
      if (writable) calendarSelect.value = writable.id;
      planButton.disabled = !calendarSelect.value;
      planStatus.textContent = calendarSelect.value ? "可预览同步计划" : "请选择目标日历";
    } catch (error) {
      calendarSelect.replaceChildren(el("option", { attrs: { value: "" }, text: "读取失败" }));
      showToast(errorText(error), "error");
    }
  }

  async function createCalendar(): Promise<void> {
    if (!client || busy) return;
    busy = true;
    createButton.disabled = true;
    try {
      const calendar = await client.createCalendar(`${doc.settings.title || "terics"} · 课程表`);
      await loadCalendars();
      calendarSelect.value = calendar.id;
      planButton.disabled = false;
      planStatus.textContent = "已选择新建日历";
      showToast("已创建 terics 日历");
    } catch (error) {
      showToast(errorText(error), "error");
    } finally {
      busy = false;
      createButton.disabled = false;
    }
  }

  async function previewPlan(): Promise<void> {
    if (!client || busy) return;
    const calendarId = calendarSelect.value;
    if (!calendarId) {
      showToast("请先选择目标日历", "error");
      return;
    }
    busy = true;
    planButton.disabled = true;
    planStatus.textContent = "正在读取已有事件…";
    try {
      const build = await buildV2Events(selectedSource.timetable);
      if (build.issues.some((issue) => issue.severity === "error")) {
        throw new Error(build.issues.find((issue) => issue.severity === "error")?.message ?? "课表数据不完整");
      }
      const existing = await client.listManagedEvents(calendarId, selectedSource.timetable.term.termId);
      const allowDeletes = (deleteRow.querySelector("input") as HTMLInputElement).checked;
      plan = await planGoogleSync(selectedSource.timetable, build.events, existing, calendarId, allowDeletes);
      countCells["新建"]!.textContent = String(plan.creates.length);
      countCells["更新"]!.textContent = String(plan.updates.length);
      countCells["跳过"]!.textContent = String(plan.skips.length);
      countCells["冲突"]!.textContent = String(plan.conflicts.length);
      countCells["删除候选"]!.textContent = String(plan.deletes.length);
      warnings.replaceChildren(...(plan.warnings.length ? plan.warnings : ["无"]).map((text) => el("li", { text })));
      conflictList.replaceChildren(
        ...(plan.conflicts.length || plan.skips.length
          ? [...plan.conflicts, ...plan.skips].slice(0, 20).map((action) => el("li", { text: `${action.reason}${action.existing?.summary ? ` · ${action.existing.summary}` : ""}` }))
          : [el("li", { text: "无冲突" })]),
      );
      planPanel.hidden = false;
      const needsDeleteConfirm = plan.deletes.length > 0;
      deleteConfirm.hidden = !needsDeleteConfirm;
      (deleteConfirm.querySelector("input") as HTMLInputElement).checked = false;
      applyButton.disabled = plan.blocked || busy;
      applyStatus.textContent = plan.blocked ? "数据完整性检查未通过，已阻止执行" : "预览完成，尚未执行";
      if (plan.blocked) showToast("同步计划未通过完整性检查，已阻止执行", "error");
    } catch (error) {
      plan = undefined;
      planPanel.hidden = true;
      applyButton.disabled = true;
      planStatus.textContent = "预览失败";
      showToast(errorText(error), "error");
    } finally {
      busy = false;
      planButton.disabled = !calendarSelect.value;
    }
  }

  async function applyPlan(): Promise<void> {
    if (!client || !plan || busy) return;
    const needsDeleteConfirm = plan.deletes.length > 0;
    const confirmed = (deleteConfirm.querySelector("input") as HTMLInputElement).checked;
    if (needsDeleteConfirm && !confirmed) {
      showToast("请先勾选删除确认", "error");
      return;
    }
    busy = true;
    applyButton.disabled = true;
    applyStatus.textContent = "正在执行…";
    try {
      const result = await executeSyncPlan(client, plan, needsDeleteConfirm);
      applyStatus.textContent = `完成：新建 ${result.created} · 更新 ${result.updated} · 跳过 ${result.skipped} · 删除 ${result.deleted}`;
      if (result.errors.length > 0) {
        applyStatus.textContent += ` · ${result.errors.length} 个错误`;
        showToast(result.errors.slice(0, 2).join("；"), "error");
      } else {
        showToast("Google Calendar 同步完成");
      }
      plan = undefined;
    } catch (error) {
      applyStatus.textContent = "执行失败";
      showToast(errorText(error), "error");
    } finally {
      busy = false;
      applyButton.disabled = !plan;
    }
  }

  sourceSelect.addEventListener("change", () => {
    selectedSource = timetableSources.find((source) => source.id === sourceSelect.value) ?? timetableSources[0]!;
    resetPlan();
    planButton.disabled = !calendarSelect.value;
    planStatus.textContent = "数据源已切换，请重新预览";
  });
  calendarSelect.addEventListener("change", () => {
    resetPlan();
    planButton.disabled = !calendarSelect.value;
    planStatus.textContent = calendarSelect.value ? "目标日历已选择，请预览" : "请选择目标日历";
  });

  window.addEventListener("pagehide", () => clearGoogleToken(), { once: true });
}
