import { mondayOfIso, timeToMinutes } from "../core/dates";
import { DEFAULT_PERIODS } from "../core/types";
import { button, el } from "./dom";
import { showToast, showDialog } from "./dialogs";
import type { CalendarDocument, CalendarSource, DocumentSettings, PeriodDefinition } from "../calendar/types";

export interface SettingsHandlers {
  onApply: (settings: DocumentSettings) => void;
  onRemoveSource: (sourceId: string) => Promise<boolean>;
  onDownloadSource: (source: CalendarSource) => void;
  onRestoreSource: (sourceId: string) => Promise<boolean>;
}

const KIND_LABELS: Record<CalendarSource["kind"], string> = {
  ics: "ICS 日历",
  "terics-json": "terics 课表 JSON",
  csv: "CSV 课程清单",
  html: "HTML 课表",
  xlsx: "XLSX 课表",
  handoff: "扩展 handoff",
  sample: "示例课表",
  created: "新建",
};

function inputField(label: string, input: HTMLInputElement | HTMLSelectElement, hint?: string): HTMLElement {
  const wrapper = el("label", { class: "field" });
  wrapper.append(el("span", { class: "field-label", text: label }), input);
  if (hint) wrapper.append(el("span", { class: "field-hint", text: hint }));
  return wrapper;
}

