"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/auth-fetch";
import {
  defaultTranslationMaxScore,
  effectiveTranslationMaxScore,
  ENGLISH_CATEGORIES,
  ENGLISH_PRACTICE_TYPES,
  ENGLISH_UNAVAILABLE_CATEGORY_MAP,
  getEnglishCategoryMaxScore,
} from "@/lib/data";
import {
  PRACTICE_KINDS,
  type PracticeSubject,
} from "@/lib/practice-record-validation";

export type PracticeRecord = {
  id: string;
  subject: string;
  practiceDate: string;
  practiceType: string;
  practiceKind: string | null;
  practiceName: string;
  chapter: string | null;
  totalScore: number | null;
  questionsAttempted: number | null;
  questionsCorrect: number | null;
  durationMinutes: number | null;
  isTimed: boolean | null;
  isCompleted: boolean | null;
  remainingQuestions: number | null;
  isCorrected: boolean | null;
  correctedAt: string | null;
  notes: string;
  practiceDetails: unknown;
  vocabularyScore: number | null;
  clozeScore: number | null;
  contextScore: number | null;
  structureScore: number | null;
  readingScore: number | null;
  mixedScore: number | null;
  translationScore: number | null;
};

export type PracticeSaveSummary = {
  subjectLabel: string;
  practiceName: string;
  totalScore: number | null;
  questionsAttempted: number | null;
  questionsCorrect: number | null;
  isCompleted: boolean;
  remainingQuestions: number;
  isCorrected: boolean;
};

const SUBJECT_LABELS: Record<PracticeSubject, string> = {
  english: "英文",
  math: "數A",
  science: "自然",
};
const SCIENCE_PARTS = [
  { key: "physics", label: "物理" },
  { key: "chemistry", label: "化學" },
  { key: "biology", label: "生物" },
  { key: "earthScience", label: "地科" },
] as const;
const ERROR_TAGS = ["粗心", "觀念洞", "時間不夠", "計算錯誤"] as const;

