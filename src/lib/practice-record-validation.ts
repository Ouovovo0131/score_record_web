import { Prisma } from "@prisma/client";
import {
  defaultTranslationMaxScore,
  ENGLISH_CATEGORIES,
  ENGLISH_PRACTICE_TYPES,
  ENGLISH_UNAVAILABLE_CATEGORY_MAP,
  getEnglishCategoryMaxScore,
  storedTranslationMaxScore,
} from "@/lib/data";
import { isDateKey } from "@/lib/learning-validation";

export const PRACTICE_SUBJECTS = ["english", "math", "science"] as const;
export type PracticeSubject = (typeof PRACTICE_SUBJECTS)[number];

export const PRACTICE_KINDS: Record<PracticeSubject, { value: string; label: string }[]> = {
  english: ENGLISH_PRACTICE_TYPES.map(({ key, label }) => ({ value: key, label })),
  math: ["歷屆試題", "模擬考", "章節練習", "試題本"].map((label) => ({ value: label, label })),
  science: ["歷屆試題", "模擬考", "章節練習", "試題本", "分科練習"].map((label) => ({ value: label, label })),
};

const SCIENCE_PARTS = ["physics", "chemistry", "biology", "earthScience"] as const;
const MATH_ERROR_TAGS = ["粗心", "觀念洞", "時間不夠", "計算錯誤"] as const;
const ERROR_CLASSES = ["A", "B", "C"] as const;

export type PracticeRecordInput = {
  subject: PracticeSubject;
  practiceKind: string;
  practiceType: string;
  practiceDate: string;
  practiceName: string;
  chapter: string;
  totalScore: number | null;
  questionsAttempted: number | null;
  questionsCorrect: number | null;
  durationMinutes: number | null;
  isTimed: boolean;
  isCompleted: boolean;
  remainingQuestions: number;
  isCorrected: boolean;
  correctedAt: string | null;
  notes: string;
  practiceDetails: Prisma.InputJsonObject | null;
  vocabularyScore: number | null;
  clozeScore: number | null;
  contextScore: number | null;
  structureScore: number | null;
  readingScore: number | null;
  mixedScore: number | null;
  translationScore: number | null;
};

export function practiceRecordData(input: PracticeRecordInput): Omit<Prisma.EnglishRecordUncheckedCreateInput, "userEmail"> {
  return {
    subject: input.subject,
    practiceType: input.practiceType,
    practiceKind: input.practiceKind,
    practiceDate: new Date(`${input.practiceDate}T00:00:00.000Z`),
    practiceName: input.practiceName,
    chapter: input.chapter,
    totalScore: input.totalScore,
    questionsAttempted: input.questionsAttempted,
    questionsCorrect: input.questionsCorrect,
    durationMinutes: input.durationMinutes,
    isTimed: input.isTimed,
    isCompleted: input.isCompleted,
    remainingQuestions: input.remainingQuestions,
    isCorrected: input.isCorrected,
    correctedAt: input.correctedAt ? new Date(`${input.correctedAt}T00:00:00.000Z`) : null,
    notes: input.notes,
    practiceDetails: input.practiceDetails ?? Prisma.JsonNull,
    vocabularyScore: input.vocabularyScore,
    clozeScore: input.clozeScore,
    contextScore: input.contextScore,
    structureScore: input.structureScore,
    readingScore: input.readingScore,
    mixedScore: input.mixedScore,
    translationScore: input.translationScore,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalNumber(value: unknown, label: string, integer = false): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    (integer && !Number.isInteger(value))
  ) {
    return `${label}必須是非負${integer ? "整數" : "數字"}。`;
  }
  return null;
}

function readOptionalNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function optionalBoolean(value: unknown, label: string): string | null {
  return value === undefined || typeof value === "boolean" ? null : `${label}格式錯誤。`;
}

