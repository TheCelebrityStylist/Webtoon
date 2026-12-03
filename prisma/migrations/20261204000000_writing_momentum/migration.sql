-- CreateTable
CREATE TABLE "WritingGoal" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "targetWords" INTEGER,
    "dailyWords" INTEGER,
    "deadline" DATE,
    "restDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WritingGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WordCountSnapshot" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "totalWords" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WordCountSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WritingGoal_seriesId_key" ON "WritingGoal"("seriesId");

-- CreateIndex
CREATE INDEX "WordCountSnapshot_seriesId_day_idx" ON "WordCountSnapshot"("seriesId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "WordCountSnapshot_seriesId_day_key" ON "WordCountSnapshot"("seriesId", "day");

-- AddForeignKey
ALTER TABLE "WritingGoal" ADD CONSTRAINT "WritingGoal_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WordCountSnapshot" ADD CONSTRAINT "WordCountSnapshot_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;
