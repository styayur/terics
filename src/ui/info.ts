import { APP_VERSION } from "../core/types";
import {
  DOC_MAX_BYTES,
  DOC_MAX_COMPONENTS,
  DOC_MAX_OCCURRENCES,
  DOC_MAX_SOURCES,
  ICS_MAX_BYTES,
  SERIES_MAX_OCCURRENCES,
  type CalendarDocument,
} from "../calendar/types";
import { el } from "./dom";
import { showDialog } from "./dialogs";

interface InfoTab {
  id: string;
  label: string;
  render: () => HTMLElement;
}

function section(title: string, children: Array<Node | string>): HTMLElement {
  const node = el("section", { class: "info-section" }, [el("h3", { text: title })]);
  node.append(...children);
  return node;
}

function bulletList(items: string[], className = "info-list"): HTMLElement {
  return el("ul", { class: className }, items.map((item) => el("li", { text: item })));
}

function workspaceTab(doc: CalendarDocument): HTMLElement {
  const container = el("div", { class: "info-panel-body" });
  if (doc.sources.length === 0) {
    container.append(
      el("p", { class: "info-empty", text: "当前还没有导入课表。导入的 ICS、CSV、HTML、XLSX 与工作区文件都只在这个浏览器里解析和保存。" }),
    );
  } else {
    const grid = el("dl", { class: "info-grid" });
    grid.append(
      el("dt", { text: "标题" }),
      el("dd", { text: doc.settings.title || "我的课表" }),
      el("dt", { text: "学期开始" }),
      el("dd", { text: `${doc.settings.semesterStart}（${doc.settings.teachingWeeks} 教学周）` }),
      el("dt", { text: "时区" }),
      el("dd", { text: doc.settings.timezone || "Asia/Shanghai" }),
      el("dt", { text: "来源" }),
      el("dd", { text: String(doc.sources.length) }),
      el("dt", { text: "事件" }),
      el("dd", { text: String(doc.sources.reduce((sum, source) => sum + source.stats.events, 0)) }),
      el("dt", { text: "课程组" }),
      el("dd", { text: String(doc.groups.length) }),
      el("dt", { text: "修订" }),
      el("dd", { text: String(doc.revision) }),
    );
    container.append(grid);
    const rows = el("ul", { class: "info-source-list" });
    for (const source of doc.sources) {
      const warnings = source.warnings.length > 0 ? ` · ${source.warnings.length} 条提示` : "";
      rows.append(
        el("li", {}, [
          el("span", { class: "info-source-title", text: source.title }),
          el("span", { class: "info-source-meta", text: `${source.stats.events} 个事件 · ${source.kind}${warnings}` }),
        ]),
      );
    }
    container.append(section("数据来源", [rows]));

    const warnings = doc.sources.flatMap((source) =>
      source.warnings.map((warning) => `${source.title}：${warning}`),
    );
    container.append(
      section("解析警告", [
        warnings.length > 0
          ? bulletList(warnings.slice(0, 12).concat(warnings.length > 12 ? [`…另有 ${warnings.length - 12} 条`] : []))
          : el("p", { class: "info-note", text: "没有未处理的解析警告。" }),
      ]),
    );
  }
  container.append(
    section("保存与验证", [
      bulletList([
        "编辑后自动保存到本机浏览器 IndexedDB；关闭标签页或离线后仍可恢复。",
        "每次载入工作区都会校验 schema、事件配额与来源数量，损坏数据不会静默覆盖。",
        "ICS 原始行在本地文档中逐行保留；转换格式的导入文件同时保留原始备份，可再次下载。",
        "撤销历史保存在内存中（最多 40 步），关闭页面后不会保留。",
      ]),
      el("p", {
        class: "info-note",
        text: `当前限制：最多 ${DOC_MAX_SOURCES} 个来源、${DOC_MAX_COMPONENTS.toLocaleString("zh-CN")} 个组件、${DOC_MAX_OCCURRENCES.toLocaleString("zh-CN")} 个发生事件；单个重复系列最多 ${SERIES_MAX_OCCURRENCES} 个实例。`,
      }),
    ]),
  );
  return container;
}

