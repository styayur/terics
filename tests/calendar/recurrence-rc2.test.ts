import { describe, expect, it } from "vitest";
import { expandRecurrence, parseRrule } from "../../src/calendar/recurrence";
import { parseIcsDateTime } from "../../src/calendar/values";

const START = parseIcsDateTime("20260907T080000")!;

function expand(rrule: string, range: [string, string] = ["2026-09-01", "2026-10-10"]): string[] {
  return expandRecurrence({
    start: START,
    rrule,
    rdates: [],
    exdates: [],
    rangeStart: range[0],
    rangeEnd: range[1],
  }).dates;
}

describe("rc.2 WKST semantics", () => {
  it("rolls weekly intervals on the WKST boundary", () => {
    expect(expand("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=SU")).toEqual([
      "2026-09-07",
      "2026-09-20",
      "2026-09-21",
      "2026-10-04",
      "2026-10-05",
    ]);
  });

  it("keeps Monday-based week boundaries as the default", () => {
    expect(expand("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU")).toEqual([
      "2026-09-07",
      "2026-09-13",
      "2026-09-21",
      "2026-09-27",
      "2026-10-05",
    ]);
  });

  it("counts occurrences using the WKST-based schedule", () => {
    expect(expand("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=SU;COUNT=2")).toEqual(["2026-09-07", "2026-09-20"]);
  });

  it("rejects an invalid WKST token instead of silently applying it", () => {
    const parsed = parseRrule("FREQ=WEEKLY;BYDAY=MO;WKST=XX");
    expect(parsed.unsupported).toContain("WKST=XX");
    expect(expand("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=XX")[0]).toBe("2026-09-07");
  });

  it("rejects ordinal BYDAY in a WEEKLY rule", () => {
    const parsed = parseRrule("FREQ=WEEKLY;BYDAY=2MO;COUNT=3");
    expect(parsed.rule).toBeUndefined();
    expect(parsed.unsupported).toContain("BYDAY=2MO");
    expect(expand("FREQ=WEEKLY;BYDAY=2MO;COUNT=3")).toEqual(["2026-09-07"]);
  });

  it("keeps ordinal BYDAY support for MONTHLY rules", () => {
    expect(expand("FREQ=MONTHLY;BYDAY=2TU;COUNT=3", ["2026-09-01", "2026-12-31"])).toEqual([
      "2026-09-07",
      "2026-09-08",
      "2026-10-13",
      "2026-11-10",
    ]);
  });
});
