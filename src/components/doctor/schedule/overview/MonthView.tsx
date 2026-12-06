"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { MonthDayItem } from "./types";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface MonthViewProps {
  label: string;
  days: MonthDayItem[];
  firstDayOffset: number;
  loading: boolean;
  today: string;
  onOpenDay: (date: string) => void;
}

function describeDay(day: MonthDayItem): { tone: string; text: string } {
  if (day.isLeave || day.statusSummary === "ON_LEAVE") return { tone: "text-info", text: "On leave" };
  if (day.bookedCount > 0) {
    return { tone: "text-primary", text: `${day.bookedCount} booked` };
  }
  if (day.availableCount > 0) return { tone: "text-success", text: `${day.availableCount} open` };
  return { tone: "text-muted-foreground", text: "No slots" };
}

export default function MonthView({ label, days, firstDayOffset, loading, today, onOpenDay }: MonthViewProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{label}</CardTitle>
        <CardDescription>Select a day to see its visits and slots.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <div className="min-w-[560px]">
            <div className="mb-2 grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted-foreground" aria-hidden="true">
              {WEEKDAYS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            {loading ? (
              <div className="grid grid-cols-7 gap-2" aria-busy="true" aria-label="Loading month">
                {Array.from({ length: 35 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 w-full" />
                ))}
              </div>
            ) : (
              <ol className="grid grid-cols-7 gap-2">
                {Array.from({ length: firstDayOffset }).map((_, i) => (
                  <li key={`pad-${i}`} aria-hidden="true" />
                ))}
                {days.map((day) => {
                  const isToday = day.date === today;
                  const { tone, text } = describeDay(day);
                  return (
                    <li key={day.date}>
                      <button
                        type="button"
                        onClick={() => onOpenDay(day.date)}
                        aria-label={`${day.date}: ${text}. Open this day`}
                        className={cn(
                          "flex min-h-20 w-full flex-col justify-between rounded-md border bg-card p-2 text-left transition-colors duration-150 hover:border-primary/50",
                          isToday && "border-primary/60 bg-accent",
                        )}
                      >
                        <span className={cn("text-sm font-semibold tabular-nums", isToday ? "text-clay" : "text-foreground")}>
                          {day.dayNumber}
                        </span>
                        <span className={cn("truncate text-xs font-medium", tone)}>{text}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
