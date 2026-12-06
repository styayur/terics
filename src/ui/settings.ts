import { mondayOfIso } from "../core/dates";
import { button, el } from "./dom";
import { showToast, showDialog } from "./dialogs";
import type { CalendarDocument, CalendarSource, DocumentSettings } from "../calendar/types";

export interface SettingsHandlers {
  onApply: (settings: DocumentSettings) => void;
  onRemoveSource: (sourceId: string) => Promise<boolean>;
  onDownloadSource: (source: CalendarSource) => void;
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
  const deadline = el("p", { class: "dialog-desc", text: "学期与作息只影响周次映射和导出标题；不会改动 ICS 中事件的时区与钟面时间。" });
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
    const remove = button("移除", "danger-text-button small", () => {
      void (async () => {
        const removed = await handlers.onRemoveSource(source.id);
        if (removed) close();
      })();
    });
    actions.append(download, remove);
    row.append(info, actions);
    sourceSection.append(row);
  }
  body.append(sourceSection);
  body.append(
    el("p", {
      class: "inspector-footnote",
      text: "所有解析、编辑与保存都在本机浏览器中完成。Google 同步只在你主动连接后读取你选择的日历。",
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
    try {
      const settings: DocumentSettings = {
        title: title.value.trim().slice(0, 80) || "我的课表",
        semesterStart: mondayOfIso(startValue),
        teachingWeeks: weekValue,
        timezone: zone,
        alarmMinutes: Math.round(alarmValue),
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
