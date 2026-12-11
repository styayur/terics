import { addDaysIso, daysBetween, mondayOfIso, timeToMinutes } from "../core/dates";
import { effectivePeriods } from "../calendar/time";
import { el } from "./dom";
import type { CalendarDocument, Occurrence, PeriodDefinition, ProjectionResult } from "../calendar/types";

const ROW_HEIGHT = 64;
const WEEKDAY_NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export interface WeekHandlers {
  onSelect(occurrence: Occurrence, event: MouseEvent): void;
  onOpen(occurrence: Occurrence): void;
  onContext(occurrence: Occurrence, event: MouseEvent): void;
  onWeekChange(week: number): void;
  onDrop?(occurrenceKey: string, date: string, periodIndex: number): void;
  onDropCancelled?(): void;
}

export interface WeekOptions {
  week: number;
  today?: Date;
}

export function maxSelectableWeek(doc: CalendarDocument, projection: ProjectionResult): number {
  return Math.max(1, Math.min(30, Math.max(doc.settings.teachingWeeks, projection.maxWeek, 1)));
}

export function currentWeek(doc: CalendarDocument, today = new Date()): number {
  const start = mondayOfIso(doc.settings.semesterStart);
  const local = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const offset = daysBetween(start, local);
  const week = Math.floor(offset / 7) + 1;
  const weeks = Math.max(1, Math.min(30, doc.settings.teachingWeeks || 1));
  return Math.max(1, Math.min(weeks, week));
}

function periodPosition(time: string, periods: PeriodDefinition[]): number {
  const minutes = timeToMinutes(time);
  const inside = periods.findIndex((period) => minutes >= timeToMinutes(period.start) && minutes < timeToMinutes(period.end));
  if (inside >= 0) return inside;
  const next = periods.findIndex((period) => timeToMinutes(period.start) >= minutes);
  return next >= 0 ? next : periods.length - 1;
}

function periodEndPosition(startPosition: number, endTime: string | undefined, periods: PeriodDefinition[]): number {
  if (!endTime) return startPosition;
  const minutes = timeToMinutes(endTime);
  let position = startPosition;
  periods.forEach((period, index) => {
    if (timeToMinutes(period.start) < minutes) position = index;
  });
  return Math.max(startPosition, position);
}

interface PlacedOccurrence {
  occurrence: Occurrence;
  startIndex: number;
  endIndex: number;
  lane: number;
}

function lanePlacement(list: Occurrence[], periods: PeriodDefinition[]): { items: PlacedOccurrence[]; lanes: number } {
  const sorted = [...list].sort((left, right) => left.start.time.localeCompare(right.start.time));
  const laneEnds: number[] = [];
  const items: PlacedOccurrence[] = [];
  for (const occurrence of sorted) {
    const startIndex = periodPosition(occurrence.start.time, periods);
    const endIndex = periodEndPosition(startIndex, occurrence.end?.time, periods);
    let lane = laneEnds.findIndex((end) => end < startIndex);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(endIndex);
    } else {
      laneEnds[lane] = endIndex;
    }
    items.push({ occurrence, startIndex, endIndex, lane });
  }
  return { items, lanes: Math.max(1, laneEnds.length) };
}

function toneFor(groupId: string | undefined): string {
  if (!groupId) return "tone-none";
  let hash = 0;
  for (let index = 0; index < groupId.length; index += 1) hash = (hash * 31 + groupId.charCodeAt(index)) >>> 0;
  return `tone-${hash % 5}`;
}

export const toneClass = toneFor;

function isChipOccurrence(occurrence: Occurrence, periods: PeriodDefinition[]): boolean {
  if (occurrence.allDay || !occurrence.start.time) return true;
  const minutes = timeToMinutes(occurrence.start.time);
  const first = periods[0]!;
  const last = periods[periods.length - 1]!;
  return minutes < timeToMinutes(first.start) || minutes >= timeToMinutes(last.end);
}

