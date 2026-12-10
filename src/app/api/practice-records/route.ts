import { NextRequest, NextResponse } from "next/server";
import { requireDataUser } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { readJsonObject } from "@/lib/learning-validation";
import { parsePracticeRecordInput, PRACTICE_SUBJECTS, practiceRecordData } from "@/lib/practice-record-validation";

export async function GET(request: NextRequest) {
  const userEmail = await requireDataUser(request);
  if (!userEmail) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const requestedSubject = request.nextUrl.searchParams.get("subject");
  if (requestedSubject && !PRACTICE_SUBJECTS.includes(requestedSubject as (typeof PRACTICE_SUBJECTS)[number])) {
    return NextResponse.json({ error: "Invalid subject." }, { status: 400 });
  }

  const records = await prisma.englishRecord.findMany({
    where: { userEmail, ...(requestedSubject ? { subject: requestedSubject } : {}) },
    select: {
      id: true,
      subject: true,
      practiceDate: true,
      practiceType: true,
      practiceKind: true,
      practiceName: true,
      chapter: true,
      totalScore: true,
      questionsAttempted: true,
      questionsCorrect: true,
      durationMinutes: true,
      isCompleted: true,
      remainingQuestions: true,
      isTimed: true,
      isCorrected: true,
      correctedAt: true,
      notes: true,
      practiceDetails: true,
      vocabularyScore: true,
      clozeScore: true,
      contextScore: true,
      structureScore: true,
      readingScore: true,
      mixedScore: true,
      translationScore: true,
    },
    orderBy: [{ practiceDate: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(records.map((record) => ({
    ...record,
    practiceDate: record.practiceDate.toISOString().slice(0, 10),
    correctedAt: record.correctedAt?.toISOString().slice(0, 10) ?? null,
  })));
}

export async function POST(request: NextRequest) {
  const userEmail = await requireDataUser(request);
  if (!userEmail) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  const parsed = parsePracticeRecordInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const record = await prisma.englishRecord.create({
    data: { userEmail, ...practiceRecordData(parsed.data) },
  });
  return NextResponse.json({ id: record.id }, { status: 201 });
}
