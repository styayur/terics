import { describe, expect, it } from "vitest";
import { escapeIcsText, foldIcsLine } from "../../src/core/ics";

function foldedLines(text: string): string[] {
  return text.split("\r\n");
}

describe("ICS line folding", () => {
  it("keeps short ASCII lines untouched", () => {
    const line = "SUMMARY:高等数学A";
    expect(foldIcsLine(line)).toBe(line);
    const ascii = `UID:${"a".repeat(7)}@terics`;
    expect(foldIcsLine(ascii)).toBe(ascii);
  });

  it("folds ASCII lines longer than 75 bytes with a single leading space", () => {
    const line = `DESCRIPTION:${"x".repeat(200)}`;
    const folded = foldIcsLine(line);
    const lines = foldedLines(folded);
    expect(lines.length).toBeGreaterThan(1);
    lines.slice(1).forEach((part) => expect(part.startsWith(" ")).toBe(true));
    lines.slice(1).forEach((part) => expect(part[1]).not.toBe(" "));
    const encoder = new TextEncoder();
    expect(encoder.encode(lines[0]!).length).toBeLessThanOrEqual(75);
    lines.slice(1).forEach((part) => expect(encoder.encode(part).length).toBeLessThanOrEqual(75));
  });

  it("counts Chinese characters as three bytes", () => {
    const withinLimit = `SUMMARY:${"课".repeat(22)}`;
    expect(new TextEncoder().encode(withinLimit).length).toBe(74);
    expect(foldIcsLine(withinLimit)).toBe(withinLimit);
    const over = `SUMMARY:${"课".repeat(23)}`;
    const lines = foldIcsLine(over).split("\r\n ");
    expect(lines).toHaveLength(2);
    expect(new TextEncoder().encode(lines[0]!).length).toBe(74);
    expect(lines[1]).toBe("课");
  });

  it("never splits surrogate pairs", () => {
    const line = `SUMMARY:${"🎓".repeat(20)}`;
    const parts = foldIcsLine(line).split("\r\n ");
    for (const part of parts) {
      expect(part).not.toMatch(/[\uD800-\uDBFF]$/);
      expect(part).not.toMatch(/^[\uDC00-\uDFFF]/);
    }
    expect(parts.join("")).toBe(line);
  });

  it("escapes text exactly once after normalization", () => {
    expect(escapeIcsText("教师：张三;地点：A101,备注\\n")).toBe("教师:张三\\;地点:A101\\,备注\\\\n");
  });
});
