import { describe, expect, it } from "vitest";
import {
  buildContentLine,
  escapeTextValue,
  foldContentLine,
  parseContentLine,
  unescapeTextValue,
  unfoldContentLines,
} from "../../src/calendar/content";
import { parseIcsCalendar } from "../../src/calendar/parse";

describe("ICS content lines", () => {
  it("parses quoted parameters, groups and escaped parameter values", () => {
    const line = parseContentLine('DTSTART;TZID="America/New_York";VALUE=DATE:20260907', 1);
    expect(line.name).toBe("DTSTART");
    expect(line.params).toEqual([
      { name: "TZID", values: ["America/New_York"] },
      { name: "VALUE", values: ["DATE"] },
    ]);
    expect(line.value).toBe("20260907");
    const grouped = parseContentLine("group.EMAIL;TYPE=WORK:mail@example.com", 2);
    expect(grouped.group).toBe("group");
    expect(grouped.name).toBe("EMAIL");
  });

  it("round-trips TEXT escapes", () => {
    const original = "教师：张三, 地点：A;1\\2\n第二行";
    const escaped = escapeTextValue(original);
    expect(escaped).not.toContain("\n");
    expect(unescapeTextValue(escaped)).toBe(original);
  });

  it("unfolds CRLF continuation lines, strips BOM and folds within 75 UTF-8 bytes", () => {
    const text = "\uFEFFBEGIN:VCALENDAR\r\nX-LONG:abc\r\n def\r\nEND:VCALENDAR\r\n";
    expect(unfoldContentLines(text)).toEqual(["BEGIN:VCALENDAR", "X-LONG:abcdef", "END:VCALENDAR"]);
    const line = buildContentLine("DESCRIPTION", "数学课".repeat(40));
    const folded = foldContentLine(line);
    for (const part of folded.split("\r\n")) {
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(unfoldContentLines(folded).join("")).toBe(line);
  });

  it("rejects multiple VCALENDAR blocks, mismatched END and excessive nesting", () => {
    const single = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}END:VCALENDAR\r\n`;
    expect(() => parseIcsCalendar(single("") + single(""))).toThrow(/多个 VCALENDAR/);
    expect(() => parseIcsCalendar("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nEND:VTODO\r\nEND:VCALENDAR")).toThrow(/不匹配/);
    const nested = "BEGIN:VCALENDAR\r\n" + "BEGIN:X-A\r\n".repeat(9) + "END:X-A\r\n".repeat(9) + "END:VCALENDAR\r\n";
    expect(() => parseIcsCalendar(nested)).toThrow(/嵌套层级/);
    expect(() => parseIcsCalendar("BEGIN:VCALENDAR\r\nNOVALUE\r\nEND:VCALENDAR")).toThrow();
  });

  it("keeps text values with commas and semicolons intact through parse and serialize", () => {
    const text = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:text@terics.test",
      "DTSTART;TZID=Asia/Shanghai:20260907T080000",
      "SUMMARY:数学\\, 物理\\; 化学",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const parsed = parseIcsCalendar(text);
    const summary = parsed.calendar.components[0]!.properties.find((property) => property.name === "SUMMARY");
    expect(summary?.value).toBe("数学\\, 物理\\; 化学");
    expect(unescapeTextValue(summary!.value)).toBe("数学, 物理; 化学");
  });
});
