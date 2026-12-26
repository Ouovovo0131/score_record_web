"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth-fetch";
import { useAuth } from "@/context/AuthContext";
import { TrendChart } from "@/components/TrendChart";
import EnglishQuestionTracker from "@/components/EnglishQuestionTracker";
import { questionAccuracy } from "@/lib/analytics";
import {
  effectiveTranslationMaxScore,
  englishRecordMaxScore,
  formatScore,
  ENGLISH_CATEGORIES,
  ENGLISH_PRACTICE_TYPES,
  ENGLISH_UNAVAILABLE_CATEGORY_MAP,
  getEnglishCategoryMaxScore,
} from "@/lib/data";
import type { EnglishPracticeType } from "@/lib/data";
import type { EnglishRecordDTO, GoalDTO } from "@/lib/types";

function formatMaybeNumber(value: number | null | undefined): string {
  return Number.isFinite(value) ? formatScore(value as number) : "—";
}

function isUnavailableCategory(practiceType: string, categoryKey: string): boolean {
  return (ENGLISH_UNAVAILABLE_CATEGORY_MAP[practiceType] || []).includes(categoryKey);
}

function getPracticeTypeLabel(typeKey: string): string {
  return ENGLISH_PRACTICE_TYPES.find((t) => t.key === typeKey)?.label || typeKey;
}

