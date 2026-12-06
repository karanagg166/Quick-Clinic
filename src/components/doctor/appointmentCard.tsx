"use client";

import { useState } from "react";
import type { DoctorAppointment } from "@/types/doctor";
import Link from "next/link";
import StatusBadge from "@/components/general/StatusBadge";
import { Button } from "@/components/ui/button";
import { useUserStore } from "@/store/userStore";
import { showToast } from "@/lib/toast";
import { useClockTick } from "@/hooks/useClockTick";
import {
  DEFAULT_CLINIC_TIMEZONE,
  formatAppointmentDate,
  formatAppointmentTime,
  getAuthoritativeNow,
  isLegacySlot,
} from "@/lib/dateUtils";

export default function AppointmentCard({ appointment, onStatusUpdate }: { 
  appointment: DoctorAppointment;
  onStatusUpdate?: () => void;
}) {
  const doctorId = useUserStore((s) => s.doctorId);
  const [updating, setUpdating] = useState(false);

  const legacy = isLegacySlot({ startTime: appointment.appointmentTime });

  const dateText = (() => {
    if (!appointment.appointmentDate) return "N/A";
    const d = new Date(appointment.appointmentDate);
    return isNaN(d.getTime())
      ? appointment.appointmentDate
      : formatAppointmentDate(d, DEFAULT_CLINIC_TIMEZONE, { isLegacy: legacy });
  })();

  const timeText = (() => {
    const t = appointment.appointmentTime;
    if (!t) return "N/A";
    const asDate = new Date(t);
    return isNaN(asDate.getTime())
      ? t
      : formatAppointmentTime(asDate, DEFAULT_CLINIC_TIMEZONE, {
          includeTimezone: !legacy,
          isLegacy: legacy,
        });
  })();

  const isPending = appointment.status.toUpperCase() === 'PENDING';
  const isConfirmed = appointment.status.toUpperCase() === 'CONFIRMED';
  // The API only accepts COMPLETED / NO_SHOW once the visit has started; the tick
  // re-renders an open page so the buttons appear when the start time passes.
  useClockTick();
  const startMs = new Date(appointment.appointmentTime ?? "").getTime();
  const hasStarted = Number.isNaN(startMs) || startMs <= getAuthoritativeNow().getTime();
  const isTerminal = ['COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(appointment.status.toUpperCase());

  const handleStatusUpdate = async (newStatus: 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW') => {
    if (!doctorId || updating) return;

    try {
      setUpdating(true);
      const response = await fetch(
        `/api/doctors/${doctorId}/appointments/${appointment.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus }),
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to update appointment');
      }

      const statusLabels: Record<string, string> = {
        CONFIRMED: 'Appointment confirmed',
        CANCELLED: 'Appointment cancelled',
        COMPLETED: 'Appointment marked as completed',
        NO_SHOW: 'Appointment marked as no-show',
      };

      showToast.success(statusLabels[newStatus] || 'Status updated');

      // Call callback to refresh appointments list
      if (onStatusUpdate) {
        onStatusUpdate();
      } else {
        window.location.reload();
      }
    } catch (error: any) {
      showToast.error(error.message || 'Failed to update appointment');
    } finally {
      setUpdating(false);
    }
  };

  const age = Number(appointment.age);
  const details: Array<[string, string]> = [
    ["Date", dateText],
    ["Time", timeText],
    ...(appointment.city ? ([["City", appointment.city]] as Array<[string, string]>) : []),
    ...(Number.isFinite(age) && age > 0 ? ([["Age", String(age)]] as Array<[string, string]>) : []),
  ];

  const act = (status: "CONFIRMED" | "CANCELLED" | "COMPLETED" | "NO_SHOW") => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handleStatusUpdate(status);
  };

  return (
    <article
      className={`rounded-xl border bg-card p-5 transition-[border-color] duration-150 ${
        isPending ? "border-warning-line" : "hover:border-input"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-foreground">{appointment.patientName}</h3>
          {(appointment.gender || appointment.patientString) && (
            <p className="mt-0.5 truncate text-sm text-muted-foreground">
              {[appointment.gender && appointment.gender.charAt(0) + appointment.gender.slice(1).toLowerCase(), appointment.patientString]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <StatusBadge status={appointment.status.toLowerCase()} showIcon={true} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:flex sm:flex-wrap">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      {isPending && (
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
          <Button onClick={act("CONFIRMED")} disabled={updating} size="sm">
            {updating ? "Updating..." : "Confirm"}
          </Button>
          <Button onClick={act("CANCELLED")} disabled={updating} variant="destructive-outline" size="sm">
            {updating ? "Updating..." : "Reject"}
          </Button>
          <Button asChild variant="ghost" size="sm" className="ml-auto">
            <Link href={`/doctor/appointments/${appointment.id}`}>View Details</Link>
          </Button>
        </div>
      )}

      {isConfirmed && (
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
          {hasStarted && (
            <>
              <Button onClick={act("COMPLETED")} disabled={updating} size="sm">
                {updating ? "Updating..." : "Complete"}
              </Button>
              <Button onClick={act("NO_SHOW")} disabled={updating} variant="outline" size="sm">
                {updating ? "Updating..." : "No Show"}
              </Button>
            </>
          )}
          <Button onClick={act("CANCELLED")} disabled={updating} variant="destructive-outline" size="sm">
            {updating ? "Updating..." : "Cancel"}
          </Button>
          <Button asChild variant="ghost" size="sm" className="ml-auto">
            <Link href={`/doctor/appointments/${appointment.id}`}>View Details</Link>
          </Button>
        </div>
      )}

      {isTerminal && (
        <div className="mt-4 border-t pt-4">
          <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
            <Link href={`/doctor/appointments/${appointment.id}`}>View Details</Link>
          </Button>
        </div>
      )}
    </article>
  );
}
