"use client";

import { useCallback, useEffect, useState } from "react";
import EnglishPracticeContent from "@/components/EnglishPracticeContent";
import PracticeRecordEditor, { type PracticeRecord, type PracticeSaveSummary } from "@/components/PracticeRecordEditor";
import RequireAuth from "@/components/RequireAuth";
import { MultiTrendChart, TrendChart, type MultiSeries, type TrendPoint } from "@/components/TrendChart";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/auth-fetch";
import { englishRecordMaxScore, ENGLISH_PRACTICE_TYPES, formatScore } from "@/lib/data";
import { filterPracticeRecords, type PracticePeriod } from "@/lib/practice";
import type { PracticeSubject } from "@/lib/practice-record-validation";

const SUBJECTS = [
  { key: "all", label: "全部" },
  { key: "english", label: "英文" },
  { key: "math", label: "數A" },
  { key: "science", label: "自然" },
] as const;
type Subject = (typeof SUBJECTS)[number]["key"];
type ChartSubject = Exclude<Subject, "all">;

const CHART_SUBJECTS: { key: ChartSubject; label: string; color: string }[] = [
  { key: "english", label: "英文", color: "#354aa8" },
  { key: "math", label: "數A", color: "#08777a" },
  { key: "science", label: "自然", color: "#6546a8" },
];

function isSubject(value: string | null): value is Subject {
  return SUBJECTS.some((subject) => subject.key === value);
}

function recordTypeLabel(record: PracticeRecord): string {
  if (record.subject === "english") {
    return ENGLISH_PRACTICE_TYPES.find((item) => item.key === record.practiceType)?.label
      ?? (record.practiceKind === "好好學" ? "複習講義" : record.practiceKind ?? record.practiceType);
  }
  return record.practiceKind ?? record.practiceType;
}

function recordAccuracy(record: PracticeRecord): number | null {
  if (record.questionsAttempted === null || record.questionsCorrect === null || record.questionsAttempted <= 0) return null;
  return (record.questionsCorrect / record.questionsAttempted) * 100;
}

// Chart value per record: English uses score rate (score / type max),
// math/science use question accuracy when available, otherwise raw score.
function chartSeries(records: PracticeRecord[], subject: ChartSubject): { points: TrendPoint[]; unit: "%" | "分"; metricLabel: string } {
  const sorted = records
    .filter((record) => record.subject === subject)
    .slice()
    .sort((a, b) => a.practiceDate.localeCompare(b.practiceDate));
  if (subject === "english") {
    const points = sorted.flatMap((record) => {
      const max = englishRecordMaxScore(record);
      if (record.totalScore === null || max <= 0) return [];
      return [{ date: record.practiceDate, value: (record.totalScore / max) * 100, name: record.practiceName || recordTypeLabel(record) }];
    });
    return { points, unit: "%", metricLabel: "得分率" };
  }
  const accuracyPoints = sorted.flatMap((record) => {
    const accuracy = recordAccuracy(record);
    return accuracy === null ? [] : [{ date: record.practiceDate, value: accuracy, name: record.practiceName || recordTypeLabel(record) }];
  });
  if (accuracyPoints.length > 0) return { points: accuracyPoints, unit: "%", metricLabel: "正確率" };
  const scorePoints = sorted.flatMap((record) =>
    record.totalScore === null ? [] : [{ date: record.practiceDate, value: record.totalScore, name: record.practiceName || recordTypeLabel(record) }],
  );
  return { points: scorePoints, unit: "分", metricLabel: "總分" };
}

