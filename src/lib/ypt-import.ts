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
  // OCR often garbles 自然模擬測驗 (e.g. 折然檻擬測驗), so the 擬測驗
  // suffix alone also maps to science. Specific subjects are checked first,
  // so 英文模擬測驗 still matches english above.
  ["science", ["自然模擬測驗", "然模擬測驗", "模擬測驗", "擬測驗", "自然", "化學", "物理", "生物", "地科", "地球科學"]],
  ["social", ["社會", "歷史", "地理", "公民"]],
];

function subjectForLabel(text: string): { subject: string; label: string } | null {
  for (const [subject, aliases] of SUBJECT_ALIASES) {
    const alias = aliases.find((item) => text.includes(item));
    if (alias) return { subject, label: alias.includes("測驗") ? "自然" : alias };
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
  // Separators may repeat (1:.47:57) and seconds may gain a trailing digit
  // (1:19:441); both must still parse or the row silently disappears and its
  // label leaks into the next row's segment.
  const durationPattern = /([0-9nNIl|]{1,2})[:;.]+(\d{2})[:;.]+(\d{2})\d?(?!\d)|(?<!\d)(\d)(\d{2})[:;.]+(\d{2})\d?(?!\d)|(?<!\d)(\d{1,2})(\d{2})(\d{2})(?!\d)/g;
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
  const byLabel = new Map<string, { row: YptImportRow; seq: number }>();
  const unknowns: { row: YptImportRow; seq: number; resultIndex: number }[] = [];
  results.forEach((result, resultIndex) => {
    result.rows.forEach((row, rowIndex) => {
      const seq = resultIndex * 1000 + rowIndex;
      if (row.label === "未辨識科目") {
        unknowns.push({ row, seq, resultIndex });
        return;
      }
      const existing = byLabel.get(row.label);
      if (!existing) byLabel.set(row.label, { row, seq });
      else if (row.minutes > existing.row.minutes) byLabel.set(row.label, { row, seq: existing.seq });
    });
  });
  const labeled = [...byLabel.values()];
  // Keep rows whose label OCR garbled beyond recognition instead of silently
  // dropping the subject; the preview lets the user assign the subject. An
  // unknown row is only a duplicate when another variant read the same
  // duration with a label and this variant did not also contain that labeled
  // row (then it is a distinct subject that happens to share the duration).
  const keptUnknowns: { row: YptImportRow; seq: number }[] = [];
  for (const unknown of unknowns) {
    const sameDurationLabeled = labeled.some((entry) => entry.row.durationText === unknown.row.durationText);
    const coOccursWithLabeled = results[unknown.resultIndex].rows.some(
      (row) => row.label !== "未辨識科目" && row.durationText === unknown.row.durationText,
    );
    if (sameDurationLabeled && !coOccursWithLabeled) continue;
    if (keptUnknowns.some((entry) => entry.row.durationText === unknown.row.durationText)) continue;
    keptUnknowns.push({ row: unknown.row, seq: unknown.seq });
  }
  const rows = [...labeled, ...keptUnknowns]
    .sort((a, b) => a.seq - b.seq)
    .map((entry) => entry.row);
  return { date, rows };
}
