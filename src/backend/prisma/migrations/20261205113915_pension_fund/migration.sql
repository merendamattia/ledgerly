-- CreateTable
CREATE TABLE "pension_fund" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pension_fund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pension_valuation" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "value" DECIMAL(20,2) NOT NULL,
    "units" DECIMAL(28,10),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pension_valuation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pension_contribution" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "tfr" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "employee" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "employer" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pension_contribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pension_fund_userId_idx" ON "pension_fund"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "pension_valuation_fundId_date_key" ON "pension_valuation"("fundId", "date");

-- CreateIndex
CREATE INDEX "pension_contribution_fundId_date_idx" ON "pension_contribution"("fundId", "date");

-- AddForeignKey
ALTER TABLE "pension_fund" ADD CONSTRAINT "pension_fund_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pension_valuation" ADD CONSTRAINT "pension_valuation_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "pension_fund"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pension_contribution" ADD CONSTRAINT "pension_contribution_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "pension_fund"("id") ON DELETE CASCADE ON UPDATE CASCADE;
