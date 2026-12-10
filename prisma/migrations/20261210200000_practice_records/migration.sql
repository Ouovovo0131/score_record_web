ALTER TABLE "EnglishRecord"
ADD COLUMN "subject" TEXT NOT NULL DEFAULT 'english',
ADD COLUMN "practiceKind" TEXT,
ADD COLUMN "chapter" TEXT,
ADD COLUMN "durationMinutes" INTEGER,
ADD COLUMN "isTimed" BOOLEAN,
ADD COLUMN "isCompleted" BOOLEAN,
ADD COLUMN "remainingQuestions" INTEGER,
ADD COLUMN "isCorrected" BOOLEAN,
ADD COLUMN "correctedAt" DATE,
ADD COLUMN "practiceDetails" JSONB;
