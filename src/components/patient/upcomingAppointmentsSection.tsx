'use client';
import React, { useEffect, useState } from 'react';
import { useUserStore } from '@/store/userStore';
import type { PatientAppointment } from '@/types/patient';
import AppointmentCard from '@/components/patient/appointmentCard';
import EmptyState from '@/components/general/EmptyState';
import { AlertCircle, CalendarDays } from 'lucide-react';
import { useRouter } from 'next/navigation';
import LoadingSpinner from '@/components/general/LoadingSpinner';

export default function UpcomingAppointmentsSection() {
  const { patientId } = useUserStore();
  const router = useRouter();
  const [appointments, setAppointments] = useState<Array<PatientAppointment>>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchAppointments = async () => {
      if (!patientId) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        const res = await fetch(`/api/patients/${patientId}/appointments`);
        if (!res.ok) throw new Error('Failed to fetch appointments');
        const data: PatientAppointment[] = await res.json();

        const now = new Date();
        const upcoming = data.filter((a) => {
          // appointmentDate is ISO string
          try {
            const d = new Date(a.appointmentDate);
            return d.getTime() > now.getTime();
          } catch {
            return false;
          }
        });

        // Sort ascending by date/time
        upcoming.sort((a, b) => new Date(a.appointmentDate).getTime() - new Date(b.appointmentDate).getTime());

        setAppointments(upcoming);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to fetch appointments');
        console.error(e);
      } finally {
        setLoading(false);
      }
    };

    fetchAppointments();
  }, [patientId]);

  return (
    <div className="space-y-4">
      {loading && (
        <div className="flex items-center justify-center py-10">
          <LoadingSpinner label="Loading your appointments" />
        </div>
      )}

      {error && !loading && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>We could not load your appointments. Refresh the page to try again.</p>
        </div>
      )}

      {!loading && !error && appointments.length === 0 && (
        <EmptyState
          icon={CalendarDays}
          title="No upcoming appointments"
          description="When you book a visit it will show up here, with the time and the doctor's clinic."
          actionLabel="Find a doctor"
          onAction={() => router.push('/patient/findDoctors')}
        />
      )}

      {!loading && !error && appointments.length > 0 && (
        <div className="space-y-3">
          {appointments.map((appointment) => (
            <AppointmentCard key={appointment.id} appointment={appointment} />
          ))}
        </div>
      )}
    </div>
  );
}