function validateDetails(subject: PracticeSubject, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) return "專屬欄位格式錯誤。";

  if (subject === "english") {
    // 英文只接受翻譯自訂滿分，其餘專屬欄位不接受。
    if (Object.keys(value).some((key) => key !== "translationMaxScore")) {
      return "英文專屬資料包含無效欄位。";
    }
    const max = value.translationMaxScore;
    if (max !== undefined && max !== null &&
      (typeof max !== "number" || !Number.isFinite(max) || max <= 0 || max > 1000)) {
      return "翻譯滿分必須是正數。";
    }
    return null;
  }

  if (subject === "math") {
    const { grade, choiceScore, mixedScore, carelessCount, errorTags } = value;
    if (Object.keys(value).some((key) => !["grade", "choiceScore", "mixedScore", "carelessCount", "errorTags"].includes(key))) {
      return "數A專屬資料包含無效欄位。";
    }
    if (grade !== undefined && grade !== null && grade !== "" &&
      (typeof grade !== "number" || !Number.isInteger(grade) || grade < 0 || grade > 15)) {
      return "級分必須是 0 到 15 的整數。";
    }
    for (const [field, label, integer] of [
      [choiceScore, "選擇題得分", false],
      [mixedScore, "混合題得分", false],
      [carelessCount, "粗心題數", true],
    ] as const) {
      const error = optionalNumber(field, label, integer);
      if (error) return error;
    }
    if (errorTags !== undefined && (
      !Array.isArray(errorTags) ||
      errorTags.some((tag) => typeof tag !== "string" || !MATH_ERROR_TAGS.includes(tag as (typeof MATH_ERROR_TAGS)[number]))
    )) {
      return "檢討標籤包含無效選項。";
    }
    return null;
  }

  if (subject === "science") {
    for (const groupName of ["subScores", "blankCounts", "errorClassCounts"]) {
      const group = value[groupName];
      if (group === undefined || group === null) continue;
      if (!isRecord(group)) return "自然分科資料格式錯誤。";
      const keys = groupName === "errorClassCounts" ? ERROR_CLASSES : SCIENCE_PARTS;
      for (const key of keys) {
        const error = optionalNumber(group[key], `${groupName}.${key}`, groupName !== "subScores");
        if (error) return error;
      }
      if (Object.keys(group).some((key) => !keys.includes(key as never))) {
        return "自然分科資料包含無效欄位。";
      }
    }
    if (Object.keys(value).some((key) => !["subScores", "blankCounts", "errorClassCounts"].includes(key))) {
      return "自然專屬資料包含無效欄位。";
    }
  }
  return null;
}

function cleanDetails(subject: PracticeSubject, value: unknown): Prisma.InputJsonObject | null {
  if (!isRecord(value)) return null;
  if (subject === "english") {
    const max = storedTranslationMaxScore(value);
    return max !== null ? { translationMaxScore: max } : null;
  }
  if (subject === "math") {
    const details: Record<string, unknown> = {};
    for (const key of ["grade", "choiceScore", "mixedScore", "carelessCount"] as const) {
      const number = readOptionalNumber(value[key]);
      if (number !== null) details[key] = number;
    }
    if (Array.isArray(value.errorTags) && value.errorTags.length) details.errorTags = value.errorTags;
    return Object.keys(details).length ? details as Prisma.InputJsonObject : null;
  }
  if (subject === "science") {
    const details: Record<string, unknown> = {};
    for (const groupName of ["subScores", "blankCounts", "errorClassCounts"] as const) {
      if (!isRecord(value[groupName])) continue;
      const group: Record<string, number> = {};
      for (const [key, number] of Object.entries(value[groupName])) {
        if (typeof number === "number") group[key] = number;
      }
      if (Object.keys(group).length) details[groupName] = group;
    }
    return Object.keys(details).length ? details as Prisma.InputJsonObject : null;
  }
  return null;
}

