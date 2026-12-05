-- CreateTable
CREATE TABLE "pension_unit_price" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "price" DECIMAL(20,6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pension_unit_price_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pension_unit_price_fundId_date_key" ON "pension_unit_price"("fundId", "date");

-- AddForeignKey
ALTER TABLE "pension_unit_price" ADD CONSTRAINT "pension_unit_price_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "pension_fund"("id") ON DELETE CASCADE ON UPDATE CASCADE;
