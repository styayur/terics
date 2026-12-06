import { IcsError, parseContentLine, unfoldContentLines } from "./content";
import {
  ICS_MAX_DEPTH,
  ICS_MAX_BYTES,
  DOC_MAX_COMPONENTS,
  type CalendarSourceStats,
  type IcsComponent,
  type IcsProperty,
} from "./types";

export interface ParsedIcs {
  calendar: IcsComponent;
  warnings: string[];
  stats: CalendarSourceStats;
}

function emptyStats(): CalendarSourceStats {
  return { components: 0, events: 0, todos: 0, journals: 0, timezones: 0 };
}

export function countComponents(component: IcsComponent): number {
  return 1 + component.components.reduce((sum, child) => sum + countComponents(child), 0);
}

export function findProperty(component: IcsComponent, name: string): IcsProperty | undefined {
  return component.properties.find((property) => property.name === name);
}

export function propertyValues(component: IcsComponent, name: string): IcsProperty[] {
  return component.properties.filter((property) => property.name === name);
}

export function parseIcsCalendar(text: string): ParsedIcs {
  const byteLength = new TextEncoder().encode(text).byteLength;
  if (byteLength > ICS_MAX_BYTES) {
    throw new IcsError(`ICS 文件超过 ${(ICS_MAX_BYTES / 1024 / 1024).toFixed(0)} MiB 安全上限`);
  }
  if (text.length > 0 && text.replace(/\s/g, "") === "") throw new IcsError("ICS 文件没有内容");
  const lines = unfoldContentLines(text);
  const calendar: IcsComponent = { name: "VCALENDAR", properties: [], components: [] };
  const stack: Array<{ component: IcsComponent; lineNumber: number }> = [];
  let rootCalendarCount = 0;
  let lineNumber = 0;
  let totalComponents = 1;

  for (const line of lines) {
    lineNumber += 1;
    if (line.trim() === "") continue;
    const property = parseContentLine(line, lineNumber);
    if (property.name === "BEGIN") {
      const name = property.value.trim().toUpperCase();
      if (!/^[A-Z0-9-]+$/.test(name)) throw new IcsError(`组件名称无效：${property.value}`, lineNumber);
      if (stack.length === 0) {
        if (name !== "VCALENDAR") throw new IcsError("ICS 必须以 BEGIN:VCALENDAR 开始", lineNumber);
        rootCalendarCount += 1;
        if (rootCalendarCount > 1) {
          throw new IcsError("一个文件包含多个 VCALENDAR；请拆分后分别导入，以免静默合并不同来源", lineNumber);
        }
        stack.push({ component: calendar, lineNumber });
        continue;
      }
      if (stack.length >= ICS_MAX_DEPTH + 1) throw new IcsError("组件嵌套层级超过安全上限", lineNumber);
      const parent = stack[stack.length - 1]!.component;
      const child: IcsComponent = { name, properties: [], components: [] };
      parent.components.push(child);
      totalComponents += 1;
      if (totalComponents > DOC_MAX_COMPONENTS) throw new IcsError("组件数量超过安全上限", lineNumber);
      stack.push({ component: child, lineNumber });
      continue;
    }
    if (property.name === "END") {
      const name = property.value.trim().toUpperCase();
      const current = stack.pop();
      if (!current) throw new IcsError(`多余的 END:${name}`, lineNumber);
      if (current.component.name !== name) {
        throw new IcsError(`END:${name} 与 BEGIN:${current.component.name} 不匹配`, lineNumber);
      }
      if (stack.length === 0 && name === "VCALENDAR") {
        // Calendar closed; remaining lines may only be blank (already skipped).
      }
      continue;
    }
    if (stack.length === 0) throw new IcsError("属性出现在 VCALENDAR 之外", lineNumber);
    const target = stack[stack.length - 1]!.component;
    target.properties.push(property);
  }

  if (stack.length > 0) {
    const open = stack[stack.length - 1]!;
    throw new IcsError(`${open.component.name} 缺少 END`, open.lineNumber);
  }
  if (rootCalendarCount === 0) throw new IcsError("没有找到 BEGIN:VCALENDAR");

  const stats = emptyStats();
  const warnings: string[] = [];
  let missingUid = 0;
  const walk = (component: IcsComponent): void => {
    stats.components += 1;
    if (component.name === "VEVENT") {
      stats.events += 1;
      if (!findProperty(component, "UID")) missingUid += 1;
    } else if (component.name === "VTODO") {
      stats.todos += 1;
    } else if (component.name === "VJOURNAL") {
      stats.journals += 1;
    } else if (component.name === "VTIMEZONE") {
      stats.timezones += 1;
    }
    for (const child of component.components) walk(child);
  };
  walk(calendar);

  if (!findProperty(calendar, "VERSION")) warnings.push("缺少 VERSION 属性；已按 iCalendar 2.0 读取");
  if (missingUid > 0) warnings.push(`${missingUid} 个事件缺少 UID；这些事件将使用临时身份，保存时会补齐稳定 UID`);
  const known = new Set(["VEVENT", "VTODO", "VJOURNAL", "VFREEBUSY", "VTIMEZONE", "VALARM"]);
  const unknown = calendar.components.filter((component) => !known.has(component.name));
  if (unknown.length > 0) {
    const names = [...new Set(unknown.map((component) => component.name))].join(", ");
    warnings.push(`保留 ${unknown.length} 个非课程组件（${names}）`);
  }
  if (stats.todos > 0 || stats.journals > 0) {
    warnings.push(`文件中还包含 ${stats.todos} 个待办、${stats.journals} 条日志；它们不会被当作课程，但会原样保留`);
  }
  return { calendar, warnings, stats };
}

export function calendarDisplayName(calendar: IcsComponent): string | undefined {
  const property = findProperty(calendar, "X-WR-CALNAME");
  if (!property) return undefined;
  return property.value.trim() || undefined;
}
