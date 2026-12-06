

'use client';
import { useState, useEffect } from 'react';
import { useUserStore } from '@/store/userStore';
import { useParams, useRouter } from 'next/navigation';
import type { AppointmentDetail } from '@/types/common';
import { showToast } from '@/lib/toast';

import Link from 'next/link';
import { AlertCircle, ArrowLeft, CalendarPlus, MessageCircle, Printer, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import PageHeader from '@/components/general/PageHeader';
import StatusBadge from '@/components/general/StatusBadge';
import DetailList from '@/components/general/DetailList';
import { doctorDisplayName, formatRupees, humanizeEnum } from "@/lib/utils";
import {
  DEFAULT_CLINIC_TIMEZONE,
  formatAppointmentDate,
  formatAppointmentTime,
  getAuthoritativeNow,
  isLegacySlot,
} from '@/lib/dateUtils';
import { buildCalendarEvent, downloadCalendarEvent } from '@/lib/calendarInvite';

export default function AppointmentPage() {
    const params = useParams();
    const appointmentId = typeof params.appointmentId === 'string' ? params.appointmentId : Array.isArray(params.appointmentId) ? params.appointmentId[0] : '';
    const patientId = useUserStore((s) => s.patientId);
    const { user } = useUserStore();
    const router = useRouter();

    const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [startingChat, setStartingChat] = useState<boolean>(false);
    const [cancelling, setCancelling] = useState<boolean>(false);

    useEffect(() => {
        const fetchAppointment = async () => {
            if (!patientId) {
                setError('We could not find your patient profile. Sign out and sign in again.');
                setLoading(false);
                return;
            }
            try {
                setLoading(true);
                setError(null);
                const res = await fetch(`/api/patients/${patientId}/appointments/${appointmentId}`);
                if (!res.ok) throw new Error('We could not load this appointment. Refresh the page to try again.');
                const data: AppointmentDetail = await res.json();
                setAppointment(data);
            } catch (e: any) {
                setError(e?.message || 'We could not load this appointment.');
            } finally {
                setLoading(false);
            }
        };
        fetchAppointment();
    }, [appointmentId, patientId]);

    const backLink = (
        <Button variant="ghost" size="sm" asChild className="-ml-3 print:hidden">
            <Link href="/patient/appointments">
                <ArrowLeft aria-hidden="true" /> Back to Appointments
            </Link>
        </Button>
    );

    if (loading) {
        return (
            <div className="space-y-6" aria-busy="true">
                <Skeleton className="h-8 w-64" />
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-40 w-full" />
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

    const canCancel = appointment?.status === 'PENDING' || appointment?.status === 'CONFIRMED';

    const handleCancelAppointment = async () => {
        if (!patientId || cancelling || !appointmentId) return;
        if (!confirm('Cancel this appointment? If you paid online, the fee is refunded to the same payment method.')) {
            return;
        }

        try {
            setCancelling(true);
            const res = await fetch(`/api/patients/${patientId}/appointments/${appointmentId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData?.error || 'Failed to cancel appointment');
            }

            const data = await res.json();
            showToast.success(
                data.refundProcessed
                    ? 'Appointment cancelled. Your refund is on its way to the original payment method.'
                    : 'Appointment cancelled.'
            );
            setAppointment((prev) => prev ? { ...prev, status: 'CANCELLED' } : null);
        } catch (e: any) {
            showToast.error(e?.message || 'Failed to cancel appointment');
        } finally {
            setCancelling(false);
        }
    };

    const startConversation = async () => {
        try {
            if (!user?.id) {
                showToast.warning('Please log in as a patient to start a chat.');
                return;
            }

            const doctorUserId = appointment?.doctor?.user?.id;
            if (!doctorUserId) {
                showToast.warning('Doctor details are incomplete. Please try again.');
                return;
            }

            setStartingChat(true);

            const res = await fetch('/api/doctorpatientrelations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    doctorsUserId: doctorUserId,
                    patientsUserId: user.id,
                }),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData?.error || 'Failed to start conversation');
            }

            const data = await res.json();
            const relationId = data?.relation?.id;

            if (!relationId) {
                throw new Error('Missing relation id from server');
            }

            router.push(`/patient/chat/${relationId}`);
        } catch (e: any) {
            showToast.error(e?.message || 'Could not start conversation. Please try again.');
        } finally {
            setStartingChat(false);
        }
    };

    const legacy = isLegacySlot(appointment.slot);
    const dateText = formatAppointmentDate(appointment.slot.startTime || appointment.slot.date, DEFAULT_CLINIC_TIMEZONE, { isLegacy: legacy });
    const startText = formatAppointmentTime(appointment.slot.startTime, DEFAULT_CLINIC_TIMEZONE, { includeTimezone: true, isLegacy: legacy });
    const endText = formatAppointmentTime(appointment.slot.endTime, DEFAULT_CLINIC_TIMEZONE, { includeTimezone: true, isLegacy: legacy });
    const doctor = appointment.doctor;
    const clinicAddress = [doctor.user.address, doctor.user.city, doctor.user.state].filter(Boolean).join(', ');
    const startsAt = new Date(appointment.slot.startTime);
    const canAddToCalendar = canCancel && !legacy && startsAt > getAuthoritativeNow();

    const addToCalendar = () => {
        try {
            const ics = buildCalendarEvent({
                uid: appointment.id,
                start: startsAt,
                end: new Date(appointment.slot.endTime),
                title: `Visit with ${doctorDisplayName(doctor.user.name)}`,
                description: `${humanizeEnum(doctor.specialty)} consultation booked on Quick Clinic.`,
                location: clinicAddress || undefined,
            });
            downloadCalendarEvent(`quick-clinic-visit-${appointment.id}.ics`, ics);
        } catch {
            showToast.error('We could not create a calendar file for this visit.');
        }
    };

    return (
        <div className="max-w-4xl space-y-6">
            <PageHeader
                back={backLink}
                title={doctorDisplayName(doctor.user.name)}
                description={`${dateText}, ${startText}`}
                actions={<StatusBadge status={appointment.status.toLowerCase()} />}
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
                    <div className="flex flex-wrap gap-2 border-t pt-5 print:hidden">
                        <Button type="button" onClick={startConversation} disabled={startingChat}>
                            <MessageCircle aria-hidden="true" />
                            {startingChat ? 'Opening chat...' : 'Start conversation with doctor'}
                        </Button>
                        {canAddToCalendar && (
                            <Button type="button" variant="outline" onClick={addToCalendar}>
                                <CalendarPlus aria-hidden="true" />
                                Add to calendar
                            </Button>
                        )}
                        {!canCancel && (
                            <Button asChild variant="outline">
                                <Link href={`/patient/doctor/${appointment.doctorId}`}>
                                    <RotateCcw aria-hidden="true" />
                                    Book again
                                </Link>
                            </Button>
                        )}
                        <Button type="button" variant="outline" onClick={() => window.print()}>
                            <Printer aria-hidden="true" />
                            Print summary
                        </Button>
                        {canCancel && (
                            <Button type="button" variant="destructive-outline" onClick={handleCancelAppointment} disabled={cancelling}>
                                {cancelling ? 'Cancelling...' : 'Cancel Appointment'}
                            </Button>
                        )}
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Doctor Information</CardTitle>
                </CardHeader>
                <CardContent>
                    <DetailList
                        items={[
                            { label: 'Name', value: doctorDisplayName(doctor.user.name) },
                            { label: 'Specialty', value: humanizeEnum(doctor.specialty) },
                            { label: 'Experience', value: `${doctor.experience} years` },
                            { label: 'Consultation fee', value: formatRupees(doctor.fees) },
                            { label: 'Qualifications', value: doctor.qualifications?.join(', ') },
                            { label: 'Email', value: doctor.user.email },
                            { label: 'Phone', value: doctor.user.phoneNo },
                            { label: 'Clinic address', value: clinicAddress, wide: true },
                        ]}
                    />
                </CardContent>
            </Card>
        </div>
    );
}
