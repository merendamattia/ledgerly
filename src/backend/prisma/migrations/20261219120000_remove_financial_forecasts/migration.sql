BEGIN;

-- Run history cascades from this job only.
DELETE FROM "cron_job" WHERE "key" = 'weekly-financial-forecast';

DROP TABLE "financial_forecast_snapshot", "financial_forecast_state";
DROP TYPE "FinancialAnalysisStatus", "FinancialForecastGenerationStatus";

COMMIT;
