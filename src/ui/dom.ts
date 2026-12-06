type Attrs = Record<string, string | number | boolean | undefined>;

export interface ElementOptions {
  class?: string;
  text?: string;
  attrs?: Attrs;
  dataset?: Record<string, string>;
  html?: string;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.class) node.className = options.class;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.html !== undefined) node.innerHTML = options.html;
  if (options.attrs) {
    for (const [name, value] of Object.entries(options.attrs)) {
      if (value === undefined || value === false) continue;
      if (value === true) node.setAttribute(name, "");
      else node.setAttribute(name, String(value));
    }
  }
  if (options.dataset) {
    for (const [name, value] of Object.entries(options.dataset)) node.dataset[name] = value;
  }
  for (const child of children) node.append(child);
  return node;
}

export function button(label: string, className = "", onClick?: (event: MouseEvent) => void): HTMLButtonElement {
  const node = el("button", { class: className, text: label, attrs: { type: "button" } });
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

export function clear(node: Element): void {
  node.replaceChildren();
}

export function qs<T extends Element>(selector: string, root: ParentNode = document): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`缺少 DOM 节点：${selector}`);
  return node;
}

export function icon(path: string, label?: string): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", label ? "false" : "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("icon");
  if (label) svg.setAttribute("role", "img"), svg.setAttribute("aria-label", label);
  const pathNode = document.createElementNS("http://www.w3.org/2000/svg", "path");
  pathNode.setAttribute("d", path);
  pathNode.setAttribute("fill", "none");
  pathNode.setAttribute("stroke", "currentColor");
  pathNode.setAttribute("stroke-width", "1.7");
  pathNode.setAttribute("stroke-linecap", "round");
  pathNode.setAttribute("stroke-linejoin", "round");
  svg.append(pathNode);
  return svg;
}

export function downloadText(fileName: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function formatTimeRange(startTime: string, endTime?: string): string {
  if (!startTime) return "全天";
  return endTime ? `${startTime}–${endTime}` : startTime;
}

export function formatDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const [, month, day] = date.split("-");
  return `${Number(month)} 月 ${Number(day)} 日`;
}

export function dateWithWeekday(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const parsed = new Date(`${date}T00:00:00Z`);
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][parsed.getUTCDay()];
  return `${date} ${weekday}`;
}

export function debounce<T extends (...args: never[]) => void>(fn: T, delay: number): T {
  let timer: number | undefined;
  return ((...args: never[]) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  }) as T;
}
