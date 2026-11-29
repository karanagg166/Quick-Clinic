'use client';
import React, { useState, useEffect } from 'react';
import { DoctorAppointment } from '@/types/doctor';
import AppointmentCard from '@/components/doctor/appointmentCard';
import EmptyState from '@/components/general/EmptyState';
import { AlertCircle, CalendarDays } from 'lucide-react';
import LoadingSpinner from '@/components/general/LoadingSpinner';
import { getTodayInClinicTimezone } from '@/lib/dateUtils';

export default function TodaysAppointmentSection({ doctorId }: { doctorId: string }) {
  const [appointments, setAppointments] = useState<Array<DoctorAppointment>>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchAppointments = async () => {
      if (!doctorId) return;

      try {
        setLoading(true);
        setError(null);

        // Build "today" range in authoritative clinic timezone (Asia/Kolkata)
        const yyyyMmDd = getTodayInClinicTimezone();
        const startTime = '00:00:00';
        const endTime = '23:59:59';

        const response = await fetch(
          `/api/doctors/${doctorId}/appointments?startDate=${yyyyMmDd}&startTime=${startTime}&endDate=${yyyyMmDd}&endTime=${endTime}`
        );

        if (!response.ok) {
          throw new Error('Failed to fetch appointments');
        }

        const data = await response.json();
        // API returns an array directly, not wrapped in { appointments }
        setAppointments(Array.isArray(data) ? data : []);
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to fetch appointments');
        console.error('Error fetching appointments:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAppointments();
  }, [doctorId]);

  return (
    <div className="space-y-4">
      {loading && (
        <div className="flex items-center justify-center py-10">
          <LoadingSpinner label="Loading today's appointments" />
        </div>
      )}

      {error && !loading && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>We could not load today&apos;s appointments. Refresh the page to try again.</p>
        </div>
      )}

      {!loading && !error && appointments.length === 0 && (
        <EmptyState
          icon={CalendarDays}
          title="No appointments today"
          description="Nobody is booked for today yet. New bookings appear here as soon as patients make them."
        />
      )}

      {/* Appointments List */}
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