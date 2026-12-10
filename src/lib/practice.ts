export type PracticePeriod = "all" | "7" | "30";

export function filterPracticeRecords<T extends { subject: string; practiceDate: string }>(
  records: T[],
  subject: string,
  period: PracticePeriod,
  today: Date,
): T[] {
  const end = today.toLocaleDateString("sv-SE");
  const start = new Date(today);
  if (period !== "all") start.setDate(start.getDate() - Number(period) + 1);
  const cutoff = start.toLocaleDateString("sv-SE");

  return records.filter((record) =>
    (subject === "all" || record.subject === subject) &&
    (period === "all" || (record.practiceDate >= cutoff && record.practiceDate <= end))
  );
}