function SummaryMetric({
  label,
  value,
  detail,
  tone = "neutral",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "positive" | "negative" | "neutral";
}) {
  return (
    <div className="score-summary-item">
      <span>{label}</span>
      <strong className={`num-display score-${tone}`}>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

export default function EnglishPracticeContent({
  onRecordsChanged,
  recordsRevision,
  section,
  onDeleteRecord,
  onEditRecord,
}: {
  onRecordsChanged: () => void;
  recordsRevision: number;
  section: "charts" | "history";
  onDeleteRecord?: (id: string, practiceName: string) => void;
  onEditRecord?: (id: string) => void;
}) {
  const { user } = useAuth();
  const [records, setRecords] = useState<EnglishRecordDTO[]>([]);
  const [goal, setGoal] = useState<GoalDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [trendWindow, setTrendWindow] = useState<"all" | "5" | "10" | "30d" | "7d">("all");
  const [trendType, setTrendType] = useState<"all" | EnglishPracticeType>("all");

  useEffect(() => {
    Promise.all([
      authFetch(user, "/api/english-records").then((r) => (r.ok ? r.json() : Promise.reject(new Error("load failed")))),
      authFetch(user, "/api/goals").then((r) => (r.ok ? r.json() : Promise.reject(new Error("load failed")))),
    ])
      .then(([recordData, goalData]) => {
        setRecords(recordData);
        setGoal(goalData);
      })
      .catch(() => setStatus({ text: "讀取英文資料失敗，請稍後再試。", type: "error" }))
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    if (recordsRevision === 0) return;
    authFetch(user, "/api/english-records")
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("load failed")))
      .then((data) => setRecords(data))
      .catch(() => setStatus({ text: "讀取英文資料失敗，請稍後再試。", type: "error" }));
  }, [user, recordsRevision]);

  async function refresh() {
    const data = await authFetch(user, "/api/english-records").then((r) => (r.ok ? r.json() : Promise.reject(new Error("load failed"))));
    setRecords(data);
    onRecordsChanged();
  }

  const todayKey = new Date().toLocaleDateString("sv-SE");
  const shiftDate = (dateKey: string, days: number) => {
    const [year, month, day] = dateKey.split("-").map(Number);
    return new Date(year, month - 1, day + days).toLocaleDateString("sv-SE");
  };
  const validTotalRecords = records.filter((record) =>
    ENGLISH_PRACTICE_TYPES.some((type) => type.key === record.practiceType) && Number.isFinite(record.totalScore)
  );
  const maximumScore = (record: EnglishRecordDTO) => englishRecordMaxScore(record);
  const scoreRate = (items: EnglishRecordDTO[]) => {
    const possible = items.reduce((sum, record) => sum + maximumScore(record), 0);
    return possible > 0
      ? (items.reduce((sum, record) => sum + (record.totalScore as number), 0) / possible) * 100
      : null;
  };
  const accuracyRate = (items: EnglishRecordDTO[]) => {
    return questionAccuracy(items).rate;
  };
  const overallRate = scoreRate(validTotalRecords);
  const recentStart = shiftDate(todayKey, -29);
  const previousStart = shiftDate(todayKey, -59);
  const recentAccuracyRecords = records.filter((record) => record.practiceDate >= recentStart && record.practiceDate <= todayKey);
  const previousAccuracyRecords = records.filter((record) => record.practiceDate >= previousStart && record.practiceDate < recentStart);
  const overallAccuracy = accuracyRate(records);
  const recentAccuracy = accuracyRate(recentAccuracyRecords);
  const previousAccuracy = accuracyRate(previousAccuracyRecords);
  const accuracyChange = recentAccuracy !== null && previousAccuracy !== null ? recentAccuracy - previousAccuracy : null;
  const latestScoredRecord = records.slice().reverse().find((record) => Number.isFinite(record.totalScore));
  const latestAccuracyRecord = records.slice().reverse().find((record) => (record.questionsAttempted ?? 0) > 0);

  const categoryStats = ENGLISH_CATEGORIES.map((category) => {
    const entries = records.filter((record) =>
      !isUnavailableCategory(record.practiceType, category.key) &&
      Number.isFinite(record[category.key as keyof EnglishRecordDTO] as number | null)
    );
    const possible = entries.reduce(
      (sum, record) => sum + (category.key === "translationScore"
        ? effectiveTranslationMaxScore(record)
        : getEnglishCategoryMaxScore(category.key, record.practiceType)),
      0
    );
    const earned = entries.reduce(
      (sum, record) => sum + (record[category.key as keyof EnglishRecordDTO] as number),
      0
    );
    return { key: category.key, label: category.label, count: entries.length, rate: possible ? (earned / possible) * 100 : null };
  });
  const focusCategory = categoryStats
    .filter((category) => category.count >= 3 && category.rate !== null)
    .sort((a, b) => (a.rate as number) - (b.rate as number))[0] ?? null;

  const cutoffDate = trendWindow === "7d" ? shiftDate(todayKey, -6) : trendWindow === "30d" ? recentStart : null;
  const dateFilteredRecords = validTotalRecords.filter(
    (record) =>
      (!cutoffDate || record.practiceDate >= cutoffDate) &&
      (trendType === "all" || record.practiceType === trendType)
  );
  const filteredRecords = trendWindow === "5" || trendWindow === "10"
    ? dateFilteredRecords.slice(-Number(trendWindow))
    : dateFilteredRecords;
  const dailyTrend = [...new Set(filteredRecords.map((record) => record.practiceDate))]
    .sort()
    .map((date) => {
      const dayRecords = filteredRecords.filter((record) => record.practiceDate === date);
      const rate = scoreRate(dayRecords) ?? 0;
      return { date, value: rate, name: `${dayRecords.length} 次練習` };
    });

  if (loading) {
    return <p className="score-empty-state">載入英文資料中…</p>;
  }

  return (
    <div className="practice-english-section">
      {status && (
        <div
          className={`mb-5 border p-3.5 font-semibold ${
            status.type === "error" ? "border-[#f3c2c2] bg-[#fff2f2] text-[#8a2020]" : "border-[#c3ead5] bg-[#edf9f3] text-[#165c3f]"
          }`}
        >
          {status.text}
        </div>
      )}

      {section === "charts" && (
        <>
      <section className="english-summary" aria-label="英文練習摘要">
        <SummaryMetric label="練習次數" value={String(records.length)} detail="已儲存的練習紀錄" />
        <SummaryMetric label="累積得分率" value={overallRate === null ? "—" : `${formatScore(overallRate)}%`} detail={`依 ${validTotalRecords.length} 筆有總分紀錄計算；不等於正確率`} />
        <SummaryMetric
          label="最近一次練習"
          value={latestScoredRecord?.totalScore == null ? "—" : `${formatScore(latestScoredRecord.totalScore)} 分`}
          detail={latestScoredRecord ? `${latestScoredRecord.practiceName} · ${latestScoredRecord.practiceDate}` : "尚無有效總分"}
        />
        <SummaryMetric
          label="已記錄題目正確率"
          value={overallAccuracy === null ? "—" : `${formatScore(overallAccuracy)}%`}
          detail={accuracyChange === null ? `${latestAccuracyRecord ? `最近一次 ${latestAccuracyRecord.questionsCorrect}/${latestAccuracyRecord.questionsAttempted} 題` : "尚無作答題數資料"}` : `近 30 天較前 30 天 ${accuracyChange > 0 ? "+" : ""}${formatScore(accuracyChange)} 個百分點`}
          tone={accuracyChange === null || accuracyChange === 0 ? "neutral" : accuracyChange > 0 ? "positive" : "negative"}
        />
      </section>
      {goal?.targetEnglishAccuracy !== null && goal?.targetEnglishAccuracy !== undefined && (
        <p className="english-goal-note">
          英文正確率目標 {formatScore(goal.targetEnglishAccuracy)}% ·
          {overallAccuracy === null ? "尚無可比較的作答題數資料" : overallAccuracy >= goal.targetEnglishAccuracy
            ? `已達標（目前 ${formatScore(overallAccuracy)}%）`
            : `還差 ${formatScore(goal.targetEnglishAccuracy - overallAccuracy)} 個百分點（目前 ${formatScore(overallAccuracy)}%）`}
          {goal.targetDate ? ` · 目標日期 ${goal.targetDate}` : ""}
        </p>
      )}

      <section className="english-trend" aria-labelledby="english-trend-heading">
        <div className="english-trend-heading">
          <div>
            <h2 id="english-trend-heading">得分率變化</h2>
            <p>每日得分總和 ÷ 該日各練習類型滿分總和；按日期彙整，不代表逐題正確率。</p>
          </div>
          <div className="english-trend-controls">
            <label>
              練習類型
              <select value={trendType} onChange={(event) => setTrendType(event.target.value as "all" | EnglishPracticeType)}>
                <option value="all">全部類型</option>
                {ENGLISH_PRACTICE_TYPES.map((type) => <option key={type.key} value={type.key}>{type.label}</option>)}
              </select>
            </label>
            <div className="english-period-tabs" role="group" aria-label="趨勢時間範圍">
              {([
                { value: "all", label: "全部紀錄" },
                { value: "10", label: "最近 10 次" },
                { value: "5", label: "最近 5 次" },
                { value: "30d", label: "近 30 天" },
                { value: "7d", label: "近 7 天" },
              ] as const).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={trendWindow === option.value}
                  onClick={() => setTrendWindow(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="english-trend-meta">
          {dailyTrend.length} 個練習日期 · {filteredRecords.length} 筆練習紀錄
          {trendType !== "all" && ` · ${getPracticeTypeLabel(trendType)}`}
        </p>
        {dailyTrend.length >= 2 ? (
          <TrendChart
            points={dailyTrend}
            size="large"
            yAxisMin={0}
            yAxisMax={100}
            valueSuffix="%"
            emptyMessage="此區間沒有足夠紀錄形成趨勢。"
          />
        ) : (
          <div className="english-trend-empty" role="status">
            {dailyTrend.length === 1
              ? `目前只有 ${dailyTrend[0].date} 一個練習日期（${dailyTrend[0].name}），尚不足以呈現趨勢；得分率 ${formatScore(dailyTrend[0].value)}%。`
              : "目前區間沒有可用紀錄；新增不同日期的練習後即可查看趨勢。"}
          </div>
        )}
      </section>

      <section className="english-category-section">
        <div className="english-section-heading">
          <div>
            <h2>題型得分分析</h2>
            <p>依現有題型分數加權計算得分率；樣本少於 3 筆時不判定需加強。</p>
          </div>
        </div>
        {focusCategory && (
          <p className="english-focus-note">
            目前可供參考的加強方向：<strong>{focusCategory.label}</strong>（{formatScore(focusCategory.rate as number)}%，{focusCategory.count} 筆）
          </p>
        )}
        <ul className="english-category-list">
          {categoryStats.map((category) => (
            <li key={category.key}>
              <div className="english-category-label">
                <strong>{category.label}</strong>
                <span>
                  {category.rate === null
                    ? "尚無紀錄"
                    : category.count < 3
                      ? `${formatScore(category.rate)}% · 樣本不足（${category.count} 筆）`
                      : `${formatScore(category.rate)}% · ${category.count} 筆`}
                </span>
              </div>
              <div className="english-category-track" aria-hidden="true">
                <span style={{ width: `${category.rate === null ? 0 : Math.max(0, Math.min(100, category.rate))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

        </>
      )}

      {section === "history" && (
        <>
      <EnglishQuestionTracker records={records} onSaved={refresh} />

      <section className="english-review-note">
        <h2>錯題複習</h2>
        <p>
          目前資料只保存每次練習的總分、題型分數與備註，沒有逐題題目、作答答案或複習狀態，因此無法從既有資料產生錯題清單。
          可在下方歷史紀錄編輯備註，記下需要回頭複習的內容。
        </p>
        {focusCategory && <p>建議優先回看「{focusCategory.label}」相關練習；此提示依至少 3 筆紀錄的得分率排序，不代表逐題診斷。</p>}
      </section>

      <section className="english-history">
        <h3 className="text-lg font-bold">英文歷次紀錄明細</h3>
        <div className="mobile-table-wrap mt-4">
          <table className="mobile-table w-full border-collapse">
            <thead>
              <tr>
                {["日期", "練習類型", "練習名稱", "總分", "得分率", ...ENGLISH_CATEGORIES.map((category) => category.label), "訂正", "作答 / 答對", "備註", "操作"].map((h) => (
                  <th key={h} className="border-b border-line bg-[#f9fafb] px-3 py-3.5 text-left font-bold text-muted">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {records.length === 0 ? (
                <tr>
                  <td colSpan={ENGLISH_CATEGORIES.length + 10} className="px-3 py-6 text-center text-muted">
                    目前還沒有任何英文練習紀錄。
                  </td>
                </tr>
              ) : (
                records
                  .slice()
                  .reverse()
                  .map((record) => (
                    <tr key={record.id} className="hover:bg-[#f9fafb]">
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">{record.practiceDate}</td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">{getPracticeTypeLabel(record.practiceType)}</td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">{record.practiceName}</td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">{formatMaybeNumber(record.totalScore)}</td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">
                        {Number.isFinite(record.totalScore) && maximumScore(record) > 0
                          ? `${formatScore(((record.totalScore as number) / maximumScore(record)) * 100)}%`
                          : "—"}
                      </td>
                      {ENGLISH_CATEGORIES.map((category) => (
                        <td key={category.key} className="border-b border-[#edf2fa] px-3 py-3.5 align-top">
                          {isUnavailableCategory(record.practiceType, category.key)
                            ? "-"
                            : category.key === "translationScore" && Number.isFinite(record.translationScore)
                              ? `${formatScore(record.translationScore as number)} / ${formatScore(effectiveTranslationMaxScore(record))}`
                              : formatMaybeNumber(record[category.key as keyof EnglishRecordDTO] as number | null)}
                        </td>
                      ))}
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">
                        {record.isCorrected === true
                          ? <span className="practice-corrected">已訂正</span>
                          : record.isCorrected === false
                            ? <span className="practice-correction-pending">未訂正</span>
                            : "—"}
                      </td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">
                        {record.questionsAttempted == null ? "—" : `${record.questionsAttempted} / ${record.questionsCorrect}`}
                      </td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">{record.notes || "—"}</td>
                      <td className="border-b border-[#edf2fa] px-3 py-3.5 align-top">
                        <div className="flex flex-col gap-2">
                          {onEditRecord && <button type="button" onClick={() => onEditRecord(record.id)} className="border border-line px-3 py-2 font-bold text-primary">編輯</button>}
                          {onDeleteRecord && <button type="button" onClick={() => onDeleteRecord(record.id, record.practiceName)} className="border border-line px-3 py-2 font-bold text-[#8a2020]">刪除</button>}
                        </div>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </section>

        </>
      )}
    </div>
  );
}
