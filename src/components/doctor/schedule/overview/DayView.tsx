"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import EmptyState from "@/components/general/EmptyState";
import StatStrip from "@/components/general/StatStrip";
import { cn } from "@/lib/utils";
import { SLOT_STATUS_LABEL, formatMinutesToHours, formatSlotTime } from "./format";
import type { DayMetrics, SlotItem, SlotStatus, TimelineBlock } from "./types";

const SLOT_TONE: Record<SlotStatus, string> = {
  AVAILABLE: "border-success-line bg-success-soft text-success",
  HELD: "border-warning-line bg-warning-soft text-warning",
  BOOKED: "border-primary/30 bg-accent text-accent-foreground",
  UNAVAILABLE: "border-border bg-muted text-muted-foreground",
  CANCELLED: "border-danger-line bg-danger-soft text-danger",
  ON_LEAVE: "border-info-line bg-info-soft text-info",
};

interface DayViewProps {
  dateLabel: string;
  slots: SlotItem[];
  timelineBlocks: TimelineBlock[];
  metrics: DayMetrics | null;
  loading: boolean;
  onSlotSelect: (slot: SlotItem) => void;
}

function ListSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}

export default function DayView({ dateLabel, slots, timelineBlocks, metrics, loading, onSlotSelect }: DayViewProps) {
  const booked = slots.filter((s) => s.status === "BOOKED" || s.status === "HELD");
  const openWindows = timelineBlocks.filter((b) => b.type === "FREE");
  const bookedCount = metrics ? metrics.bookedCount + metrics.heldCount : 0;

  return (
    <div className="space-y-6">
      <StatStrip
        loading={loading && !metrics}
        items={[
          {
            label: "Booked",
            value: bookedCount,
            hint: metrics ? `${formatMinutesToHours(metrics.busyMinutes)} of consultations` : undefined,
          },
          {
            label: "Open time",
            value: metrics ? formatMinutesToHours(metrics.freeMinutes) : "0m",
            hint: metrics ? `${metrics.availableCount} open slots` : undefined,
          },
          {
            label: "Working hours",
            value: metrics ? formatMinutesToHours(metrics.totalWorkingMinutes) : "0m",
            hint: metrics ? `${metrics.totalSlots} slots in total` : undefined,
          },
          {
            label: "Day booked",
            value: `${metrics?.occupancyPercentage ?? 0}%`,
            hint: bookedCount === 0 ? "Nothing booked yet" : undefined,
          },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Booked visits</CardTitle>
          <CardDescription>{dateLabel}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <ListSkeleton />
          ) : booked.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No visits booked"
              description="Every slot in your working hours is still open for patients to book."
              className="py-6"
            />
          ) : (
            <ul className="divide-y border-y">
              {booked.map((slot) => {
                const patient = slot.appointment?.patient?.user;
                const held = slot.status === "HELD";
                return (
                  <li key={slot.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-sm font-semibold tabular-nums text-foreground">
                        {formatSlotTime(slot.startTime)} – {formatSlotTime(slot.endTime)}
                        <Badge variant={held ? "warning" : "success"}>{held ? "Held at checkout" : "Booked"}</Badge>
                      </p>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground">
                        {patient?.name || (held ? "Patient paying now" : "Patient")}
                        {patient?.phoneNo ? ` · ${patient.phoneNo}` : ""}
                      </p>
                    </div>
                    {slot.appointment && (
                      <Link
                        href={`/doctor/appointments/${slot.appointment.id}`}
                        className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
                      >
                        Open visit
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Open windows</CardTitle>
          <CardDescription>Stretches of time patients can still book.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <ListSkeleton />
          ) : openWindows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No open time on this day.</p>
          ) : (
            <ul className="divide-y border-y">
              {openWindows.map((block) => (
                <li key={block.startTime} className="flex items-center justify-between gap-3 py-3">
                  <span className="flex items-center gap-2 text-sm font-semibold tabular-nums text-foreground">
                    <Clock className="size-4 text-success" aria-hidden="true" />
                    {formatSlotTime(block.startTime)} – {formatSlotTime(block.endTime)}
                  </span>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {formatMinutesToHours(block.durationMinutes)} · {block.slotCount}{" "}
                    {block.slotCount === 1 ? "slot" : "slots"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Every slot</CardTitle>
          <CardDescription>Select an open or closed slot to close it for a break or open it again.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <ListSkeleton />
          ) : slots.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No slots on this day. Slots come from your weekly hours.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {slots.map((slot) => (
                <li key={slot.id}>
                  <button
                    type="button"
                    onClick={() => onSlotSelect(slot)}
                    aria-label={`${formatSlotTime(slot.startTime)}, ${SLOT_STATUS_LABEL[slot.status]}`}
                    className={cn(
                      "flex w-full flex-col items-center rounded-md border px-2 py-2 transition-[transform,background-color] duration-150 active:scale-[0.97]",
                      SLOT_TONE[slot.status],
                    )}
                  >
                    <span className="text-sm font-semibold tabular-nums text-foreground">{formatSlotTime(slot.startTime)}</span>
                    <span className="text-xs font-medium">{SLOT_STATUS_LABEL[slot.status]}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
