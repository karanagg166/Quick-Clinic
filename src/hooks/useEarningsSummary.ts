"use client";

import { useCallback, useEffect, useState } from "react";
import { addDaysToDateString, getClinicDateParts, getTodayInClinicTimezone } from "@/lib/dateUtils";

export interface EarningsSummary {
  today: number;
  week: number;
  month: number;
  year: number;
}

/** Start dates (clinic timezone) for today, this week (from Sunday), this month and this year. */
export function summaryStartDates(today = getTodayInClinicTimezone(), parts = getClinicDateParts()) {
  const month = String(parts.month).padStart(2, "0");
  return {
    today,
    week: addDaysToDateString(today, -parts.dayOfWeek),
    month: `${parts.year}-${month}-01`,
    year: `${parts.year}-01-01`,
  };
}

export function useEarningsSummary(doctorId: string | null) {
  const [summary, setSummary] = useState<EarningsSummary>({ today: 0, week: 0, month: 0, year: 0 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!doctorId) return;
    setLoading(true);
    const starts = summaryStartDates();
    const keys = ["today", "week", "month", "year"] as const;
    try {
      const totals = await Promise.all(
        keys.map(async (key) => {
          const res = await fetch(`/api/doctors/${doctorId}/earnings?startDate=${starts[key]}`);
          const body = res.ok ? await res.json() : {};
          return Number(body.total) || 0;
        }),
      );
      setSummary({ today: totals[0], week: totals[1], month: totals[2], year: totals[3] });
    } catch (error) {
      console.error("Failed to fetch earnings summary", error);
    } finally {
      setLoading(false);
    }
  }, [doctorId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { summary, loading, reload: load };
}
