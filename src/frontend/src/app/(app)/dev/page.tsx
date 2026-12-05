"use client";

import { CronSection } from "@/components/cron-section";
import { AdminGuard } from "@/components/admin-guard";

/** Renders developer-only scheduled job controls and run history. */
export default function DevPage() {
  return (
    <AdminGuard>
      <div className="flex flex-col gap-6">
        <CronSection />
      </div>
    </AdminGuard>
  );
}
