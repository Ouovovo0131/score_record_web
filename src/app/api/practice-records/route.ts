import { NextRequest, NextResponse } from "next/server";
import { requireDataUser } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const userEmail = await requireDataUser(request);
  if (!userEmail) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const records = await prisma.englishRecord.findMany({
    where: { userEmail },
    select: {
      id: true,
      subject: true,
      practiceDate: true,
      practiceType: true,
      practiceName: true,
      totalScore: true,
      questionsAttempted: true,
      questionsCorrect: true,
      durationMinutes: true,
      isCompleted: true,
      remainingQuestions: true,
      isCorrected: true,
    },
    orderBy: [{ practiceDate: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(records.map((record) => ({
    ...record,
    practiceDate: record.practiceDate.toISOString().slice(0, 10),
  })));
}