function usageTab(): HTMLElement {
  const container = el("div", { class: "info-panel-body" });
  container.append(
    section("导入", [
      bulletList([
        "支持 ICS、教务 CSV / HTML / XLSX、terics 工作区 JSON，以及浏览器扩展交接的课表。",
        "可以一次导入多个文件；导入前会显示合并预览，逐项列出重复、修订和 UID 冲突。",
        `单个 ICS 上限 ${ICS_MAX_BYTES / 1024 / 1024} MiB，工作区上限 ${DOC_MAX_BYTES / 1024 / 1024} MiB，最多 ${DOC_MAX_SOURCES} 个来源。`,
        "浏览器扩展可以把教务课表交接给这个页面；交接内容只在本地解析，导入前同样显示预览。",
        "示例课表在右上角「更多操作」菜单中。",
      ]),
    ]),
    section("编辑", [
      bulletList([
        "点击事件选中，再次点击或从右键菜单打开详情与编辑。",
        "支持修改标题、地点、教师与备注；批量选择后统一编辑。",
        "课程组用于整理课程，但不会仅凭名称自动合并外部 ICS 的事件。",
        "重复系列可选「仅此次发生」创建 RECURRENCE-ID 例外，或「整个系列」修改主事件。",
        "右键菜单支持调整时间、取消本次、安排补课与删除整个系列；工具栏可批量平移日期。",
        "学期设置中可编辑作息制度，并按作息把结构化事件重算为节次时间；「更多」菜单提供学期迁移与恢复导入原始数据。",
        "撤销与重做覆盖导入、编辑、分组、时间调整与删除；历史最多 40 步。",
      ]),
    ]),
    section("快捷键", [
      bulletList([
        "Ctrl+O：导入文件",
        "Ctrl+S：下载工作区 JSON",
        "Ctrl+Z / Ctrl+Shift+Z 或 Ctrl+Y：撤销 / 重做",
        "Delete：删除选中事件",
        "Esc：关闭菜单、详情或清除选择",
      ]),
    ]),
    section("导出与安全", [
      bulletList([
        "导出保留 UID、RRULE、RECURRENCE-ID、VALARM、TZID、X-* 与未知合法属性。",
        "时区定义冲突时会阻止导出，并要求你明确选择保留第一份定义或分别导出各来源。",
        "工作区 JSON 可整体保存并在之后打开恢复，包含原始备份与课程组。",
        "文件不上传、不要求账号、不发送遥测，也不加载外部字体或图标。",
        "terics 不直接连接 Google Calendar 或其他第三方日历。导出的标准 ICS 可由你在所选日历应用中手动导入。",
      ]),
    ]),
  );
  return container;
}

function aboutTab(): HTMLElement {
  const container = el("div", { class: "info-panel-body" });
  const repo = el("a", {
    text: "github.com/styayur/terics",
    attrs: { href: "https://github.com/styayur/terics", target: "_blank", rel: "noreferrer noopener" },
  });
  container.append(
    el("div", { class: "info-product" }, [
      el("p", { class: "info-product-name", text: "terics · Cadence" }),
      el("p", { class: "info-version", text: `v${APP_VERSION} · 稳定版` }),
    ]),
    section("关于", [
      el("p", {
        class: "info-note",
        text: "本地优先的课表工作台：导入、按教学周整理、批量编辑，再导出标准 ICS。桌面版与浏览器扩展共用同一套本地处理逻辑。",
      }),
      el("p", { class: "info-note" }, [el("span", { text: "源码与问题反馈：" }), repo]),
      el("p", { class: "info-note" }, [
        el("span", { text: "发行与文档：" }),
        el("a", {
          text: "Releases",
          attrs: { href: "https://github.com/styayur/terics/releases", target: "_blank", rel: "noreferrer noopener" },
        }),
        el("span", { text: " · " }),
        el("a", {
          text: "README",
          attrs: { href: "https://github.com/styayur/terics#readme", target: "_blank", rel: "noreferrer noopener" },
        }),
      ]),
      el("p", { class: "info-note", text: "MIT License。此页面是静态站点，可离线使用。" }),
    ]),
    section("外部依赖与边界", [
      bulletList([
        "不包含 Google 原生同步、OAuth 或任何第三方日历网络请求。",
        "真实教务系统登录属于外部条件，Web 端不读取 Cookie 或密码。",
        "本版本不包含账号系统、遥测、第三方分析 SDK、远程课表存储或外部字体 / 图标请求。",
        "模拟设备、触屏与辅助技术的自动化检查不等同于真实设备或人工验收。",
      ]),
    ]),
  );
  return container;
}

export function openInfoDialog(doc: CalendarDocument): void {
  const tabs: InfoTab[] = [
    { id: "workspace", label: "当前工作区", render: () => workspaceTab(doc) },
    { id: "usage", label: "使用", render: usageTab },
    { id: "about", label: "关于", render: aboutTab },
  ];
  const tablist = el("div", { class: "info-tabs", attrs: { role: "tablist", "aria-label": "信息分类" } });
  const buttons: HTMLButtonElement[] = [];
  const panels: HTMLElement[] = [];
  tabs.forEach((tab, index) => {
    const button = el("button", {
      class: `info-tab${index === 0 ? " is-active" : ""}`,
      text: tab.label,
      attrs: {
        type: "button",
        role: "tab",
        id: `info-tab-${tab.id}`,
        "aria-selected": String(index === 0),
        "aria-controls": `info-panel-${tab.id}`,
        tabindex: index === 0 ? "0" : "-1",
      },
    });
    const panel = el("div", {
      class: "info-panel",
      attrs: { role: "tabpanel", id: `info-panel-${tab.id}`, "aria-labelledby": `info-tab-${tab.id}` },
    });
    panel.append(tab.render());
    panel.hidden = index !== 0;
    buttons.push(button);
    panels.push(panel);
    tablist.append(button);
  });

  const selectTab = (index: number, focus = false): void => {
    buttons.forEach((button, current) => {
      const active = current === index;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      panels[current]!.hidden = !active;
    });
    if (focus) buttons[index]!.focus();
  };

  tablist.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(".info-tab");
    if (!button) return;
    const index = buttons.indexOf(button);
    if (index >= 0) selectTab(index);
  });

  tablist.addEventListener("keydown", (event) => {
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (current + 1) % buttons.length;
    else if (event.key === "ArrowLeft") next = (current - 1 + buttons.length) % buttons.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    if (next === null) return;
    event.preventDefault();
    selectTab(next, true);
  });

  const body = el("div", { class: "info-body" }, [tablist, ...panels]);
  showDialog({ title: "信息", body, className: "info-dialog" });
  window.requestAnimationFrame(() => buttons[0]!.focus());
}
