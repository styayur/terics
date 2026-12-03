import createDOMPurify from "dompurify";

export function parseSafeHtml(html: string): Element {
  // Keep only the structure needed for timetable text and dropped links.
  // Construct lazily so CLI callers can install their DOM before parsing.
  const root = createDOMPurify(window).sanitize(html, {
    ALLOWED_TAGS: [
      "a", "br", "caption", "col", "colgroup", "div", "li", "ol", "p",
      "parsererror", "span", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
    ],
    ALLOWED_ATTR: ["href", "rowspan", "colspan"],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    RETURN_DOM: true,
  });
  return root ?? window.document.createElement("body");
}
