import { el } from "./dom";
import { toneClass } from "./week";
import type { CalendarDocument, Occurrence, ProjectionResult } from "../calendar/types";

const SERIES_LIMIT = 600;

export interface ListHandlers {
  onSelectSeries(occurrences: Occurrence[], event: MouseEvent): void;
  onSelect(occurrence: Occurrence, event: MouseEvent): void;
  onOpen(occurrence: Occurrence): void;
  onContext(occurrence: Occurrence, event: MouseEvent): void;
  onToggleSeries(seriesKey: string): void;
  expanded: ReadonlySet<string>;
}

interface Series {
  key: string;
  uid: string;
  sourceId: string;
  sourceTitle: string;
  summary: string;
  occurrences: Occurrence[];
}

function seriesKey(occurrence: Occurrence): string {
  if (occurrence.meetingId) {
    return `${occurrence.sourceId}\u001f${occurrence.courseId ?? ""}\u001f${occurrence.meetingId}`;
  }
  return `${occurrence.sourceId}\u001f${occurrence.uid}`;
}

function buildSeries(occurrences: Occurrence[]): Series[] {
  const map = new Map<string, Series>();
  for (const occurrence of occurrences) {
    const key = seriesKey(occurrence);
    const series = map.get(key) ?? {
      key,
      uid: occurrence.uid,
      sourceId: occurrence.sourceId,
      sourceTitle: occurrence.sourceTitle,
      summary: occurrence.summary,
      occurrences: [],
    };
    series.occurrences.push(occurrence);
    map.set(key, series);
  }
  return [...map.values()].sort((left, right) => {
    const leftDate = left.occurrences[0]?.start.sortKey ?? "";
    const rightDate = right.occurrences[0]?.start.sortKey ?? "";
    return leftDate.localeCompare(rightDate) || left.summary.localeCompare(right.summary);
  });
}

function seriesMeta(series: Series): string {
  const teacher = series.occurrences.find((occurrence) => occurrence.teacher)?.teacher;
  const location = series.occurrences.find((occurrence) => occurrence.location)?.location;
  return [teacher, location].filter(Boolean).join(" · ") || "未提供教师或地点";
}

function occurrenceLabel(occurrence: Occurrence): string {
  const date = occurrence.start.date.slice(5).replace("-", "/");
  return occurrence.start.time ? `${date} ${occurrence.start.time}` : `${date} 全天`;
}

export function renderList(
  doc: CalendarDocument,
  projection: ProjectionResult,
  selected: ReadonlySet<string>,
  handlers: ListHandlers,
): HTMLElement {
  const container = el("div", { class: "list-canvas" });
  const sections = new Map<string, { title: string; tone: string; occurrences: Occurrence[] }>();
  const knownGroups = new Map(doc.groups.map((group) => [group.id, group]));
  for (const occurrence of projection.occurrences) {
    const group = occurrence.groupId ? knownGroups.get(occurrence.groupId) : undefined;
    const key = group ? `group:${group.id}` : "ungrouped";
    const section = sections.get(key) ?? {
      title: group?.title ?? "未分组事件",
      tone: toneClass(group?.id),
      occurrences: [],
    };
    section.occurrences.push(occurrence);
    sections.set(key, section);
  }
  if (sections.size === 0) {
    container.append(el("p", { class: "empty-note", text: "当前文档还没有事件。导入 ICS 或课表后即可开始整理。" }));
    return container;
  }
  let seriesCount = 0;
  const sortedSections = [...sections.entries()].sort(([leftKey, left], [rightKey, right]) => {
    if (leftKey === "ungrouped") return 1;
    if (rightKey === "ungrouped") return -1;
    return left.title.localeCompare(right.title, "zh-CN");
  });
  for (const [, section] of sortedSections) {
    const block = el("section", { class: "list-section" });
    const header = el("div", { class: "list-section-head" });
    header.append(
      el("span", { class: `tone-dot ${section.tone}`, attrs: { "aria-hidden": "true" } }),
      el("h3", { text: section.title }),
      el("span", { class: "count-badge", text: `${section.occurrences.length} 个事件` }),
    );
    block.append(header);
    const seriesList = buildSeries(section.occurrences);
    for (const series of seriesList) {
      if (seriesCount >= SERIES_LIMIT) break;
      seriesCount += 1;
      const expanded = handlers.expanded.has(series.key);
      const row = el("div", { class: `series${expanded ? " expanded" : ""}` });
      const main = el("button", {
        class: "series-main",
        attrs: { type: "button", "aria-expanded": String(expanded), "aria-label": `${series.summary}，${series.occurrences.length} 次` },
      });
      main.append(
        el("span", { class: `tone-bar ${toneClass(series.occurrences[0]?.groupId)}`, attrs: { "aria-hidden": "true" } }),
        el("span", { class: "series-text" }, [
          el("span", { class: "series-title", text: series.summary }),
          el("span", { class: "series-meta", text: `${seriesMeta(series)} · ${series.sourceTitle}` }),
        ]),
        el("span", { class: "count-badge", text: `${series.occurrences.length} 次` }),
      );
      const toggle = el("button", {
        class: "series-toggle",
        text: expanded ? "收起" : "展开",
        attrs: { type: "button", "aria-label": expanded ? "收起发生事件" : "展开发生事件" },
      });
      main.addEventListener("click", (event) => {
        const groupOccurrences = series.occurrences;
        handlers.onSelectSeries(groupOccurrences, event);
        if (event.detail === 2) handlers.onOpen(groupOccurrences[0]!);
      });
      main.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        handlers.onContext(series.occurrences[0]!, event);
      });
      toggle.addEventListener("click", () => handlers.onToggleSeries(series.key));
      row.append(main, toggle);
      if (expanded) {
        const occurrences = el("div", { class: "occurrence-strip" });
        for (const occurrence of series.occurrences) {
          const chip = el("button", {
            class: [
              "occurrence-chip",
              selected.has(occurrence.key) ? "selected" : "",
              occurrence.kind === "cancelled" ? "is-cancelled" : "",
            ]
              .filter(Boolean)
              .join(" "),
            text: `${occurrenceLabel(occurrence)}${occurrence.kind === "cancelled" ? " · 已取消" : occurrence.kind === "rescheduled" ? " · 调课" : ""}`,
            attrs: { type: "button", "aria-pressed": String(selected.has(occurrence.key)) },
          });
          chip.addEventListener("click", (event) => handlers.onSelect(occurrence, event));
          chip.addEventListener("dblclick", () => handlers.onOpen(occurrence));
          chip.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            handlers.onContext(occurrence, event);
          });
          occurrences.append(chip);
        }
        row.append(occurrences);
      }
      block.append(row);
    }
    container.append(block);
  }
  if (seriesCount >= SERIES_LIMIT) {
    container.append(el("p", { class: "empty-note", text: `事件系列较多，列表仅显示前 ${SERIES_LIMIT} 个系列；可使用周视图查看。` }));
  }
  return container;
}
