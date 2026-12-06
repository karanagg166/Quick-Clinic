"use client";

import { useState } from "react";
import type { PatientAppointment } from "@/types/patient";
import Link from "next/link";
import { doctorDisplayName, formatRupees, humanizeEnum } from "@/lib/utils";
import StatusBadge from "@/components/general/StatusBadge";
import { Button } from "@/components/ui/button";
import { useUserStore } from "@/store/userStore";
import { showToast } from "@/lib/toast";
import {
  DEFAULT_CLINIC_TIMEZONE,
  formatAppointmentDate,
  formatAppointmentTime,
  isLegacySlot,
} from "@/lib/dateUtils";

export default function AppointmentCard({ 
  appointment,
  onCancel 
}: { 
  appointment: PatientAppointment;
  onCancel?: () => void;
}) {
  const patientId = useUserStore((s) => s.patientId);
  const [cancelling, setCancelling] = useState(false);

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

  const canCancel = appointment.status === 'PENDING' || appointment.status === 'CONFIRMED';

  const handleCancel = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!patientId || cancelling) return;

    if (!confirm('Cancel this appointment? If you paid online, the fee is refunded to the same payment method.')) {
      return;
    }

    try {
      setCancelling(true);
      const response = await fetch(
        `/api/patients/${patientId}/appointments/${appointment.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to cancel appointment');
      }

      const data = await response.json();
      
      showToast.success(
        data.refundProcessed 
          ? 'Appointment cancelled. Your refund is on its way to the original payment method.'
          : 'Appointment cancelled.'
      );

      // Call callback to refresh appointments list
      if (onCancel) {
        onCancel();
      } else {
        window.location.reload();
      }
    } catch (error: any) {
      showToast.error(error.message || 'Failed to cancel appointment');
    } finally {
      setCancelling(false);
    }
  };

  const details: Array<[string, string]> = [
    ['Date', dateText],
    ['Time', timeText],
    ...(appointment.city ? ([['City', appointment.city]] as Array<[string, string]>) : []),
    ['Fee', formatRupees(appointment.fees)],
  ];

  return (
    <article className="rounded-xl border bg-card p-5 transition-[border-color] duration-150 hover:border-input">
      <Link href={`/patient/appointments/${appointment.id}`} className="group block rounded-md">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-foreground underline-offset-4 group-hover:underline">
              {doctorDisplayName(appointment.doctorName)}
            </h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{humanizeEnum(appointment.specialty)}</p>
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
      </Link>

      <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
        <Button asChild variant="outline" size="sm">
          <Link href={`/patient/appointments/${appointment.id}`}>View Details</Link>
        </Button>
        {canCancel && (
          <Button onClick={handleCancel} disabled={cancelling} variant="destructive-outline" size="sm">
            {cancelling ? 'Cancelling...' : 'Cancel Appointment'}
          </Button>
        )}
      </div>
    </article>
  );
}
