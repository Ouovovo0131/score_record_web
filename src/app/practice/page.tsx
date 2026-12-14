"use client";

import { useCallback, useEffect, useState } from "react";
import EnglishPracticeContent from "@/components/EnglishPracticeContent";
import PracticeRecordEditor, { type PracticeRecord, type PracticeSaveSummary } from "@/components/PracticeRecordEditor";
import RequireAuth from "@/components/RequireAuth";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/auth-fetch";
import { ENGLISH_PRACTICE_TYPES, formatScore } from "@/lib/data";
import { filterPracticeRecords, type PracticePeriod } from "@/lib/practice";
import type { PracticeSubject } from "@/lib/practice-record-validation";

const SUBJECTS = [
  { key: "all", label: "全部" },
  { key: "english", label: "英文" },
  { key: "math", label: "數A" },
  { key: "science", label: "自然" },
] as const;
type Subject = (typeof SUBJECTS)[number]["key"];

function isSubject(value: string | null): value is Subject {
  return SUBJECTS.some((subject) => subject.key === value);
}

function PracticeContent() {
  const { user } = useAuth();
  const [subject, setSubject] = useState<Subject>("all");
  const [period, setPeriod] = useState<PracticePeriod>("all");
  const [result, setResult] = useState<{ userId: string | null; records: PracticeRecord[]; error: string } | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [limit, setLimit] = useState(10);
  const [revision, setRevision] = useState(0);
  const [editorRecord, setEditorRecord] = useState<PracticeRecord | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [actionError, setActionError] = useState("");
  const [saveFeedback, setSaveFeedback] = useState<PracticeSaveSummary | null>(null);
  const onRecordsChanged = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      try {
        const saved = localStorage.getItem(`practice-subject:${user?.uid}`);
        if (active) {
          setSubject(isSubject(saved) ? saved : "all");
          setStorageError(false);
        }
      } catch {
        if (active) setStorageError(true);
      }
    });
    return () => { active = false; };
  }, [user?.uid]);

  useEffect(() => {
    let active = true;
    authFetch(user, "/api/practice-records")
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("load failed")))
      .then((data: PracticeRecord[]) => {
        if (active) setResult({ userId: user?.uid ?? null, records: data, error: "" });
      })
      .catch(() => {
        if (active) setResult({ userId: user?.uid ?? null, records: [], error: "練習紀錄載入失敗，請重新整理後再試。" });
      });
    return () => { active = false; };
  }, [user, revision]);

  function selectSubject(next: Subject) {
    setSubject(next);
    setLimit(10);
    try {
      localStorage.setItem(`practice-subject:${user?.uid}`, next);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  async function deleteRecord(record: PracticeRecord) {
    if (!window.confirm(`確定刪除「${record.practiceName}」這筆${SUBJECTS.find((item) => item.key === record.subject)?.label ?? ""}練習紀錄？`)) return;
    try {
      const response = await authFetch(user, `/api/practice-records/${record.id}`, { method: "DELETE" });
      if (!response.ok) {
        setActionError("刪除練習紀錄失敗，請稍後再試。");
        return;
      }
      setActionError("");
      onRecordsChanged();
    } catch {
      setActionError("刪除練習紀錄時發生連線錯誤，請稍後再試。");
    }
  }

  const loaded = result !== null && result.userId === user?.uid;
  const error = loaded ? result.error : "";
  const visible = filterPracticeRecords(loaded ? result.records : [], subject, period, new Date());

  return (
    <>
      <div className="mobile-page practice-page">
        <header className="mobile-page-header">
          <h1>練習紀錄</h1>
          <p className="text-muted">依科目查看練習，保留原有英文分析與紀錄。</p>
        </header>
        <div className="practice-subject-tabs" role="group" aria-label="篩選科目">
          {SUBJECTS.map((item) => (
            <button key={item.key} type="button" aria-pressed={subject === item.key} onClick={() => selectSubject(item.key)}>
              {item.label}
            </button>
          ))}
        </div>
        {storageError && <p className="dashboard-inline-error" role="status">無法記住科目選擇，請確認瀏覽器儲存設定。</p>}
        <div className="practice-list-heading">
          <h2>練習清單</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label>日期
              <select value={period} onChange={(event) => { setPeriod(event.target.value as PracticePeriod); setLimit(10); }}>
                <option value="all">全部時間</option>
                <option value="7">近 7 天</option>
                <option value="30">近 30 天</option>
              </select>
            </label>
            <button type="button" onClick={() => { setEditorRecord(null); setShowEditor(true); }} className="border border-ink bg-ink px-3 py-2 font-bold text-white">
              ＋ 新增練習紀錄
            </button>
          </div>
        </div>
        {saveFeedback && (
          <div className="practice-feedback" role="status">
            <div>
              <strong>已儲存{saveFeedback.subjectLabel}練習{saveFeedback.practiceName ? `「${saveFeedback.practiceName}」` : ""}</strong>
              <div>
                {saveFeedback.totalScore !== null && <span>{formatScore(saveFeedback.totalScore)} 分</span>}
                {saveFeedback.questionsAttempted !== null && saveFeedback.questionsCorrect !== null && saveFeedback.questionsAttempted > 0 && (
                  <span>{saveFeedback.totalScore !== null ? " · " : ""}正確率 {formatScore(saveFeedback.questionsCorrect / saveFeedback.questionsAttempted * 100)}%（{saveFeedback.questionsCorrect}/{saveFeedback.questionsAttempted}）</span>
                )}
                <span>{saveFeedback.isCompleted ? " · 已寫完" : ` · 未寫完${saveFeedback.remainingQuestions > 0 ? `，剩 ${saveFeedback.remainingQuestions} 題` : ""}`}</span>
                <span>{saveFeedback.isCorrected ? " · 已訂正" : " · 尚未訂正"}</span>
              </div>
            </div>
            <div className="practice-feedback-actions">
              <button type="button" onClick={() => { setEditorRecord(null); setShowEditor(true); }}>再新增一筆</button>
              <button type="button" onClick={() => setSaveFeedback(null)}>關閉</button>
            </div>
          </div>
        )}
        {error && <p className="dashboard-inline-error" role="alert">{error}</p>}
        {actionError && <p className="dashboard-inline-error" role="alert">{actionError}</p>}
        {!loaded ? <p className="score-empty-state">載入中…</p> : !error && (
          visible.length === 0 ? (
            <div className="score-empty-state">
              <p>此範圍沒有練習紀錄。</p>
              <button type="button" onClick={() => { setEditorRecord(null); setShowEditor(true); }} className="mt-3 border border-ink bg-ink px-4 py-2 font-bold text-white">＋ 新增第一筆練習</button>
            </div>
          ) : (
            <>
              <p className="practice-count">{visible.length} 筆紀錄</p>
              <div className="practice-cards">
                {visible.slice(0, limit).map((record) => {
                  const label = SUBJECTS.find((item) => item.key === record.subject)?.label ?? record.subject;
                  const type = record.subject === "english"
                    ? ENGLISH_PRACTICE_TYPES.find((item) => item.key === record.practiceType)?.label ?? record.practiceType
                    : record.practiceKind ?? record.practiceType;
                  const details = record.practiceDetails !== null && typeof record.practiceDetails === "object" && !Array.isArray(record.practiceDetails)
                    ? record.practiceDetails as Record<string, unknown>
                    : {};
                  return (
                    <article key={record.id} className="practice-card">
                      <div className="practice-card-heading">
                        <span className={`practice-subject-badge practice-subject-${record.subject}`}>{label}</span>
                        <time dateTime={record.practiceDate}>{record.practiceDate}</time>
                        {record.isCorrected === false && <span className="practice-correction-pending">未訂正</span>}
                        {record.isCorrected === true && <span className="practice-corrected">已訂正</span>}
                      </div>
                      <h3>{record.practiceName || type || "未填來源"}</h3>
                      {record.practiceName && type && <p>{type}</p>}
                      <div className="practice-card-meta">
                        {record.chapter && <span>{record.chapter}</span>}
                        {record.totalScore !== null && <span className="num-display">{formatScore(record.totalScore)} 分</span>}
                        {record.questionsAttempted !== null && record.questionsCorrect !== null && (
                          <span>{record.questionsCorrect} / {record.questionsAttempted} 題{record.questionsAttempted > 0 ? `（${formatScore(record.questionsCorrect / record.questionsAttempted * 100)}%）` : ""}</span>
                        )}
                        {record.durationMinutes !== null && <span>{record.durationMinutes} 分鐘</span>}
                        {record.isCompleted !== null && <span>{record.isCompleted ? "已完成" : `未完成${record.remainingQuestions !== null ? `（剩 ${record.remainingQuestions} 題）` : ""}`}</span>}
                        {record.subject === "math" && typeof details.grade === "number" && <span>{details.grade} 級分</span>}
                        {record.subject === "math" && typeof details.carelessCount === "number" && <span>粗心 {details.carelessCount} 題</span>}
                        {record.subject === "science" && record.remainingQuestions !== null && <span>未寫完 {record.remainingQuestions} 題</span>}
                      </div>
                      <div className="mt-3 flex gap-2">
                        <button type="button" onClick={() => { setEditorRecord(record); setShowEditor(true); }} className="border border-line px-3 py-1.5 font-bold text-primary">編輯</button>
                        <button type="button" onClick={() => void deleteRecord(record)} className="border border-line px-3 py-1.5 font-bold text-[#8a2020]">刪除</button>
                      </div>
                    </article>
                  );
                })}
              </div>
              {visible.length > limit && <button className="practice-more" type="button" onClick={() => setLimit((value) => value + 10)}>顯示更多</button>}
            </>
          )
        )}
      </div>
      {(subject === "all" || subject === "english") && (
        <EnglishPracticeContent key={user?.uid} onRecordsChanged={onRecordsChanged} recordsRevision={revision} />
      )}
      {showEditor && (
        <PracticeRecordEditor
          record={editorRecord ?? undefined}
          defaultSubject={subject === "all" ? "english" : subject as PracticeSubject}
          onClose={() => { setShowEditor(false); setEditorRecord(null); }}
          onSaved={(summary) => { setSaveFeedback(summary); onRecordsChanged(); }}
        />
      )}
    </>
  );
}

export default function PracticePage() {
  return <RequireAuth><PracticeContent /></RequireAuth>;
}
