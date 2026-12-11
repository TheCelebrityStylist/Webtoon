-- CreateEnum
CREATE TYPE "ManuscriptReportStatus" AS ENUM ('DRAFT', 'PAID', 'GENERATING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "ManuscriptReport" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "genre" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "stats" JSONB NOT NULL,
    "status" "ManuscriptReportStatus" NOT NULL DEFAULT 'DRAFT',
    "email" TEXT,
    "stripeSessionId" TEXT,
    "amountTotal" INTEGER,
    "currency" TEXT,
    "paidAt" TIMESTAMP(3),
    "progress" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "report" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManuscriptReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ManuscriptReport_token_key" ON "ManuscriptReport"("token");

-- CreateIndex
CREATE UNIQUE INDEX "ManuscriptReport_stripeSessionId_key" ON "ManuscriptReport"("stripeSessionId");

-- CreateIndex
CREATE INDEX "ManuscriptReport_status_startedAt_idx" ON "ManuscriptReport"("status", "startedAt");

-- CreateIndex
CREATE INDEX "ManuscriptReport_email_idx" ON "ManuscriptReport"("email");
