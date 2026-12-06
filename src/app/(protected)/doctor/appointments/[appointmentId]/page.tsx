'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useUserStore } from '@/store/userStore';
import type { AppointmentDetail } from '@/types/common';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toast';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, MessageCircle } from 'lucide-react';
import PageHeader from '@/components/general/PageHeader';
import DetailList from '@/components/general/DetailList';

import {
  DEFAULT_CLINIC_TIMEZONE,
  formatAppointmentDate,
  formatAppointmentTime,
  isLegacySlot,
} from '@/lib/dateUtils';

export default function DoctorAppointmentDetailPage() {
  const params = useParams();
  const router = useRouter();
  const doctorId = useUserStore((s) => s.doctorId);
  const { user } = useUserStore();
  const appointmentId = typeof params.appointmentId === 'string'
    ? params.appointmentId
    : Array.isArray(params.appointmentId)
      ? params.appointmentId[0]
      : '';

  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingChat, setStartingChat] = useState(false);
  const [statusValue, setStatusValue] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [cancellingAppt, setCancellingAppt] = useState<boolean>(false);

  // Only the statuses the API lets a doctor set; PENDING, EXPIRED and RESCHEDULED are system states.
  const statusOptions = ['CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'];

  useEffect(() => {
    const fetchAppointment = async () => {
      if (!doctorId) {
        setError('Doctor not identified');
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const res = await fetch(`/api/doctors/${doctorId}/appointments/${appointmentId}`);
        if (!res.ok) throw new Error('Failed to fetch appointment');
        const data: AppointmentDetail = await res.json();
        setAppointment(data);
        setStatusValue(String(data.status));
      } catch (e: any) {
        setError(e?.message || 'We could not load this appointment.');
      } finally {
        setLoading(false);
      }
    };
    fetchAppointment();
  }, [appointmentId, doctorId]);

  const applyChanges = async () => {
    if (!doctorId || !appointmentId) return;
    try {
      setSaving(true);
      const res = await fetch(`/api/doctors/${doctorId}/appointments/${appointmentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: statusValue }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Failed to update appointment');
      }

      const fresh = await fetch(`/api/doctors/${doctorId}/appointments/${appointmentId}`);
      if (fresh.ok) {
        const data: AppointmentDetail = await fresh.json();
        setAppointment(data);
        setStatusValue(String(data.status));
      }
      showToast.success('Status saved.');
    } catch (err: any) {
      showToast.error(err?.message || 'Could not update appointment.');
    } finally {
      setSaving(false);
    }
  };

  const isCancellable = appointment?.status === 'PENDING' || appointment?.status === 'CONFIRMED';

  const handleDirectCancel = async () => {
    if (!doctorId || !appointmentId || cancellingAppt) return;
    if (!confirm('Cancel this appointment? The patient is notified and refunded if they paid online.')) return;
    try {
      setCancellingAppt(true);
      const res = await fetch(`/api/doctors/${doctorId}/appointments/${appointmentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED' }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to cancel appointment');
      }
      showToast.success('Appointment cancelled. The patient has been notified.');
      setAppointment((prev) => prev ? { ...prev, status: 'CANCELLED' } : null);
      setStatusValue('CANCELLED');
    } catch (e: any) {
      showToast.error(e?.message || 'Failed to cancel appointment');
    } finally {
      setCancellingAppt(false);
    }
  };

  const startConversation = async () => {
    try {
      if (!user?.id) {
        showToast.warning('Please log in as a doctor to start a chat.');
        return;
      }
      const patientUserId = appointment?.patient?.user?.id;
      if (!patientUserId) {
        showToast.warning('Patient details are incomplete. Please try again.');
        return;
      }
      setStartingChat(true);
      const res = await fetch('/api/doctorpatientrelations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doctorsUserId: user.id,
          patientsUserId: patientUserId,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Failed to start conversation');
      }
      const data = await res.json();
      const relationId = data?.relation?.id;
      if (!relationId) throw new Error('Missing relation id from server');
      router.push(`/doctor/chat/${relationId}`);
    } catch (err: any) {
      showToast.error(err?.message || 'Could not start conversation. Please try again.');
    } finally {
      setStartingChat(false);
    }
  };

  const backLink = (
    <Button variant="ghost" size="sm" asChild className="-ml-3">
      <Link href="/doctor/appointments">
        <ArrowLeft aria-hidden="true" /> Back to Appointments
      </Link>
    </Button>
  );

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !appointment) {
    return (
      <div className="max-w-2xl">
        <PageHeader back={backLink} title="Appointment Details" />
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{error || 'This appointment could not be found. It may have been removed.'}</p>
        </div>
      </div>
    );
  }

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return 'default';
      case 'PENDING':
        return 'outline';
      case 'CANCELLED':
      case 'EXPIRED':
        return 'destructive';
      default:
        return 'secondary';
    }
  };

  const legacy = isLegacySlot(appointment.slot);
  const dateText = formatAppointmentDate(appointment.slot.startTime || appointment.slot.date, DEFAULT_CLINIC_TIMEZONE, { isLegacy: legacy });
  const startText = formatAppointmentTime(appointment.slot.startTime, DEFAULT_CLINIC_TIMEZONE, { includeTimezone: true, isLegacy: legacy });
  const endText = formatAppointmentTime(appointment.slot.endTime, DEFAULT_CLINIC_TIMEZONE, { includeTimezone: true, isLegacy: legacy });
  const patient = appointment.patient;
  const statusLabel = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        back={backLink}
        title={patient.user.name}
        description={`${dateText}, ${startText}`}
        actions={<Badge variant={getStatusBadgeVariant(appointment.status)}>{statusLabel(appointment.status)}</Badge>}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Appointment Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <DetailList
            items={[
              { label: 'Date', value: dateText },
              { label: 'Time', value: <span className="tabular-nums">{startText} to {endText}</span> },
              { label: 'Payment', value: appointment.paymentMethod === 'ONLINE' ? 'Paid Online' : 'Pay at Clinic (Offline)' },
              { label: 'Consultation Mode', value: appointment.isAppointmentOffline ? 'In-Clinic (Offline)' : 'Video / Online' },
              { label: 'Booked At', value: new Date(appointment.bookedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) },
              { label: 'Transaction ID', value: appointment.transactionId ? <span className="font-mono text-xs">{appointment.transactionId}</span> : null },
              { label: 'Notes', value: appointment.notes, wide: true },
            ]}
          />

          <fieldset className="space-y-3 border-t pt-5">
            <legend className="text-sm font-medium text-foreground">Update Appointment Status</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Appointment status">
              {statusOptions.map((option) => (
                <Button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={statusValue === option}
                  onClick={() => setStatusValue(option)}
                  variant={statusValue === option ? 'default' : 'outline'}
                  size="sm"
                >
                  {statusLabel(option)}
                </Button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap gap-2 border-t pt-5">
            <Button type="button" onClick={applyChanges} disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
            <Button type="button" variant="outline" onClick={startConversation} disabled={startingChat}>
              <MessageCircle aria-hidden="true" />
              {startingChat ? 'Opening chat...' : 'Start conversation with patient'}
            </Button>
            {isCancellable && (
              <Button type="button" onClick={handleDirectCancel} disabled={cancellingAppt} variant="destructive-outline" className="sm:ml-auto">
                {cancellingAppt ? 'Cancelling...' : 'Cancel Appointment'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Patient Information</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            items={[
              { label: 'Name', value: patient.user.name },
              { label: 'Age', value: patient.user.age ? `${patient.user.age} years` : null },
              { label: 'Gender', value: patient.user.gender ? statusLabel(String(patient.user.gender)) : null },
              { label: 'Phone', value: patient.user.phoneNo },
              { label: 'Email', value: patient.user.email },
              { label: 'Address', value: [patient.user.address, patient.user.city, patient.user.state].filter(Boolean).join(', ') },
              { label: 'Medical History', value: patient.medicalHistory, wide: true },
              { label: 'Allergies', value: patient.allergies, wide: true },
              { label: 'Current Medications', value: patient.currentMedications, wide: true },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}