function isDetails(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getNumber(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getDateToday(): string {
  return new Date().toLocaleDateString("sv-SE");
}

export default function PracticeRecordEditor({
  record,
  defaultSubject,
  onClose,
  onSaved,
}: {
  record?: PracticeRecord;
  defaultSubject: PracticeSubject;
  onClose: () => void;
  onSaved: (summary: PracticeSaveSummary) => void;
}) {
  const { user } = useAuth();
  const initialSubject = record?.subject === "math" || record?.subject === "science"
    ? record.subject
    : record ? "english" : defaultSubject;
  const [subject, setSubject] = useState<PracticeSubject>(initialSubject);
  const initialKind = subject === "english" ? record?.practiceType : record?.practiceKind;
  const [practiceKind, setPracticeKind] = useState(
    PRACTICE_KINDS[subject].some(({ value }) => value === initialKind)
      ? initialKind as string
      : PRACTICE_KINDS[subject][0].value,
  );
  // 翻譯滿分逐筆可改：舊紀錄顯示其有效滿分（複習講義舊紀錄 24），
  // 新紀錄依類型預填（複習講義 24、其他 8），儲存時明確寫入。
  const [translationMax, setTranslationMax] = useState<number | "">(() =>
    record && initialSubject === "english"
      ? effectiveTranslationMaxScore(record)
      : defaultTranslationMaxScore(PRACTICE_KINDS[initialSubject][0].value),
  );
  const [translationMaxTouched, setTranslationMaxTouched] = useState(false);
  const [corrected, setCorrected] = useState(record?.isCorrected ?? false);
  const [correctedAt, setCorrectedAt] = useState(record?.correctedAt ?? (record?.isCorrected ? getDateToday() : ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const existingDetails = isDetails(record?.practiceDetails) ? record.practiceDetails : {};
  const mathErrorTags = Array.isArray(existingDetails.errorTags)
    ? existingDetails.errorTags.filter((tag): tag is string => typeof tag === "string")
    : [];
  const scienceDetails = isDetails(existingDetails.subScores) ? existingDetails.subScores : {};
  const scienceBlanks = isDetails(existingDetails.blankCounts) ? existingDetails.blankCounts : {};
  const scienceErrors = isDetails(existingDetails.errorClassCounts) ? existingDetails.errorClassCounts : {};

  function changeSubject(next: PracticeSubject) {
    setSubject(next);
    setPracticeKind(PRACTICE_KINDS[next][0].value);
    if (!translationMaxTouched) setTranslationMax(defaultTranslationMaxScore(PRACTICE_KINDS[next][0].value));
  }

  async function save(form: HTMLFormElement) {
    const formData = new FormData(form);
    const number = (name: string) => getNumber(formData.get(name));
    const details: Record<string, unknown> | null = subject === "math"
      ? {
          grade: number("grade"),
          // 已移除的欄位保留舊值，編輯時不清除既有資料
          choiceScore: typeof existingDetails.choiceScore === "number" ? existingDetails.choiceScore : null,
          mixedScore: typeof existingDetails.mixedScore === "number" ? existingDetails.mixedScore : null,
          carelessCount: typeof existingDetails.carelessCount === "number" ? existingDetails.carelessCount : null,
          errorTags: ERROR_TAGS.filter((tag) => formData.getAll("errorTags").includes(tag)),
        }
      : subject === "science"
        ? {
            subScores: Object.fromEntries(SCIENCE_PARTS.map(({ key }) => [key, number(`${key}Score`)]).filter(([, value]) => value !== null)),
            // 已移除的欄位保留舊值，編輯時不清除既有資料
            blankCounts: scienceBlanks,
            errorClassCounts: scienceErrors,
          }
        : subject === "english" &&
            !(ENGLISH_UNAVAILABLE_CATEGORY_MAP[practiceKind]?.includes("translationScore") ?? false) &&
            typeof translationMax === "number" && translationMax > 0
          ? { translationMaxScore: translationMax }
          : null;
    const payload: Record<string, unknown> = {
      subject,
      practiceKind,
      practiceDate: formData.get("practiceDate"),
      practiceName: formData.get("practiceName"),
      chapter: formData.get("chapter"),
      totalScore: number("totalScore"),
      // 已移除的題數欄位保留舊值，編輯時不清除既有資料
      questionsAttempted: record?.questionsAttempted ?? null,
      questionsCorrect: record?.questionsCorrect ?? null,
      durationMinutes: number("durationMinutes"),
      remainingQuestions: record?.remainingQuestions ?? 0,
      isTimed: formData.get("isTimed") === "on",
      isCompleted: formData.get("isCompleted") === "on",
      isCorrected: corrected,
      correctedAt: corrected ? correctedAt || getDateToday() : null,
      notes: formData.get("notes"),
      practiceDetails: details,
    };
    if (subject === "english") {
      for (const { key } of ENGLISH_CATEGORIES) payload[key] = number(key);
    }

    setSaving(true);
    setError("");
    try {
      const response = await authFetch(user, record ? `/api/practice-records/${record.id}` : "/api/practice-records", {
        method: record ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        setError(result?.error ?? "儲存練習紀錄失敗，請稍後再試。");
        return;
      }
      onSaved({
        subjectLabel: SUBJECT_LABELS[subject],
        practiceName: String(formData.get("practiceName") ?? ""),
        totalScore: number("totalScore"),
        questionsAttempted: record?.questionsAttempted ?? null,
        questionsCorrect: record?.questionsCorrect ?? null,
        isCompleted: formData.get("isCompleted") === "on",
        remainingQuestions: record?.remainingQuestions ?? 0,
        isCorrected: corrected,
      });
      onClose();
    } catch {
      setError("儲存練習紀錄時發生連線錯誤，請確認網路後再試。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center">
      <button className="absolute inset-0 bg-[rgba(14,23,42,0.5)]" type="button" aria-label="關閉表單" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="practice-editor-title"
        className="mobile-modal relative max-h-[calc(100vh-36px)] w-[min(900px,calc(100%-24px))] overflow-auto border border-line bg-white p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="practice-editor-title" className="text-2xl font-bold">
            {record ? "編輯" : "新增"}{SUBJECT_LABELS[subject]}練習紀錄
          </h2>
          <button type="button" onClick={onClose} aria-label="關閉" className="text-2xl">×</button>
        </div>
        <form
          key={subject}
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save(event.currentTarget);
          }}
        >
          <div className="mobile-modal-grid grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-2 text-muted">
              科目
              <select
                value={subject}
                disabled={Boolean(record)}
                onChange={(event) => changeSubject(event.target.value as PracticeSubject)}
                className="border border-line px-3 py-2.5 disabled:bg-[#f3f4f6]"
              >
                {Object.entries(SUBJECT_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2 text-muted">
              練習名稱
              <input name="practiceName" required maxLength={150} defaultValue={record?.practiceName ?? ""} placeholder="如：113學測、妙二十" className="border border-line px-3 py-2.5" />
            </label>
            <label className="flex flex-col gap-2 text-muted">
              日期
              <input name="practiceDate" type="date" required defaultValue={record?.practiceDate ?? getDateToday()} className="border border-line px-3 py-2.5" />
            </label>
            <label className="flex flex-col gap-2 text-muted">
              練習類型
              <select
                name="practiceKind"
                value={practiceKind}
                onChange={(event) => {
                  setPracticeKind(event.target.value);
                  if (subject === "english" && !translationMaxTouched) {
                    setTranslationMax(defaultTranslationMaxScore(event.target.value));
                  }
                }}
                className="border border-line px-3 py-2.5"
              >
                {PRACTICE_KINDS[subject].map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-2 text-muted">
              總分{subject === "english" ? "（留白自動加總）" : ""}
              <input
                name="totalScore"
                type="number" inputMode="decimal"
                min={0}
                max={subject === "english"
                  ? (ENGLISH_PRACTICE_TYPES.find(({ key }) => key === practiceKind)?.maxScore ?? 80) -
                    ((ENGLISH_UNAVAILABLE_CATEGORY_MAP[practiceKind]?.includes("translationScore") ?? false)
                      ? 0
                      : defaultTranslationMaxScore(practiceKind) - (typeof translationMax === "number" && translationMax > 0 ? translationMax : defaultTranslationMaxScore(practiceKind)))
                  : undefined}
                step="any"
                defaultValue={record?.totalScore ?? ""}
                className="border border-line px-3 py-2.5"
              />
            </label>
            <label className="flex flex-col gap-2 text-muted">
              章節/範圍（選填）
              <input name="chapter" maxLength={200} defaultValue={record?.chapter ?? ""} className="border border-line px-3 py-2.5" />
            </label>
          </div>

          <p className="mt-4 text-sm font-bold text-primary">必填只有名稱與日期，其餘都是選填，填多少算多少。</p>
          <div className="mt-4 flex flex-wrap gap-4">
            <label className="flex items-center gap-2"><input name="isTimed" type="checkbox" defaultChecked={record?.isTimed ?? false} />是否計時</label>
            <label className="flex items-center gap-2"><input name="isCompleted" type="checkbox" defaultChecked={record?.isCompleted ?? true} />是否寫完</label>
            <label className="flex items-center gap-2">
              <input
                name="isCorrected"
                type="checkbox"
                checked={corrected}
                onChange={(event) => {
                  setCorrected(event.target.checked);
                  if (event.target.checked && !correctedAt) setCorrectedAt(getDateToday());
                }}
              />
              是否已訂正
            </label>
            {corrected && (
              <label className="flex items-center gap-2 text-sm text-muted">訂正日期
                <input type="date" value={correctedAt} onChange={(event) => setCorrectedAt(event.target.value)} className="border border-line px-2 py-1" />
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-muted">作答時長（分鐘，選填）
              <input name="durationMinutes" type="number" inputMode="decimal" min={0} step={1} defaultValue={record?.durationMinutes ?? ""} className="w-24 border border-line px-2 py-1" />
            </label>
          </div>
          {subject === "english" && (
            <>
            <p className="mt-5 text-sm font-bold text-ink">英文分項分數（選填）</p>
            <div className="mobile-modal-grid mt-2 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {ENGLISH_CATEGORIES.map((category) => {
                const unavailable = ENGLISH_UNAVAILABLE_CATEGORY_MAP[practiceKind]?.includes(category.key) ?? false;
                if (category.key === "translationScore") {
                  return (
                  <div key={category.key} className="flex flex-col gap-1.5 text-sm text-muted">
                    <span>翻譯（得分／滿分）</span>
                    <div className="flex items-center gap-2">
                      <input
                        name={category.key}
                        type="number" inputMode="decimal"
                        min={0}
                        max={typeof translationMax === "number" && translationMax > 0 ? translationMax : undefined}
                        step="any"
                        defaultValue={record?.translationScore ?? ""}
                        disabled={unavailable}
                        placeholder={unavailable ? "不適用" : "得分"}
                        aria-label="翻譯得分"
                        className="w-full min-w-0 border border-line px-2.5 py-2 disabled:bg-[#f3f4f6]"
                      />
                      <span aria-hidden="true">/</span>
                      <input
                        name="translationMaxScore"
                        type="number" inputMode="decimal"
                        min={0}
                        step="any"
                        value={unavailable ? "" : translationMax}
                        onChange={(event) => {
                          setTranslationMaxTouched(true);
                          setTranslationMax(event.target.value === "" ? "" : Number(event.target.value));
                        }}
                        disabled={unavailable}
                        placeholder={unavailable ? "不適用" : "滿分"}
                        aria-label="翻譯滿分"
                        className="w-full min-w-0 border border-line px-2.5 py-2 disabled:bg-[#f3f4f6]"
                      />
                    </div>
                  </div>
                  );
                }
                return (
                <label key={category.key} className="flex flex-col gap-1.5 text-sm text-muted">
                  {category.label}（滿分 {getEnglishCategoryMaxScore(category.key, practiceKind)}）
                  <input
                    name={category.key}
                    type="number" inputMode="decimal"
                    min={0}
                    max={getEnglishCategoryMaxScore(category.key, practiceKind)}
                    step="any"
                    defaultValue={record?.[category.key as keyof PracticeRecord] as number | null ?? ""}
                    disabled={unavailable}
                    placeholder={unavailable ? "不適用" : ""}
                    className="border border-line px-2.5 py-2 disabled:bg-[#f3f4f6]"
                  />
                </label>
                );
              })}
            </div>
            </>
          )}

          {subject === "math" && (
            <fieldset className="mt-4 grid grid-cols-1 gap-3 border border-line p-3 sm:grid-cols-2">
              <legend className="px-1 font-bold text-ink">數A專屬紀錄（選填）</legend>
              <label className="flex flex-col gap-1 text-sm text-muted">級分（0–15）
                <input name="grade" type="number" inputMode="decimal" min={0} max={15} step={1} defaultValue={typeof existingDetails.grade === "number" ? existingDetails.grade : ""} className="border border-line px-2.5 py-2" />
              </label>
              <div className="sm:col-span-2">
                <span className="text-sm text-muted">檢討標籤（選填）</span>
                <div className="mt-2 flex flex-wrap gap-3">
                  {ERROR_TAGS.map((tag) => (
                    <label key={tag} className="flex items-center gap-1 text-sm">
                      <input name="errorTags" type="checkbox" value={tag} defaultChecked={mathErrorTags.includes(tag)} />
                      {tag}
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>
          )}

          {subject === "science" && (
            <fieldset className="mt-4 border border-line p-3">
              <legend className="px-1 font-bold text-ink">自然分科得分（選填）</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {SCIENCE_PARTS.map(({ key, label }) => (
                  <label key={`${key}-score`} className="flex flex-col gap-1 text-sm text-muted">{label}得分
                    <input name={`${key}Score`} type="number" inputMode="decimal" min={0} step="any" defaultValue={typeof scienceDetails[key] === "number" ? scienceDetails[key] as number : ""} className="border border-line px-2.5 py-2" />
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <label className="mt-4 flex flex-col gap-2 text-muted">備註（選填）
            <textarea name="notes" rows={3} defaultValue={record?.notes ?? ""} className="border border-line px-3 py-2.5" />
          </label>
          {error && <p className="mt-3 text-sm text-[#8a2020]" role="alert">{error}</p>}
          <div className="practice-editor-actions flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className="border border-ink bg-ink px-4 py-2.5 font-bold text-white disabled:opacity-60">
              {saving ? "儲存中…" : "儲存紀錄"}
            </button>
            <button type="button" onClick={onClose} className="border border-line bg-white px-4 py-2.5 font-bold text-primary">取消</button>
          </div>
        </form>
      </section>
    </div>
  );
}
