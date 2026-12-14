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
