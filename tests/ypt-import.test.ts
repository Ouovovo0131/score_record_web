import assert from "node:assert/strict";
import test from "node:test";
import { parseYptOcrText } from "../src/lib/ypt-import";

test("parses a YPT daily screenshot OCR result", () => {
  const result = parseYptOcrText("2026/12/13 (週日) 4H 3M 化學 3:45:45 數學 0:17:43 To-do");
  assert.equal(result.date, "2026-12-13");
  assert.deepEqual(result.rows, [
    { label: "化學", subject: "science", minutes: 226, durationText: "3:45:45" },
    { label: "數學", subject: "math", minutes: 18, durationText: "0:17:43" },
  ]);
});

test("parses noisy OCR from a real YPT screenshot", async () => {
  const { mergeYptResults } = await import("../src/lib/ypt-import");
  const contrast = parseYptOcrText("20261213 〈 週 日 ) 化 學 34545 數 學 n:17:43 To-do");
  const threshold = parseYptOcrText("化 學 3:45:45 數 學 0:97:43 To-do");
  const merged = mergeYptResults([contrast, threshold]);
  assert.equal(merged.date, "2026-12-13");
  assert.deepEqual(merged.rows.map((row) => [row.label, row.minutes]), [["化學", 226], ["數學", 18]]);
});
