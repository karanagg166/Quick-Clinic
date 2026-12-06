"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarDays } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/general/PageHeader";
import { getClinicYearMonth, getTodayInClinicTimezone } from "@/lib/dateUtils";
import { useScheduleOverview } from "@/hooks/useScheduleOverview";
import ScheduleToolbar from "@/components/doctor/schedule/overview/ScheduleToolbar";
import DayView from "@/components/doctor/schedule/overview/DayView";
import WeekView from "@/components/doctor/schedule/overview/WeekView";
import MonthView from "@/components/doctor/schedule/overview/MonthView";
import SlotDialog from "@/components/doctor/schedule/overview/SlotDialog";
import { mondayOf, shiftDate } from "@/components/doctor/schedule/overview/format";
import type { ScheduleView, SlotItem } from "@/components/doctor/schedule/overview/types";

const utcDateLabel = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00.000Z`));

export default function DoctorSchedulePage() {
  const doctorId = useUserStore((s) => s.doctorId);
  const today = useMemo(() => getTodayInClinicTimezone(), []);
  const initialMonth = useMemo(() => getClinicYearMonth(), []);

  const [view, setView] = useState<ScheduleView>("day");
  const [date, setDate] = useState(today);
  const [year, setYear] = useState(initialMonth.year);
  const [month, setMonth] = useState(initialMonth.month);
  const [activeSlot, setActiveSlot] = useState<SlotItem | null>(null);

  const overview = useScheduleOverview(doctorId, { view, date, year, month });

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(year, month - 1 + delta, 1));
    setYear(next.getUTCFullYear());
    setMonth(next.getUTCMonth() + 1);
  };
  const step = (direction: 1 | -1) => {
    if (view === "day") setDate((d) => shiftDate(d, direction));
    else if (view === "week") setDate((d) => shiftDate(d, 7 * direction));
    else shiftMonth(direction);
  };
  const goToday = () => {
    setDate(getTodayInClinicTimezone());
    const now = getClinicYearMonth();
    setYear(now.year);
    setMonth(now.month);
  };
  const openDay = (day: string) => {
    setDate(day);
    setView("day");
  };

  const dayLabel = utcDateLabel(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const label =
    view === "day"
      ? dayLabel
      : view === "week"
        ? `Week of ${utcDateLabel(mondayOf(date), { day: "numeric", month: "short" })}`
        : new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
            new Date(Date.UTC(year, month - 1, 1)),
          );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Schedule"
        description="Your booked visits and open slots, by day, week or month."
        actions={
          <Button asChild>
            <Link href="/doctor/schedule/weeklySchedule">
              <CalendarDays aria-hidden="true" />
              Edit weekly hours
            </Link>
          </Button>
        }
        className="mb-0 sm:mb-0"
      />

      <ScheduleToolbar
        view={view}
        onViewChange={setView}
        date={date}
        onDateChange={setDate}
        label={label}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        onToday={goToday}
        loading={overview.loading}
      />

      {overview.error && (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-danger-line bg-danger-soft p-3 text-sm text-danger">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          {overview.error}
        </div>
      )}

      {view === "day" && (
        <DayView
          dateLabel={dayLabel}
          slots={overview.day.slots}
          timelineBlocks={overview.day.timelineBlocks}
          metrics={overview.day.metrics}
          loading={overview.loading}
          onSlotSelect={setActiveSlot}
        />
      )}
      {view === "week" && (
        <WeekView
          days={overview.week.days}
          metrics={overview.week.metrics}
          loading={overview.loading}
          today={today}
          selectedDate={date}
          onOpenDay={openDay}
        />
      )}
      {view === "month" && (
        <MonthView
          label={label}
          days={overview.month.days}
          firstDayOffset={overview.month.firstDayOffset}
          loading={overview.loading}
          today={today}
          onOpenDay={openDay}
        />
      )}

      <SlotDialog doctorId={doctorId} slot={activeSlot} onClose={() => setActiveSlot(null)} onSaved={overview.reload} />
    </div>
  );
}
