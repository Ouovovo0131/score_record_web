"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/auth-fetch";
import { SUBJECTS } from "@/lib/data";
import type { StudySessionDTO } from "@/lib/types";
import { mergeYptResults, parseYptOcrText, type YptImportRow } from "@/lib/ypt-import";

const SUBJECT_OPTIONS = [...SUBJECTS.map(({ key, label }) => ({ key, label })), { key: "other", label: "其他" }];

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function StudySessionTracker() {
  const { user, track } = useAuth();
  const [sessions, setSessions] = useState<StudySessionDTO[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [yptBusy, setYptBusy] = useState(false);
  const [yptMessage, setYptMessage] = useState("");
  const [yptDate, setYptDate] = useState("");
  const [yptRows, setYptRows] = useState<YptImportRow[]>([]);
  const today = getTodayKey();
  const weekStart = useMemo(() => {
    const date = new Date(`${today}T00:00:00`);
    date.setDate(date.getDate() - 6);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }, [today]);

  const load = useCallback(async () => {
    const response = await authFetch(user, "/api/study-sessions");
    if (!response.ok) throw new Error("Unable to load sessions");
    setSessions(await response.json());
    setLoadedUserId(user?.uid ?? null);
  }, [user]);

  useEffect(() => {
    void Promise.resolve().then(load).catch(() => setError("讀書時段載入失敗。"));
  }, [load]);

  const visibleSessions = loadedUserId === user?.uid && user ? sessions : [];
  const weeklySessions = visibleSessions.filter((session) => session.studyDate >= weekStart && session.studyDate <= today);
  const totalMinutes = weeklySessions.reduce((sum, session) => sum + session.minutes, 0);
  const bySubject = weeklySessions.reduce<Record<string, number>>((acc, session) => {
    acc[session.subject] = (acc[session.subject] ?? 0) + session.minutes;
    return acc;
  }, {});
  const maxSubjectMinutes = Math.max(1, ...Object.values(bySubject));
  const weeklyHistory = Array.from({ length: 8 }, (_, index) => {
    const start = new Date(`${today}T00:00:00`);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (7 * (7 - index)));
    const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
    const minutes = visibleSessions
      .filter((session) => session.studyDate >= startKey && session.studyDate <= endKey)
      .reduce((sum, session) => sum + session.minutes, 0);
    return { startKey, minutes };
  });
  const maxWeeklyMinutes = Math.max(1, ...weeklyHistory.map((week) => week.minutes));

  async function addSession(form: HTMLFormElement) {
    if (saving) return;
    setSaving(true);
    setError("");
    const data = new FormData(form);
    const response = await authFetch(user, "/api/study-sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studyDate: String(data.get("studyDate") || ""),
        minutes: Number(data.get("minutes")),
        subject: String(data.get("subject") || "other"),
        note: String(data.get("note") || ""),
      }),
    }).catch(() => null);
    if (!response?.ok) {
      setError("新增讀書時段失敗，請檢查日期與分鐘數。");
      setSaving(false);
      return;
    }
    form.reset();
    try {
      await load();
    } catch {
      setError("時段已儲存，但重新載入資料失敗。");
    } finally {
      setSaving(false);
    }
  }


  async function recognizeYptImage(file: File) {
    if (yptBusy) return;
    setYptBusy(true);
    setYptMessage("正在辨識截圖，第一次使用需要下載辨識模型…");
    setYptRows([]);
    try {
      const bitmap = await createImageBitmap(file);
      const cropWidth = Math.floor(bitmap.width * 0.64);
      // Subject rows start near 11% of the height and repeat every ~5%, so
      // the top crop alone cuts off the 6th subject onward. A second band
      // crop covers the lower rows; merging dedupes the overlap. A single
      // tall crop was tested and OCR quality collapsed, so keep two bands.
      const crops = [
        { y: 0, height: Math.floor(bitmap.height * 0.34) },
        { y: Math.floor(bitmap.height * 0.32), height: Math.floor(bitmap.height * 0.4) },
      ];
      async function makeVariant(threshold: boolean, crop: { y: number; height: number }): Promise<Blob> {
        const canvas = document.createElement("canvas");
        canvas.width = cropWidth * 2;
        canvas.height = crop.height * 2;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        context.filter = "grayscale(1) invert(1) contrast(1.4)";
        context.drawImage(bitmap, 0, crop.y, cropWidth, crop.height, 0, 0, canvas.width, canvas.height);
        if (threshold) {
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 0; i < image.data.length; i += 4) {
            const value = image.data[i] > 160 ? 255 : 0;
            image.data[i] = value;
            image.data[i + 1] = value;
            image.data[i + 2] = value;
          }
          context.putImageData(image, 0, 0);
        }
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("Image conversion failed");
        return blob;
      }

      const tesseractWindow = window as typeof window & {
        Tesseract?: { recognize: (image: Blob, language: string) => Promise<{ data: { text: string } }> };
      };
      if (!tesseractWindow.Tesseract) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("OCR load failed"));
          document.head.appendChild(script);
        });
      }
      if (!tesseractWindow.Tesseract) throw new Error("OCR unavailable");
      const recognize = tesseractWindow.Tesseract.recognize.bind(tesseractWindow.Tesseract);
      const results = [];
      for (const crop of crops) {
        for (const threshold of [false, true]) {
          const blob = await makeVariant(threshold, crop);
          const result = await recognize(blob, "chi_tra+eng");
          results.push(parseYptOcrText(result.data.text));
        }
      }
      const parsed = mergeYptResults(results);
      if (!parsed.rows.length) {
        setYptMessage("沒有辨識到科目時間，請確認截圖包含日期、科目與 0:00:00 格式的時間。");
        return;
      }
      setYptDate(parsed.date ?? today);
      setYptRows(parsed.rows);
      setYptMessage(`辨識到 ${parsed.rows.length} 科，請確認後再匯入。`);
    } catch {
      setYptMessage("截圖辨識失敗，請換一張較清楚的 YPT 每日統計截圖再試。");
    } finally {
      setYptBusy(false);
    }
  }

  async function importYptRows() {
    if (yptBusy || !yptDate || !yptRows.length) return;
    setYptBusy(true);
    setError("");
    let imported = 0;
    for (const row of yptRows) {
      const duplicate = visibleSessions.some((session) =>
        session.studyDate === yptDate && session.subject === row.subject && session.note.startsWith(`YPT匯入：${row.label}`));
      if (duplicate) continue;
      const response = await authFetch(user, "/api/study-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studyDate: yptDate,
          minutes: row.minutes,
          subject: row.subject,
          note: `YPT匯入：${row.label} ${row.durationText}`,
        }),
      }).catch(() => null);
      if (!response?.ok) {
        setError(`匯入${row.label}失敗，已匯入 ${imported} 科。`);
        setYptBusy(false);
        return;
      }
      imported += 1;
    }
    setYptRows([]);
    setYptMessage(imported ? `已匯入 ${imported} 科讀書時間。` : "這天相同科目的 YPT 紀錄已匯入過，沒有重複新增。");
    try { await load(); } catch { setError("已匯入，但重新載入資料失敗。"); }
    setYptBusy(false);
  }

  async function removeSession(session: StudySessionDTO) {
    const response = await authFetch(user, `/api/study-sessions?id=${encodeURIComponent(session.id)}`, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) {
      setError("刪除讀書時段失敗。");
      return;
    }
    setSessions((current) => current.filter((entry) => entry.id !== session.id));
  }

  return (
    <section className="study-session-section" aria-labelledby="study-session-title">
      <div className="english-section-heading">
        <div>
          <h2 id="study-session-title">讀書時數與科目分布</h2>
          <p>只統計實際新增的時段；舊的每日讀書標記不會被換算成時數。</p>
        </div>
        <strong className="num-display study-week-total">{Math.floor(totalMinutes / 60)} 小時 {totalMinutes % 60} 分 · 近七日</strong>
      </div>
      {error && <p className="dashboard-inline-error" role="status">{error}</p>}
      <form className="study-session-form" onSubmit={(event) => { event.preventDefault(); void addSession(event.currentTarget); }}>
        <label>日期<input name="studyDate" type="date" defaultValue={today} required /></label>
        <label>分鐘<input name="minutes" type="number" min={1} max={1440} step={1} required /></label>
        <label>科目
          <select name="subject" defaultValue="math">
            {SUBJECT_OPTIONS.filter((subject) => track === "all" || !(track === "social" ? ["science"] : ["social", "mathB"]).includes(subject.key)).map((subject) => (
              <option key={subject.key} value={subject.key}>{subject.label}</option>
            ))}
          </select>
        </label>
        <label className="study-session-note">備註<input name="note" maxLength={300} placeholder="複習範圍（選填）" /></label>
        <button type="submit" disabled={saving}>{saving ? "儲存中…" : "新增時段"}</button>
      </form>


      <div className="ypt-import" id="ypt-import">
        <div>
          <strong>YPT 截圖匯入</strong>
          <p>上傳 YPT 每日統計截圖，自動辨識日期、各科與時間，確認後才存入。</p>
        </div>
        <label className="ypt-import-button">
          {yptBusy ? "辨識中…" : "匯入 YPT 截圖"}
          <input type="file" accept="image/*" disabled={yptBusy} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void recognizeYptImage(file);
          }} />
        </label>
        {yptMessage && <p className="ypt-import-message" role="status">{yptMessage}</p>}
        {yptRows.length > 0 && (
          <div className="ypt-import-preview">
            <label>日期<input type="date" value={yptDate} onChange={(event) => setYptDate(event.target.value)} /></label>
            {yptRows.map((row, index) => (
              <div className="ypt-import-row" key={`${row.label}-${row.durationText}-${index}`}>
                <span>{row.label} · {row.durationText}</span>
                <select value={row.subject} aria-label={`${row.label}科目`} onChange={(event) => setYptRows((rows) => rows.map((item, i) => i === index ? { ...item, subject: event.target.value } : item))}>
                  {SUBJECT_OPTIONS.map((subject) => <option key={subject.key} value={subject.key}>{subject.label}</option>)}
                </select>
                <label>分鐘<input type="number" min={1} max={1440} value={row.minutes} onChange={(event) => setYptRows((rows) => rows.map((item, i) => i === index ? { ...item, minutes: Number(event.target.value) } : item))} /></label>
                <button type="button" onClick={() => setYptRows((rows) => rows.filter((_, i) => i !== index))}>移除</button>
              </div>
            ))}
            <button type="button" className="ypt-import-confirm" disabled={yptBusy || !yptDate} onClick={() => void importYptRows()}>
              {yptBusy ? "匯入中…" : `確認匯入 ${yptRows.length} 科`}
            </button>
          </div>
        )}
      </div>

      <div className="study-subject-breakdown">
        {Object.keys(bySubject).length ? Object.entries(bySubject).map(([key, minutes]) => {
          const label = SUBJECT_OPTIONS.find((subject) => subject.key === key)?.label ?? key;
          return (
            <div key={key}>
              <span>{label}</span><b>{minutes} 分</b>
              <div aria-hidden="true"><span style={{ width: `${(minutes / maxSubjectMinutes) * 100}%` }} /></div>
            </div>
          );
        }) : <p className="score-empty-state">近七日尚無讀書時段。</p>}
      </div>

      <div className="study-weekly-history" role="img" aria-label="最近八個日曆週的讀書分鐘數">
        {weeklyHistory.map((week) => (
          <div key={week.startKey} title={`${week.startKey} 起 · ${week.minutes} 分鐘`}>
            <span style={{ height: week.minutes ? `${Math.max(4, (week.minutes / maxWeeklyMinutes) * 100)}%` : "0%" }} />
            <small>{week.startKey.slice(5)}</small>
          </div>
        ))}
      </div>

      <ul className="study-session-list">
        {visibleSessions.slice().reverse().map((session) => (
          <li key={session.id}>
            <span>{session.studyDate} · {SUBJECT_OPTIONS.find((subject) => subject.key === session.subject)?.label ?? session.subject}</span>
            <strong>{session.minutes} 分</strong>
            <small>{session.note || "—"}</small>
            <button type="button" className="weakness-delete-button" onClick={() => void removeSession(session)}>刪除</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
