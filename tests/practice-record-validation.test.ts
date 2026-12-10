import assert from "node:assert/strict";
import test from "node:test";
import { parsePracticeRecordInput } from "../src/lib/practice-record-validation";

const common = {
  practiceDate: "2026-12-10",
  practiceName: "113學測",
  chapter: "",
  totalScore: null,
  questionsAttempted: null,
  questionsCorrect: null,
  durationMinutes: null,
  remainingQuestions: 0,
  isTimed: false,
  isCompleted: true,
  isCorrected: false,
  correctedAt: null,
  notes: "",
};

test("math records accept validated subject details and normalize the practice type", () => {
  const parsed = parsePracticeRecordInput({
    ...common,
    subject: "math",
    practiceKind: "模擬考",
    practiceDetails: { grade: 13, carelessCount: 2, errorTags: ["粗心", "時間不夠"] },
  });

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.practiceType, "模擬考");
    assert.deepEqual(parsed.data.practiceDetails, {
      grade: 13,
      carelessCount: 2,
      errorTags: ["粗心", "時間不夠"],
    });
  }
});

test("science records retain sub-scores and error-class counts in JSON details", () => {
  const parsed = parsePracticeRecordInput({
    ...common,
    subject: "science",
    practiceKind: "分科練習",
    practiceDetails: {
      subScores: { physics: 12, chemistry: 20 },
      blankCounts: { physics: 3 },
      errorClassCounts: { A: 4, B: 3, C: 5 },
    },
  });

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.data.practiceDetails, {
      subScores: { physics: 12, chemistry: 20 },
      blankCounts: { physics: 3 },
      errorClassCounts: { A: 4, B: 3, C: 5 },
    });
  }
});

test("English records keep category totals and reject unavailable or out-of-range scores", () => {
  const valid = parsePracticeRecordInput({
    ...common,
    subject: "english",
    practiceKind: "miaomiao",
    vocabularyScore: 8,
    clozeScore: 7,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.data.totalScore, 15);

  const totalOnly = parsePracticeRecordInput({
    ...common,
    subject: "english",
    practiceKind: "pastPaper",
    totalScore: 42,
  });
  assert.equal(totalOnly.ok, true);

  const emptyScore = parsePracticeRecordInput({
    ...common,
    subject: "english",
    practiceKind: "pastPaper",
  });
  assert.match(!emptyScore.ok ? emptyScore.error : "", /至少輸入/);

  const unavailable = parsePracticeRecordInput({
    ...common,
    subject: "english",
    practiceKind: "cloze",
    vocabularyScore: 5,
  });
  assert.match(!unavailable.ok ? unavailable.error : "", /不適用/);

  const tooHigh = parsePracticeRecordInput({
    ...common,
    subject: "math",
    practiceKind: "章節練習",
    questionsAttempted: 10,
    questionsCorrect: 11,
  });
  assert.match(!tooHigh.ok ? tooHigh.error : "", /不可大於/);
});

test("required fields, invalid dates, negative numbers, and grade limits are rejected", () => {
  const missingName = parsePracticeRecordInput({
    ...common,
    subject: "math",
    practiceKind: "試題本",
    practiceName: " ",
  });
  assert.match(!missingName.ok ? missingName.error : "", /練習名稱/);

  const invalidDate = parsePracticeRecordInput({
    ...common,
    subject: "science",
    practiceKind: "模擬考",
    practiceDate: "2026-02-30",
  });
  assert.match(!invalidDate.ok ? invalidDate.error : "", /日期/);

  const negative = parsePracticeRecordInput({
    ...common,
    subject: "math",
    practiceKind: "模擬考",
    totalScore: -1,
  });
  assert.match(!negative.ok ? negative.error : "", /總分/);

  const invalidGrade = parsePracticeRecordInput({
    ...common,
    subject: "math",
    practiceKind: "模擬考",
    practiceDetails: { grade: 16 },
  });
  assert.match(!invalidGrade.ok ? invalidGrade.error : "", /級分/);
});
