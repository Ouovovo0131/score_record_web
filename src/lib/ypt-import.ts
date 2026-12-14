export interface YptImportRow {
  label: string;
  subject: string;
  minutes: number;
  durationText: string;
}

export interface YptImportResult {
  date: string | null;
  rows: YptImportRow[];
}

const SUBJECT_ALIASES: [string, string[]][] = [
  ["chinese", ["國文", "國綜", "國寫", "中文"]],
  ["english", ["英文", "英語"]],
  ["math", ["數學", "數A", "數a", "數學A"]],
  ["mathB", ["數B", "數b", "數學B"]],
  ["science", ["自然模擬測驗", "然模擬測驗", "自然", "化學", "物理", "生物", "地科", "地球科學"]],
  ["social", ["社會", "歷史", "地理", "公民"]],
];

function subjectForLabel(text: string): { subject: string; label: string } | null {
  for (const [subject, aliases] of SUBJECT_ALIASES) {
    const alias = aliases.find((item) => text.includes(item));
    if (alias) return { subject, label: alias.includes("模擬測驗") ? "自然" : alias };
  }
  return null;
}

function fixMinutesPart(value: number): number {
  // OCR commonly reads the leading 1 of minutes as 9 (e.g. 0:97:43 for 0:17:43).
  if (value > 59 && value >= 90) return value - 80;
  return value;
}

export function parseYptOcrText(text: string): YptImportResult {
  const normalized = text
    .replace(/[：]/g, ":")
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1")
    .replace(/\s+/g, " ");
  const dateMatch = normalized.match(/(\d{4})\D{0,2}(\d{1,2})\D{0,2}(\d{1,2})/);
  const date = dateMatch && Number(dateMatch[2]) >= 1 && Number(dateMatch[2]) <= 12 && Number(dateMatch[3]) >= 1 && Number(dateMatch[3]) <= 31
    ? `${dateMatch[1]}-${dateMatch[2].padStart(2, "0")}-${dateMatch[3].padStart(2, "0")}`
    : null;

  const rows: YptImportRow[] = [];
  // Durations may lose their colons in OCR (3:45:45 -> 34545) or have the
  // leading 0 read as a letter (0:17:43 -> n:17:43).
  const durationPattern = /([0-9nNIl|]{1,2})[:;.](\d{2})[:;.](\d{2})(?!\d)|(?<!\d)(\d)(\d{2})[:;.](\d{2})(?!\d)|(?<!\d)(\d{1,2})(\d{2})(\d{2})(?!\d)/g;
  let match: RegExpExecArray | null;
  let previousEnd = 0;
  while ((match = durationPattern.exec(normalized)) !== null) {
    const segment = normalized.slice(previousEnd, match.index);
    previousEnd = match.index + match[0].length;
    const found = subjectForLabel(segment);
    if (!found && rows.length === 0 && !segment.trim()) continue;
    const hours = Number((match[1] ?? match[4] ?? match[7]).replace(/[nNIl|]/g, "0"));
    const minutesPart = fixMinutesPart(Number(match[2] ?? match[5] ?? match[8]));
    const secondsPart = Number(match[3] ?? match[6] ?? match[9]);
    if (minutesPart > 59 || secondsPart > 59) continue;
    const totalSeconds = hours * 3600 + minutesPart * 60 + secondsPart;
    if (totalSeconds <= 0 || totalSeconds > 24 * 3600) continue;
    rows.push({
      label: found?.label ?? "未辨識科目",
      subject: found?.subject ?? "other",
      minutes: Math.max(1, Math.round(totalSeconds / 60)),
      durationText: `${hours}:${String(minutesPart).padStart(2, "0")}:${String(secondsPart).padStart(2, "0")}`,
    });
  }
  return { date, rows };
}

export function mergeYptResults(results: YptImportResult[]): YptImportResult {
  const date = results.find((result) => result.date)?.date ?? null;
  const byLabel = new Map<string, YptImportRow>();
  for (const result of results) {
    for (const row of result.rows) {
      if (row.label === "未辨識科目") continue;
      const existing = byLabel.get(row.label);
      if (!existing || row.minutes > existing.minutes) byLabel.set(row.label, row);
    }
  }
  const rows = [...byLabel.values()];
  if (!rows.length) {
    const fallback = results.find((result) => result.rows.length);
    if (fallback) rows.push(...fallback.rows);
  }
  return { date, rows };
}
