import { describe, expect, it } from "vitest";
import { detectCurrentTerm } from "../../extension/term";

describe("extension current term detection", () => {
  it("starts the autumn term on the Monday on or before September 1", () => {
    const detected = detectCurrentTerm(new Date(2026, 8, 10));
    expect(detected.academicYear).toBe("2026-2027");
    expect(detected.termCode).toBe("1");
    expect(detected.semesterStart).toBe("2026-08-31");
    expect(detected.teachingWeeks).toBe(20);
  });

  it("keeps January in the previous autumn term", () => {
    const detected = detectCurrentTerm(new Date(2027, 0, 15));
    expect(detected.academicYear).toBe("2026-2027");
    expect(detected.season).toBe("秋季学期");
    expect(detected.semesterStart).toBe("2026-08-31");
  });

  it("switches to the spring term from February", () => {
    const detected = detectCurrentTerm(new Date(2027, 2, 1));
    expect(detected.academicYear).toBe("2026-2027");
    expect(detected.termCode).toBe("2");
    expect(detected.season).toBe("春季学期");
    expect(detected.semesterStart).toBe("2027-02-15");
  });
});
