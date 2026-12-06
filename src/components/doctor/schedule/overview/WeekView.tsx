"use client";

import { Skeleton } from "@/components/ui/skeleton";
import StatStrip from "@/components/general/StatStrip";
import { cn } from "@/lib/utils";
import type { WeekDayItem, WeekMetrics } from "./types";

interface WeekViewProps {
  days: WeekDayItem[];
  metrics: WeekMetrics | null;
  loading: boolean;
  today: string;
  selectedDate: string;
  onOpenDay: (date: string) => void;
}

const dayNumber = (date: string) => new Date(`${date}T00:00:00.000Z`).getUTCDate();

export default function WeekView({ days, metrics, loading, today, selectedDate, onOpenDay }: WeekViewProps) {
  return (
    <div className="space-y-6">
      <StatStrip
        loading={loading && !metrics}
        items={[
          { label: "Visits booked", value: metrics?.totalBooked ?? 0 },
          { label: "Open slots", value: metrics?.totalAvailable ?? 0 },
          { label: "Slots in total", value: metrics?.totalSlots ?? 0 },
          { label: "Week booked", value: `${metrics?.occupancyRate ?? 0}%` },
        ]}
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7" aria-busy="true" aria-label="Loading week">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : days.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          No slots this week. Set your weekly hours to open slots for patients.
        </p>
      ) : (
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {days.map((day) => {
            const isToday = day.date === today;
            const occupancy = Math.min(100, day.metrics?.occupancyPercentage || 0);
            return (
              <li key={day.date}>
                <button
                  type="button"
                  onClick={() => onOpenDay(day.date)}
                  aria-label={`${day.dayName} ${day.date}: ${day.bookedCount} booked, ${day.availableCount} open. Open this day`}
                  className={cn(
                    "flex h-full w-full flex-col gap-3 rounded-xl border bg-card p-3 text-left transition-colors duration-150 hover:border-primary/50",
                    isToday && "border-primary/60",
                    day.date === selectedDate && !isToday && "border-primary/30",
                  )}
                >
                  <span className="flex items-baseline justify-between">
                    <span className="text-sm font-medium text-muted-foreground">{day.dayName.slice(0, 3)}</span>
                    <span
                      className={cn(
                        "font-serif text-xl font-semibold tabular-nums",
                        isToday ? "text-clay" : "text-foreground",
                      )}
                    >
                      {dayNumber(day.date)}
                    </span>
                  </span>
                  <span className="space-y-1 text-sm">
                    <span className="flex justify-between">
                      <span className="text-muted-foreground">Booked</span>
                      <span className="font-semibold tabular-nums text-foreground">{day.bookedCount}</span>
                    </span>
                    <span className="flex justify-between">
                      <span className="text-muted-foreground">Open</span>
                      <span className="font-semibold tabular-nums text-success">{day.availableCount}</span>
                    </span>
                  </span>
                  <span className="mt-auto block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${occupancy}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
