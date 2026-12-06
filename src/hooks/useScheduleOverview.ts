"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DayMetrics,
  MonthDayItem,
  ScheduleView,
  SlotItem,
  TimelineBlock,
  WeekDayItem,
  WeekMetrics,
} from "@/components/doctor/schedule/overview/types";
import { mondayOf } from "@/components/doctor/schedule/overview/format";

export interface DayOverview {
  slots: SlotItem[];
  timelineBlocks: TimelineBlock[];
  metrics: DayMetrics | null;
}
export interface WeekOverview {
  days: WeekDayItem[];
  metrics: WeekMetrics | null;
}
export interface MonthOverview {
  days: MonthDayItem[];
  firstDayOffset: number;
}

interface Query {
  view: ScheduleView;
  date: string;
  year: number;
  month: number;
}

function overviewUrl(doctorId: string, { view, date, year, month }: Query) {
  const base = `/api/doctors/${doctorId}/schedule/overview`;
  if (view === "day") return `${base}?view=day&date=${date}`;
  if (view === "week") return `${base}?view=week&startDate=${mondayOf(date)}`;
  return `${base}?view=month&year=${year}&month=${month}`;
}

const EMPTY_DAY: DayOverview = { slots: [], timelineBlocks: [], metrics: null };

/**
 * Loads the doctor's schedule overview for the current view. Each change of view or date
 * aborts the previous request, so quick prev/next clicks never show an older day's data.
 */
export function useScheduleOverview(doctorId: string | null | undefined, query: Query) {
  const [day, setDay] = useState<DayOverview>(EMPTY_DAY);
  const [week, setWeek] = useState<WeekOverview>({ days: [], metrics: null });
  const [month, setMonth] = useState<MonthOverview>({ days: [], firstDayOffset: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const { view } = query;
  // Only what the current view actually asks for; e.g. the month view ignores the picked day.
  const url = doctorId ? overviewUrl(doctorId, query) : null;

  const load = useCallback(async () => {
    if (!url) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(data?.error || "We could not load your schedule. Try again in a moment.");
      if (view === "day") {
        setDay({ slots: data.slots || [], timelineBlocks: data.timelineBlocks || [], metrics: data.metrics || null });
      } else if (view === "week") {
        setWeek({ days: data.days || [], metrics: data.weekMetrics || null });
      } else {
        const days: MonthDayItem[] = data.days || [];
        const firstDayOffset =
          typeof data.firstDayOffset === "number"
            ? data.firstDayOffset
            : days.length > 0
              ? new Date(`${days[0].date}T00:00:00.000Z`).getUTCDay()
              : 0;
        setMonth({ days, firstDayOffset });
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "We could not load your schedule.");
      if (view === "day") setDay(EMPTY_DAY);
      if (view === "week") setWeek({ days: [], metrics: null });
      if (view === "month") setMonth({ days: [], firstDayOffset: 0 });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [url, view]);

  useEffect(() => {
    void load();
    return () => controllerRef.current?.abort();
  }, [load]);

  return { day, week, month, loading, error, reload: load };
}
