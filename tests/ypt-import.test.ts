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

test("parses three-subject YPT screenshot with merged hour digits", async () => {
  const { mergeYptResults } = await import("../src/lib/ypt-import");
  const a = parseYptOcrText("202612/2 英文 147:57 數 學 1.07.05 遙 然 模擬 測驗 1:19:041");
  const b = parseYptOcrText("202612/2 數 學 107.05 有 然 模擬 測驗 119:41");
  const merged = mergeYptResults([a, b]);
  assert.equal(merged.date, "2026-12-02");
  assert.deepEqual(merged.rows.map((row) => [row.subject, row.minutes]), [["english", 108], ["math", 67], ["science", 80]]);
});

test("real 2026-12-02 screenshot OCR keeps all three subjects", async () => {
  const { mergeYptResults } = await import("../src/lib/ypt-import");
  // Raw tesseract.js output from the user's actual screenshot through the
  // site's crop/preprocess pipeline. 自然模擬測驗 is garbled in both
  // variants (SENCEREE / 折然檻擬測驗); it used to be dropped in merge,
  // leaving only two subjects.
  const contrast = parseYptOcrText("202612/2 GE=)\nI 英文 1:47.57 ~\n【\n| 數 學 1.07:05 7\nb:-3\nSENCEREE 1:19:41\ng\n和 ma u\n|\n12\n“|\n");
  const threshold = parseYptOcrText("202612/2 GB=)\n| &X 1.47.57 ~\n人\n| 數 學 1:07.05\n%\n折 然 檻 擬 測驗 1:19:41\n2\n十 To-do n |\n|\n12\n|\n");
  const merged = mergeYptResults([contrast, threshold]);
  assert.equal(merged.date, "2026-12-02");
  assert.deepEqual(merged.rows.map((row) => [row.label, row.subject, row.minutes]), [
    ["英文", "english", 108],
    ["數學", "math", 67],
    ["自然", "science", 80],
  ]);
});

test("merge keeps a subject whose label OCR garbled completely", async () => {
  const { mergeYptResults } = await import("../src/lib/ypt-import");
  const merged = mergeYptResults([
    parseYptOcrText("2026/12/2 英文 1:47:57 數學 1:07:05 SENCEREE 1:19:41"),
  ]);
  assert.deepEqual(merged.rows.map((row) => [row.label, row.minutes]), [
    ["英文", 108],
    ["數學", 67],
    ["未辨識科目", 80],
  ]);
});

test("durations with repeated separators or extra second digit still parse", () => {
  const result = parseYptOcrText("英文 1:.47:57 自然模擬測驗 1:19:441");
  assert.deepEqual(result.rows.map((row) => [row.label, row.minutes]), [
    ["英文", 108],
    ["自然", 80],
  ]);
});
