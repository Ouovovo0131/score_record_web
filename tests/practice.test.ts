import assert from "node:assert/strict";
import test from "node:test";
import { filterPracticeRecords } from "../src/lib/practice";

test("practice filters combine subject and inclusive local date windows", () => {
  const records = [
    { subject: "english", practiceDate: "2026-12-10" },
    { subject: "english", practiceDate: "2026-12-04" },
    { subject: "english", practiceDate: "2026-12-03" },
    { subject: "math", practiceDate: "2026-12-05" },
    { subject: "english", practiceDate: "2026-12-11" },
    { subject: "english", practiceDate: "2026-11-11" },
    { subject: "english", practiceDate: "2026-11-10" },
  ];
  const today = new Date(2026, 11, 10, 12);
  assert.deepEqual(filterPracticeRecords(records, "english", "7", today), records.slice(0, 2));
  assert.deepEqual(filterPracticeRecords(records, "math", "7", today), [records[3]]);
  assert.deepEqual(filterPracticeRecords(records, "english", "30", today), [records[0], records[1], records[2], records[5]]);
  assert.equal(filterPracticeRecords(records, "all", "all", today).length, records.length);
});