function SubjectChart({ records, subjectKey }: { records: PracticeRecord[]; subjectKey: ChartSubject }) {
  const meta = CHART_SUBJECTS.find((item) => item.key === subjectKey) ?? CHART_SUBJECTS[0];
  const subjectRecords = records.filter((record) => record.subject === subjectKey);
  const { points, unit, metricLabel } = chartSeries(records, subjectKey);
  const average = points.length ? points.reduce((sum, point) => sum + point.value, 0) / points.length : null;
  const latest = points.length ? points[points.length - 1] : null;
  return (
    <section className="practice-chart-card" aria-label={`${meta.label}圖表`}>
      <div className="practice-chart-heading">
        <h3>
          <span className={`practice-subject-badge practice-subject-${subjectKey}`}>{meta.label}</span>
          {metricLabel}趨勢
        </h3>
        <p>
          {subjectRecords.length} 筆紀錄
          {average !== null && <> · 平均 {formatScore(average)}{unit}</>}
          {latest !== null && <> · 最近 {formatScore(latest.value)}{unit}（{latest.date}）</>}
        </p>
      </div>
      {points.length === 0 ? (
        <p className="score-empty-state">尚無可繪圖的{meta.label}紀錄，新增練習後會顯示趨勢。</p>
      ) : (
        <TrendChart
          points={points}
          color={meta.color}
          yAxisMin={unit === "%" ? 0 : undefined}
          yAxisMax={unit === "%" ? 100 : undefined}
          valueSuffix={unit}
          emptyMessage={`尚無可繪圖的${meta.label}紀錄。`}
        />
      )}
    </section>
  );
}

// 數A 每分鐘得分 = 總分 ÷ 作答時長（分鐘），看當時狀態與效率。
// 沒有時長（或時長為 0）的紀錄不畫點，也不以 0 代替。
function MathPaceChart({ records }: { records: PracticeRecord[] }) {
  const mathRecords = records.filter((record) => record.subject === "math");
  const points: TrendPoint[] = mathRecords
    .filter((record) => record.totalScore !== null && record.durationMinutes !== null && record.durationMinutes > 0)
    .slice()
    .sort((a, b) => a.practiceDate.localeCompare(b.practiceDate))
    .map((record) => ({
      date: record.practiceDate,
      value: (record.totalScore as number) / (record.durationMinutes as number),
      name: record.practiceName || recordTypeLabel(record),
    }));
  const excluded = mathRecords.length - points.length;
  const average = points.length ? points.reduce((sum, point) => sum + point.value, 0) / points.length : null;
  const latest = points.length ? points[points.length - 1] : null;
  return (
    <section className="practice-chart-card" aria-label="數A每分鐘得分圖表">
      <div className="practice-chart-heading">
        <h3>
          <span className="practice-subject-badge practice-subject-math">數A</span>
          每分鐘得分趨勢（分/分鐘）
        </h3>
        <p>
          {points.length} 筆有時長紀錄
          {average !== null && <> · 平均 {average.toFixed(2)} 分/分鐘</>}
          {latest !== null && <> · 最近 {latest.value.toFixed(2)} 分/分鐘（{latest.date}）</>}
          {excluded > 0 && <> · {excluded} 筆無時長未畫入</>}
        </p>
      </div>
      {points.length === 0 ? (
        <p className="score-empty-state">尚無有作答時長的數A紀錄，新增練習時填時長（分鐘）後會顯示每分鐘得分趨勢。</p>
      ) : (
        <TrendChart
          points={points}
          color="#08777a"
          valueDecimals={2}
          valueSuffix=" 分/分鐘"
          axisValueSuffix=""
          referenceLine={average !== null ? { value: average, label: `平均 ${average.toFixed(2)}` } : undefined}
          emptyMessage="尚無有作答時長的數A紀錄。"
        />
      )}
    </section>
  );
}

const SCIENCE_PARTS = [
  { key: "physics", label: "物理", color: "#b91c1c" },
  { key: "chemistry", label: "化學", color: "#1d4ed8" },
  { key: "biology", label: "生物", color: "#15803d" },
  { key: "earthScience", label: "地科", color: "#b45309" },
] as const;

