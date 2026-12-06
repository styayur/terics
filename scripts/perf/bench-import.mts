import { performance } from "node:perf_hooks";
import { stressCsv } from "./stress-csv.mjs";
import { parseTimetableFile } from "../../src/core/parsers";
import { rawCoursesToV2 } from "../../src/v2/convert";
import { generateIcsV2 } from "../../src/v2/ics";
import { parseSource } from "../../src/calendar/document";
import { planMerge } from "../../src/calendar/merge";
import { applyMerge } from "../../src/calendar/merge";
import { createEmptyDocument } from "../../src/calendar/document";
import { projectDocument } from "../../src/calendar/project";

const csv = stressCsv();
const bytes = new TextEncoder().encode(csv);

async function timed<T>(label: string, action: () => Promise<T> | T): Promise<T> {
  const start = performance.now();
  const result = await action();
  console.log(label, Math.round(performance.now() - start), "ms");
  return result;
}

const parsed = await timed("parseTimetableFile", () => parseTimetableFile({ bytes, fileName: "stress.csv" }));
const timetable = await timed("rawCoursesToV2", () =>
  rawCoursesToV2(parsed, {
    sourceKind: "file",
    adapterId: "generic-file",
    adapterVersion: "0.7.0-rc.2",
    title: "压力课表",
    semesterStart: "2026-08-31",
    teachingWeeks: 20,
    timezone: "Asia/Shanghai",
  }),
);
const generated = await timed("generateIcsV2", () => generateIcsV2(timetable, { now: new Date(), alarmMinutes: 0 }));
console.log("ics bytes", generated.ics.length);
const source = await timed("parseSource", () =>
  parseSource({ text: generated.ics, fileName: "stress.ics", kind: "csv", title: "压力课表", timetable }),
);
const doc = createEmptyDocument();
const bundle = { source: source.source, groups: source.groups };
const plan = await timed("planMerge", () => planMerge(doc, [bundle]));
await timed("applyMerge", () => applyMerge(doc, plan, [bundle], "skip"));
await timed("projectDocument", () => projectDocument(doc));
console.log("events", source.source.stats.events, "components", JSON.stringify(source.source.stats));
