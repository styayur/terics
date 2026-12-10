import { mondayOfIso } from "../src/core/dates";

export interface DetectedTerm {
  academicYear: string;
  termCode: string;
  termName: string;
  season: string;
  semesterStart: string;
  teachingWeeks: number;
}

export function detectCurrentTerm(now = new Date()): DetectedTerm {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  if (month >= 9) {
    return {
      academicYear: `${year}-${year + 1}`,
      termCode: "1",
      termName: `${year}-${year + 1} 秋季课表`,
      season: "秋季学期",
      semesterStart: mondayOfIso(`${year}-09-01`),
      teachingWeeks: 20,
    };
  }
  if (month <= 1) {
    return {
      academicYear: `${year - 1}-${year}`,
      termCode: "1",
      termName: `${year - 1}-${year} 秋季课表`,
      season: "秋季学期",
      semesterStart: mondayOfIso(`${year - 1}-09-01`),
      teachingWeeks: 20,
    };
  }
  return {
    academicYear: `${year - 1}-${year}`,
    termCode: "2",
    termName: `${year - 1}-${year} 春季课表`,
    season: "春季学期",
    semesterStart: mondayOfIso(`${year}-02-15`),
    teachingWeeks: 20,
  };
}
