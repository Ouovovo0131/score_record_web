import { NextRequest, NextResponse } from "next/server";
import { requireDataUser } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { readJsonObject } from "@/lib/learning-validation";
import { parsePracticeRecordInput, practiceRecordData } from "@/lib/practice-record-validation";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userEmail = await requireDataUser(request);
  if (!userEmail) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  const parsed = parsePracticeRecordInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const result = await prisma.englishRecord.updateMany({
    where: { id, userEmail },
    data: practiceRecordData(parsed.data),
  });
  if (!result.count) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ id });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userEmail = await requireDataUser(request);
  if (!userEmail) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const result = await prisma.englishRecord.deleteMany({ where: { id, userEmail } });
  if (!result.count) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ id });
}