export function openSettingsDialog(doc: CalendarDocument, handlers: SettingsHandlers): void {
  const body = el("div", { class: "settings-body" });
  const deadline = el("p", {
    class: "dialog-desc",
    text: "学期与作息只影响周次映射和按作息的时间重算；不会改动 ICS 中事件的时区与钟面时间。",
  });
  body.append(deadline);

  const title = el("input", { class: "text-input", attrs: { type: "text", value: doc.settings.title, maxlength: 80, id: "settings-title" } });
  const semester = el("input", { class: "text-input", attrs: { type: "date", value: doc.settings.semesterStart, id: "settings-semester" } });
  const weeks = el("input", {
    class: "text-input",
    attrs: { type: "number", min: 1, max: 30, step: 1, value: String(doc.settings.teachingWeeks), id: "settings-weeks" },
  });
  const timezone = el("input", {
    class: "text-input",
    attrs: { type: "text", value: doc.settings.timezone, list: "timezone-options", id: "settings-timezone" },
  });
  const timezoneList = el("datalist", { attrs: { id: "timezone-options" } });
  for (const zone of ["Asia/Shanghai", "Asia/Hong_Kong", "Asia/Taipei", "Asia/Tokyo", "UTC", "Europe/London", "America/New_York"]) {
    timezoneList.append(el("option", { attrs: { value: zone } }));
  }
  const alarm = el("input", {
    class: "text-input",
    attrs: { type: "number", min: 0, max: 240, step: 5, value: String(doc.settings.alarmMinutes), id: "settings-alarm" },
  });

  body.append(
    inputField("课表名称", title),
    inputField("第 1 周周一", semester, "非周一日期会自动对齐到本周周一。"),
    inputField("教学周数", weeks),
    inputField("显示时区", timezone, "仅影响 UTC 事件在界面上的显示；不会改写事件 TZID。"),
    timezoneList,
    inputField("提前提醒（分钟）", alarm, "只影响之后导出的 ICS；0 表示不添加 VALARM。"),
  );

  const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
  const periodSection = el("section", { class: "settings-periods" });
  periodSection.append(
    el("h3", { text: "作息制度" }),
    el("p", { class: "field-hint", text: "周视图行数与「按作息重算课程时间」使用这份时间表；最多 30 节，结束时间必须晚于开始时间。" }),
  );
  const periodRows = el("div", { class: "period-rows" });
  interface PeriodRowEntry {
    index: HTMLElement;
    start: HTMLInputElement;
    end: HTMLInputElement;
    row: HTMLElement;
    label?: string;
  }
  const entries: PeriodRowEntry[] = [];
  const renumber = (): void => {
    entries.forEach((entry, position) => {
      entry.index.textContent = `第 ${position + 1} 节`;
    });
  };
  const addPeriodRow = (start: string, end: string, label?: string): void => {
    if (entries.length >= 30) {
      showToast("作息制度最多 30 节", "error");
      return;
    }
    const row = el("div", { class: "period-row" });
    const index = el("span", { class: "period-row-index" });
    const startInput = el("input", { class: "text-input", attrs: { type: "time", value: start, "aria-label": "本节开始时间" } });
    const endInput = el("input", { class: "text-input", attrs: { type: "time", value: end, "aria-label": "本节结束时间" } });
    const remove = button("移除", "danger-text-button small", () => {
      if (entries.length <= 1) {
        showToast("至少保留 1 节", "error");
        return;
      }
      const position = entries.findIndex((entry) => entry.row === row);
      if (position >= 0) entries.splice(position, 1);
      row.remove();
      renumber();
    });
    row.append(index, startInput, endInput, remove);
    entries.push({ index, start: startInput, end: endInput, row, ...(label ? { label } : {}) });
    periodRows.append(row);
    renumber();
  };
  const initialPeriods = doc.settings.periods && doc.settings.periods.length > 0 ? doc.settings.periods : DEFAULT_PERIODS;
  for (const period of initialPeriods) addPeriodRow(period.start, period.end, period.label);
  periodSection.append(
    periodRows,
    el("div", { class: "period-actions" }, [
      button("添加一节", "link-button", () => addPeriodRow("08:00", "08:45")),
      button("恢复默认作息", "link-button", () => {
        for (const entry of entries.splice(0)) entry.row.remove();
        for (const period of DEFAULT_PERIODS) addPeriodRow(period.start, period.end);
      }),
    ]),
  );
  body.append(periodSection);

  const sourceSection = el("section", { class: "settings-sources" });
  sourceSection.append(el("h3", { text: "数据源与原始备份" }));
  if (doc.sources.length === 0) {
    sourceSection.append(el("p", { class: "empty-note", text: "还没有数据源。" }));
  }
  for (const source of doc.sources) {
    const row = el("div", { class: "source-row" });
    const info = el("div", { class: "source-info" });
    info.append(
      el("strong", { text: source.title }),
      el("span", {
        class: "source-meta",
        text: `${KIND_LABELS[source.kind]} · ${source.stats.events} 个事件 · ${source.fileName}`,
      }),
      el("span", { class: "source-meta mono", text: `SHA-256 ${source.hash.slice(0, 12)}…` }),
    );
    if (source.warnings.length > 0) {
      info.append(el("span", { class: "source-warning", text: `${source.warnings.length} 条导入提示` }));
    }
    const actions = el("div", { class: "source-actions" });
    const download = button("下载原始文件", "secondary-button small", () => handlers.onDownloadSource(source));
    if (source.originalText.trim()) {
      actions.append(
        button("恢复原始数据", "secondary-button small", () => {
          void (async () => {
            const restored = await handlers.onRestoreSource(source.id);
            if (restored) close();
          })();
        }),
      );
    }
    const remove = button("移除", "danger-text-button small", () => {
      void (async () => {
        const removed = await handlers.onRemoveSource(source.id);
        if (removed) close();
      })();
    });
    actions.prepend(download);
    actions.append(remove);
    row.append(info, actions);
    sourceSection.append(row);
  }
  body.append(sourceSection);
  body.append(
    el("p", {
      class: "inspector-footnote",
      text: "所有解析、编辑与保存都在本机浏览器中完成，不会连接第三方日历服务；导出的 ICS 可在你选择的日历应用中手动导入。",
    }),
  );

  const cancel = button("关闭", "secondary-button", () => close());
  const apply = button("保存设置", "primary-button", () => {
    const startValue = semester.value.trim();
    const weekValue = Number(weeks.value);
    const alarmValue = Number(alarm.value);
    const zone = timezone.value.trim();
    if (!startValue) {
      showToast("请选择学期开始日期", "error");
      return;
    }
    if (!Number.isInteger(weekValue) || weekValue < 1 || weekValue > 30) {
      showToast("教学周数必须是 1–30 的整数", "error");
      return;
    }
    if (!zone || !/^[A-Za-z_]+(?:\/[A-Za-z_+-]+)*$/.test(zone)) {
      showToast("请输入有效的 IANA 时区，例如 Asia/Shanghai", "error");
      return;
    }
    if (!Number.isFinite(alarmValue) || alarmValue < 0 || alarmValue > 240) {
      showToast("提醒分钟必须在 0–240 之间", "error");
      return;
    }
    const periods: PeriodDefinition[] = [];
    let previousEnd: number | null = null;
    for (const [position, entry] of entries.entries()) {
      const start = entry.start.value;
      const end = entry.end.value;
      if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) {
        showToast(`第 ${position + 1} 节的时间格式无效`, "error");
        return;
      }
      const startMinutes = timeToMinutes(start);
      const endMinutes = timeToMinutes(end);
      if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
        showToast(`第 ${position + 1} 节的结束时间必须晚于开始时间`, "error");
        return;
      }
      if (previousEnd !== null && startMinutes < previousEnd) {
        showToast(`第 ${position + 1} 节与上一节时间重叠`, "error");
        return;
      }
      previousEnd = endMinutes;
      periods.push({ index: position + 1, start, end, ...(entry.label ? { label: entry.label } : {}) });
    }
    if (periods.length === 0) {
      showToast("至少保留 1 节课", "error");
      return;
    }
    try {
      const settings: DocumentSettings = {
        title: title.value.trim().slice(0, 80) || "我的课表",
        semesterStart: mondayOfIso(startValue),
        teachingWeeks: weekValue,
        timezone: zone,
        alarmMinutes: Math.round(alarmValue),
        periods,
      };
      handlers.onApply(settings);
      showToast("设置已保存");
      close();
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), "error");
    }
  });
  const footer = el("div", { class: "dialog-actions" }, [cancel, apply]);
  const handle = showDialog({
    title: "学期、作息与数据源",
    description: "本地文档设置",
    body,
    footer,
    className: "settings-dialog",
  });
  const close = (): void => handle.close();
}
