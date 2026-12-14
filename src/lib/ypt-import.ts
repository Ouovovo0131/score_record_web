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
  ["science", ["自然", "化學", "物理", "生物", "地科", "地球科學"]],
  ["social", ["社會", "歷史", "地理", "公民"]],
];

function subjectForLabel(text: string): { subject: string; label: string } | null {
  for (const [subject, aliases] of SUBJECT_ALIASES) {
    const alias = aliases.find((item) => text.includes(item));
    if (alias) return { subject, label: alias };
  }
  return null;
}

export function parseYptOcrText(text: string): YptImportResult {
  const normalized = text.replace(/[：]/g, ":").replace(/\s+/g, " ");
  const dateMatch = normalized.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  const date = dateMatch
    ? `${dateMatch[1]}-${dateMatch[2].padStart(2, "0")}-${dateMatch[3].padStart(2, "0")}`
    : null;

  const rows: YptImportRow[] = [];
  const durationPattern = /(\d{1,2}):(\d{2}):(\d{2})/g;
  let match: RegExpExecArray | null;
  let previousEnd = 0;
  while ((match = durationPattern.exec(normalized)) !== null) {
    const segment = normalized.slice(previousEnd, match.index);
    previousEnd = match.index + match[0].length;
    const found = subjectForLabel(segment);
    const totalSeconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (totalSeconds <= 0) continue;
    rows.push({
      label: found?.label ?? "未辨識科目",
      subject: found?.subject ?? "other",
      minutes: Math.max(1, Math.round(totalSeconds / 60)),
      durationText: match[0],
    });
  }
  return { date, rows };
}