// 自然各科得分：物化生地各一條線，資料來自 practiceDetails.subScores。
// 某筆紀錄沒填某科分數時，該科在該日期不畫點，也不以 0 代替。
function ScienceSubjectsChart({ records }: { records: PracticeRecord[] }) {
  const scienceRecords = records
    .filter((record) => record.subject === "science")
    .slice()
    .sort((a, b) => a.practiceDate.localeCompare(b.practiceDate));
  const subScoresOf = (record: PracticeRecord): Record<string, unknown> => {
    const details = record.practiceDetails;
    if (details === null || typeof details !== "object" || Array.isArray(details)) return {};
    const subScores = (details as Record<string, unknown>).subScores;
    return subScores !== null && typeof subScores === "object" && !Array.isArray(subScores)
      ? (subScores as Record<string, unknown>)
      : {};
  };
  const series: MultiSeries[] = SCIENCE_PARTS.map((part) => ({
    key: part.key,
    label: part.label,
    color: part.color,
    points: scienceRecords.flatMap((record) => {
      const value = subScoresOf(record)[part.key];
      if (typeof value !== "number" || !Number.isFinite(value)) return [];
      return [{
        date: record.practiceDate,
        value,
        name: `${record.practiceName || recordTypeLabel(record)} ${part.label}`,
      }];
    }),
  }));
  const withSubScores = scienceRecords.filter((record) =>
    SCIENCE_PARTS.some((part) => typeof subScoresOf(record)[part.key] === "number"),
  ).length;
  const excluded = scienceRecords.length - withSubScores;
  return (
    <section className="practice-chart-card" aria-label="自然各科得分圖表">
      <div className="practice-chart-heading">
        <h3>
          <span className="practice-subject-badge practice-subject-science">自然</span>
          各科得分趨勢
        </h3>
        <p>
          {withSubScores} 筆有分科資料
          {excluded > 0 && <> · {excluded} 筆無分科分數未畫入</>}
        </p>
      </div>
      {withSubScores === 0 ? (
        <p className="score-empty-state">尚無自然分科得分，新增練習時填各科得分（選填）後會顯示物化生地四條趨勢線。</p>
      ) : (
        <>
          <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold" aria-label="圖例">
            {series.map((item) => {
              const latest = item.points.length ? item.points[item.points.length - 1] : null;
              return (
                <li key={item.key} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span style={{ color: item.color }}>{item.label}</span>
                  {latest !== null && <span className="font-normal text-muted">最近 {formatScore(latest.value)} 分</span>}
                </li>
              );
            })}
          </ul>
          <MultiTrendChart
            series={series}
            alignByDate
            ariaLabel="自然各科得分趨勢，物理、化學、生物、地科各一條線"
            emptyMessage="尚無自然分科得分。"
          />
        </>
      )}
    </section>
  );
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

  async function deleteRecordById(id: string, practiceName: string, subjectLabel: string) {
    if (!window.confirm(`確定刪除「${practiceName}」這筆${subjectLabel}練習紀錄？`)) return;
    try {
      const response = await authFetch(user, `/api/practice-records/${id}`, { method: "DELETE" });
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

  function deleteRecord(record: PracticeRecord) {
    const label = SUBJECTS.find((item) => item.key === record.subject)?.label ?? "";
    void deleteRecordById(record.id, record.practiceName, label);
  }

  const loaded = result !== null && result.userId === user?.uid;
  const error = loaded ? result.error : "";
  const allRecords = loaded ? result.records : [];
  const periodRecords = filterPracticeRecords(allRecords, "all", period, new Date());
  const visible = filterPracticeRecords(allRecords, subject, period, new Date());

  return (
    <>
      <div className="mobile-page practice-page">
        <header className="mobile-page-header">
          <h1>練習紀錄</h1>
          <p className="text-muted">全部只看各科圖表；點科目看清單、圖表與歷史紀錄。</p>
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
          <h2>{subject === "all" ? "各科圖表" : "清單記錄"}</h2>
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
          subject === "all" ? (
            <div className="practice-chart-grid">
              {CHART_SUBJECTS.map((item) => (
                <SubjectChart key={item.key} records={periodRecords} subjectKey={item.key} />
              ))}
            </div>
          ) : (
            <>
              {/* 1. 清單記錄：一橫排一筆 */}
              {visible.length === 0 ? (
                <div className="score-empty-state">
                  <p>此範圍沒有練習紀錄。</p>
                  <button type="button" onClick={() => { setEditorRecord(null); setShowEditor(true); }} className="mt-3 border border-ink bg-ink px-4 py-2 font-bold text-white">＋ 新增第一筆練習</button>
                </div>
              ) : (
                <>
                  <p className="practice-count">{visible.length} 筆紀錄</p>
                  <ul className="practice-rows">
                    {visible.slice(0, limit).map((record) => {
                      const accuracy = recordAccuracy(record);
                      return (
                        <li key={record.id} className="practice-row">
                          <time dateTime={record.practiceDate}>{record.practiceDate}</time>
                          <span className="practice-row-name">
                            {record.practiceName || recordTypeLabel(record) || "未填來源"}
                            {record.practiceName && recordTypeLabel(record) && <small> · {recordTypeLabel(record)}</small>}
                            {record.chapter && <small> · {record.chapter}</small>}
                          </span>
                          <span className="practice-row-score num-display">
                            {record.totalScore !== null && <>{formatScore(record.totalScore)} 分</>}
                            {accuracy !== null && <>{record.totalScore !== null ? " · " : ""}{formatScore(accuracy)}%</>}
                            {record.totalScore === null && accuracy === null && "—"}
                          </span>
                          {record.isCorrected === false && <span className="practice-correction-pending">未訂正</span>}
                          {record.isCorrected === true && <span className="practice-corrected">已訂正</span>}
                        </li>
                      );
                    })}
                  </ul>
                  {visible.length > limit && <button className="practice-more" type="button" onClick={() => setLimit((value) => value + 10)}>顯示更多</button>}
                </>
              )}

              {/* 2. 該科圖表 */}
              <section className="practice-section" aria-label="科目圖表">
                <h2 className="practice-section-title">圖表</h2>
                {subject === "english" ? (
                  <EnglishPracticeContent
                    key={`charts-${user?.uid}`}
                    section="charts"
                    onRecordsChanged={onRecordsChanged}
                    recordsRevision={revision}
                  />
                ) : (
                  <>
                    <SubjectChart records={periodRecords} subjectKey={subject} />
                    {subject === "math" && <MathPaceChart records={periodRecords} />}
                    {subject === "science" && <ScienceSubjectsChart records={periodRecords} />}
                  </>
                )}
              </section>

              {/* 3. 歷史紀錄與管理 */}
              <section className="practice-section" aria-label="歷史紀錄與管理">
                <h2 className="practice-section-title">歷史紀錄與管理</h2>
                {subject === "english" ? (
                  <EnglishPracticeContent
                    key={`history-${user?.uid}`}
                    section="history"
                    onRecordsChanged={onRecordsChanged}
                    recordsRevision={revision}
                    onDeleteRecord={(id, name) => void deleteRecordById(id, name, "英文")}
                    onEditRecord={(id) => {
                      const record = allRecords.find((item) => item.id === id);
                      if (record) { setEditorRecord(record); setShowEditor(true); }
                    }}
                  />
                ) : visible.length === 0 ? (
                  <p className="score-empty-state">此範圍沒有練習紀錄。</p>
                ) : (
                  <div className="practice-cards">
                    {visible.map((record) => {
                      const label = SUBJECTS.find((item) => item.key === record.subject)?.label ?? record.subject;
                      const type = recordTypeLabel(record);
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
                            <button type="button" onClick={() => deleteRecord(record)} className="border border-line px-3 py-1.5 font-bold text-[#8a2020]">刪除</button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )
        )}
      </div>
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