export function renderWeekRuler(doc: CalendarDocument, projection: ProjectionResult, week: number, handlers: WeekHandlers): HTMLElement {
  const weeks = maxSelectableWeek(doc, projection);
  const withEvents = new Set(projection.occurrences.filter((occurrence) => occurrence.week).map((occurrence) => occurrence.week));
  const ruler = el("div", { class: "week-ruler", attrs: { role: "group", "aria-label": "教学周" } });
  for (let index = 1; index <= weeks; index += 1) {
    const node = el("button", {
      class: `week-notch${index === week ? " selected" : ""}${withEvents.has(index) ? " has-events" : ""}`,
      text: String(index),
      attrs: { type: "button", "aria-label": `第 ${index} 周`, "aria-pressed": String(index === week) },
    });
    node.addEventListener("click", () => handlers.onWeekChange(index));
    ruler.append(node);
  }
  return ruler;
}

export function renderWeek(
  doc: CalendarDocument,
  projection: ProjectionResult,
  options: WeekOptions,
  selected: ReadonlySet<string>,
  handlers: WeekHandlers,
): HTMLElement {
  const weekStart = addDaysIso(mondayOfIso(doc.settings.semesterStart), (options.week - 1) * 7);
  const periods = effectivePeriods(doc.settings);
  const container = el("div", { class: "week-canvas" });
  const head = el("div", { class: "week-head" });
  head.append(el("div", { class: "week-corner", text: `${options.week} 周` }));
  const dates = WEEKDAY_NAMES.map((_, index) => addDaysIso(weekStart, index));
  const today = options.today ?? new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const dayColumns: HTMLElement[] = [];
  const chipLists: HTMLElement[] = [];
  dates.forEach((date, index) => {
    const column = el("div", { class: "day-header" });
    const label = el("div", { class: "day-label" });
    if (date === todayIso) label.classList.add("is-today");
    label.append(
      el("span", { class: "day-name", text: WEEKDAY_NAMES[index]! }),
      el("span", { class: "day-date", text: date.slice(5).replace("-", ".") }),
    );
    const chips = el("div", { class: "day-chips" });
    chipLists.push(chips);
    column.append(label, chips);
    head.append(column);
    dayColumns.push(el("div", { class: "day-column", dataset: { date } }));
  });

  const body = el("div", { class: "week-body" });
  const axis = el("div", { class: "time-axis" });
  for (const period of periods) {
    axis.append(
      el("div", { class: "time-slot", attrs: { title: `${period.label ?? `第 ${period.index} 节`} ${period.start}–${period.end}` } }, [
        el("span", { class: "period-index", text: String(period.index) }),
        el("span", { class: "period-time", text: period.start }),
      ]),
    );
  }
  body.append(axis);
  const slotsByColumn: HTMLElement[][] = [];
  for (const column of dayColumns) {
    const slots: HTMLElement[] = [];
    for (const period of periods) {
      const slot = el("div", { class: "week-slot", attrs: { "aria-hidden": "true", "data-period": period.index } });
      slots.push(slot);
      column.append(slot);
    }
    slotsByColumn.push(slots);
    body.append(column);
  }

  let activeDrag: string | null = null;
  let dropHandled = false;
  const clearDropMarkers = (): void => {
    for (const slots of slotsByColumn) for (const slot of slots) slot.classList.remove("drop-target");
  };
  dayColumns.forEach((column, dayIndex) => {
    const slots = slotsByColumn[dayIndex]!;
    const targetFromEvent = (event: DragEvent): number | null => {
      const rect = column.getBoundingClientRect();
      if (rect.height === 0) return null;
      const offset = Math.min(Math.max(0, event.clientY - rect.top), rect.height - 1);
      return Math.min(periods.length - 1, Math.floor((offset / rect.height) * periods.length));
    };
    const isCourseDrag = (event: DragEvent): boolean => {
      const types = Array.from(event.dataTransfer?.types ?? []);
      if (types.includes("Files")) return false;
      return Boolean(activeDrag) || types.includes("text/plain") || types.includes("application/x-terics-occurrence");
    };
    column.addEventListener("dragover", (event) => {
      if (!isCourseDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const index = targetFromEvent(event);
      if (index === null) return;
      clearDropMarkers();
      slots[index]?.classList.add("drop-target");
    });
    column.addEventListener("dragleave", (event) => {
      const related = event.relatedTarget as Node | null;
      if (related && column.contains(related)) return;
      clearDropMarkers();
    });
    column.addEventListener("drop", (event) => {
      if (!isCourseDrag(event)) return;
      event.preventDefault();
      const index = targetFromEvent(event);
      const key =
        activeDrag ||
        event.dataTransfer?.getData("application/x-terics-occurrence") ||
        event.dataTransfer?.getData("text/plain") ||
        "";
      clearDropMarkers();
      const period = index === null ? undefined : periods[index];
      if (!key || !period) return;
      dropHandled = true;
      handlers.onDrop?.(key, dates[dayIndex]!, period.index);
    });
  });

  const conflictKeys = new Set(projection.conflicts.flatMap((conflict) => conflict.keys));
  dates.forEach((date, dayIndex) => {
    const onDay = projection.occurrences.filter((occurrence) => occurrence.start.date === date);
    const chips = onDay.filter((occurrence) => isChipOccurrence(occurrence, periods));
    const timed = onDay.filter((occurrence) => !isChipOccurrence(occurrence, periods));
    const { items, lanes } = lanePlacement(timed, periods);
    const column = dayColumns[dayIndex]!;
    for (const placed of items) {
      const occurrence = placed.occurrence;
      const block = el("button", {
        class: [
          "event-block",
          toneFor(occurrence.groupId),
          selected.has(occurrence.key) ? "selected" : "",
          conflictKeys.has(occurrence.key) ? "has-conflict" : "",
          occurrence.kind === "cancelled" ? "is-cancelled" : "",
        ]
          .filter(Boolean)
          .join(" "),
        attrs: {
          type: "button",
          "aria-pressed": String(selected.has(occurrence.key)),
          "aria-label": `${occurrence.summary}，${occurrence.start.date} ${occurrence.start.time}`,
        },
        dataset: { key: occurrence.key },
      });
      block.style.top = `${placed.startIndex * ROW_HEIGHT + 3}px`;
      block.style.height = `${(placed.endIndex - placed.startIndex + 1) * ROW_HEIGHT - 6}px`;
      block.style.left = `calc(${(placed.lane / lanes) * 100}% + 3px)`;
      block.style.width = `calc(${100 / lanes}% - 6px)`;
      block.append(
        el("span", { class: "event-time", text: occurrence.start.time + (occurrence.end?.time ? `–${occurrence.end.time}` : "") }),
        el("span", { class: "event-title", text: occurrence.summary }),
        occurrence.location ? el("span", { class: "event-meta", text: occurrence.location }) : el("span"),
      );
      if (occurrence.kind === "cancelled") block.append(el("span", { class: "event-flag", text: "已取消" }));
      else if (occurrence.kind === "rescheduled") block.append(el("span", { class: "event-flag", text: "调课" }));
      else if (occurrence.kind === "changed") block.append(el("span", { class: "event-flag", text: "有变更" }));
      block.addEventListener("click", (event) => handlers.onSelect(occurrence, event));
      block.addEventListener("dblclick", () => handlers.onOpen(occurrence));
      block.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        handlers.onContext(occurrence, event);
      });
      if (occurrence.kind !== "cancelled") {
        block.draggable = true;
        block.setAttribute("draggable", "true");
        block.addEventListener("dragstart", (event) => {
          activeDrag = occurrence.key;
          dropHandled = false;
          block.classList.add("is-dragging");
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("application/x-terics-occurrence", occurrence.key);
            event.dataTransfer.setData("text/plain", occurrence.key);
          }
        });
        block.addEventListener("dragend", () => {
          block.classList.remove("is-dragging");
          clearDropMarkers();
          if (activeDrag && !dropHandled) handlers.onDropCancelled?.();
          activeDrag = null;
          dropHandled = false;
        });
      }
      column.append(block);
    }
    const chipList = chipLists[dayIndex]!;
    for (const occurrence of chips) {
      const chip = el("button", {
        class: `day-chip${selected.has(occurrence.key) ? " selected" : ""}${occurrence.kind === "cancelled" ? " is-cancelled" : ""}`,
        attrs: { type: "button", "aria-pressed": String(selected.has(occurrence.key)) },
        text: occurrence.allDay ? occurrence.summary : `${occurrence.start.time} ${occurrence.summary}`,
      });
      chip.addEventListener("click", (event) => handlers.onSelect(occurrence, event));
      chip.addEventListener("dblclick", () => handlers.onOpen(occurrence));
      chip.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        handlers.onContext(occurrence, event);
      });
      chipList.append(chip);
    }
  });

  container.append(head, body);
  return container;
}