export function parsePracticeRecordInput(
  body: Record<string, unknown>,
): { ok: false; error: string } | { ok: true; data: PracticeRecordInput } {
  if (!isRecord(body)) return { ok: false, error: "紀錄內容格式錯誤。" };
  if (typeof body.subject !== "string" || !PRACTICE_SUBJECTS.includes(body.subject as PracticeSubject)) {
    return { ok: false, error: "科目欄位無效。" };
  }
  const subject = body.subject as PracticeSubject;
  const kind = PRACTICE_KINDS[subject].find((item) => item.value === body.practiceKind);
  if (!kind) return { ok: false, error: "練習類型欄位無效。" };
  if (typeof body.practiceName !== "string" || !body.practiceName.trim()) {
    return { ok: false, error: "練習名稱為必填欄位。" };
  }
  if (body.practiceName.trim().length > 150) return { ok: false, error: "練習名稱不可超過 150 個字。" };
  if (typeof body.practiceDate !== "string" || !isDateKey(body.practiceDate)) {
    return { ok: false, error: "日期欄位無效。" };
  }
  if (body.chapter !== undefined && (typeof body.chapter !== "string" || body.chapter.length > 200)) {
    return { ok: false, error: "章節/範圍欄位無效。" };
  }
  if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 2000)) {
    return { ok: false, error: "備註欄位無效。" };
  }
  for (const [field, label, integer] of [
    ["totalScore", "總分", false],
    ["questionsAttempted", "作答題數", true],
    ["questionsCorrect", "答對題數", true],
    ["durationMinutes", "作答時長", true],
    ["remainingQuestions", "未寫完題數", true],
  ] as const) {
    const error = optionalNumber(body[field], label, integer);
    if (error) return { ok: false, error };
  }
  if (
    body.questionsCorrect !== undefined && body.questionsCorrect !== null && body.questionsCorrect !== "" &&
    (body.questionsAttempted === undefined || body.questionsAttempted === null || body.questionsAttempted === "")
  ) {
    return { ok: false, error: "填寫答對題數時也必須填寫作答題數。" };
  }
  if (
    typeof body.questionsAttempted === "number" &&
    typeof body.questionsCorrect === "number" &&
    body.questionsCorrect > body.questionsAttempted
  ) {
    return { ok: false, error: "答對題數不可大於作答題數。" };
  }
  for (const [field, label] of [
    ["isTimed", "是否計時"],
    ["isCompleted", "是否寫完"],
    ["isCorrected", "是否已訂正"],
  ] as const) {
    const error = optionalBoolean(body[field], label);
    if (error) return { ok: false, error };
  }
  if (body.correctedAt !== undefined && body.correctedAt !== null &&
    (typeof body.correctedAt !== "string" || !isDateKey(body.correctedAt))) {
    return { ok: false, error: "訂正日期欄位無效。" };
  }

  const detailsError = validateDetails(subject, body.practiceDetails);
  if (detailsError) return { ok: false, error: detailsError };

  const englishScores: Record<string, number | null> = {};
  let englishTotal = 0;
  let hasEnglishScore = false;
  let englishTotalMax: number | null = null;
  if (subject === "english") {
    const practiceType = ENGLISH_PRACTICE_TYPES.find(({ key }) => key === kind.value);
    if (!practiceType) return { ok: false, error: "練習類型欄位無效。" };
    const translationUnavailable =
      ENGLISH_UNAVAILABLE_CATEGORY_MAP[kind.value as keyof typeof ENGLISH_UNAVAILABLE_CATEGORY_MAP]?.includes("translationScore") ?? false;
    const translationMax = storedTranslationMaxScore(body.practiceDetails) ?? defaultTranslationMaxScore(kind.value);
    englishTotalMax = translationUnavailable
      ? practiceType.maxScore
      : practiceType.maxScore - defaultTranslationMaxScore(kind.value) + translationMax;
    if (body.totalScore !== undefined && body.totalScore !== null && body.totalScore !== "" &&
      typeof body.totalScore === "number" && body.totalScore > englishTotalMax) {
      return { ok: false, error: `總分不可超過 ${englishTotalMax} 分。` };
    }
    for (const category of ENGLISH_CATEGORIES) {
      const value = body[category.key];
      const error = optionalNumber(value, category.label);
      if (error) return { ok: false, error };
      if (ENGLISH_UNAVAILABLE_CATEGORY_MAP[kind.value as keyof typeof ENGLISH_UNAVAILABLE_CATEGORY_MAP]?.includes(category.key) &&
        value !== undefined && value !== null && value !== "") {
        return { ok: false, error: `${category.label}不適用於此練習類型。` };
      }
      const score = readOptionalNumber(value);
      const categoryMax = category.key === "translationScore"
        ? translationMax
        : getEnglishCategoryMaxScore(category.key, kind.value);
      if (score !== null && score > categoryMax) {
        return { ok: false, error: category.key === "translationScore" ? "翻譯得分不可超過翻譯滿分。" : `${category.label}超過此類型上限。` };
      }
      englishScores[category.key] = score;
      if (score !== null) {
        englishTotal += score;
        hasEnglishScore = true;
      }
    }
  } else {
    ENGLISH_CATEGORIES.forEach(({ key }) => { englishScores[key] = null; });
  }

  const suppliedTotal = readOptionalNumber(body.totalScore);
  const totalScore = subject === "english" && suppliedTotal === null && hasEnglishScore
    ? englishTotal
    : suppliedTotal;
  if (subject === "english" && totalScore === null && !hasEnglishScore) {
    return { ok: false, error: "請至少輸入總分或一項英文題型得分。" };
  }
  if (subject === "english" && totalScore !== null && totalScore > (englishTotalMax ?? 80)) {
    return { ok: false, error: `總分不可超過 ${englishTotalMax ?? 80} 分。` };
  }
  const isCorrected = body.isCorrected === true;
  const correctedAt = isCorrected
    ? (typeof body.correctedAt === "string" ? body.correctedAt : new Date().toLocaleDateString("sv-SE"))
    : null;

  return {
    ok: true,
    data: {
      subject,
      practiceKind: kind.label,
      practiceType: subject === "english" ? kind.value : kind.label,
      practiceDate: body.practiceDate,
      practiceName: body.practiceName.trim(),
      chapter: typeof body.chapter === "string" ? body.chapter.trim() : "",
      totalScore,
      questionsAttempted: readOptionalNumber(body.questionsAttempted),
      questionsCorrect: readOptionalNumber(body.questionsCorrect),
      durationMinutes: readOptionalNumber(body.durationMinutes),
      isTimed: body.isTimed === true,
      isCompleted: body.isCompleted !== false,
      remainingQuestions: readOptionalNumber(body.remainingQuestions) ?? 0,
      isCorrected,
      correctedAt,
      notes: typeof body.notes === "string" ? body.notes.trim() : "",
      practiceDetails: cleanDetails(subject, body.practiceDetails),
      vocabularyScore: englishScores.vocabularyScore ?? null,
      clozeScore: englishScores.clozeScore ?? null,
      contextScore: englishScores.contextScore ?? null,
      structureScore: englishScores.structureScore ?? null,
      readingScore: englishScores.readingScore ?? null,
      mixedScore: englishScores.mixedScore ?? null,
      translationScore: englishScores.translationScore ?? null,
    },
  };
}
