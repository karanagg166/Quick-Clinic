"use client";

import { CalendarRange, ChevronLeft, ChevronRight, Clock, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ScheduleView } from "./types";

const VIEWS: Array<{ value: ScheduleView; label: string; icon: typeof Clock }> = [
  { value: "day", label: "Day", icon: Clock },
  { value: "week", label: "Week", icon: CalendarRange },
  { value: "month", label: "Month", icon: LayoutGrid },
];

interface ScheduleToolbarProps {
  view: ScheduleView;
  onViewChange: (view: ScheduleView) => void;
  date: string;
  onDateChange: (date: string) => void;
  label: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  loading: boolean;
}

export default function ScheduleToolbar({
  view,
  onViewChange,
  date,
  onDateChange,
  label,
  onPrev,
  onNext,
  onToday,
  loading,
}: ScheduleToolbarProps) {
  const unit = view === "day" ? "day" : view === "week" ? "week" : "month";
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
      <div role="group" aria-label="Schedule view" className="inline-flex rounded-lg bg-muted p-1">
        {VIEWS.map(({ value, label: viewLabel, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => onViewChange(value)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-[color,background-color,box-shadow] duration-150",
              view === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {viewLabel}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" onClick={onPrev} disabled={loading} aria-label={`Previous ${unit}`}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        {view !== "month" && (
          <Input
            type="date"
            aria-label="Go to date"
            value={date}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            className="w-40 tabular-nums"
          />
        )}
        <span className="min-w-0 px-1 text-sm font-medium text-foreground" aria-live="polite">
          {label}
        </span>
        <Button variant="outline" size="icon" onClick={onNext} disabled={loading} aria-label={`Next ${unit}`}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="sm" onClick={onToday} disabled={loading}>
          Today
        </Button>
      </div>
    </div>
  );
}
