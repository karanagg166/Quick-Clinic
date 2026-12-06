'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useUserStore } from '@/store/userStore';
import { processOnlinePayment, type CheckoutState } from '@/lib/processOnlinePayment';
import type { Slot } from '@/types/common';
import { Button } from '@/components/ui/button';
import { Label } from "@/components/ui/label";
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toast';
import {
  DEFAULT_CLINIC_TIMEZONE,
  formatAppointmentTime,
  formatCalendarDate,
  getAuthoritativeNow,
  getTodayInClinicTimezone,
  isLegacySlot,
} from '@/lib/dateUtils';

interface BookTimeSlotProps {
  doctorId: string;
}

export default function BookTimeSlot({ doctorId }: BookTimeSlotProps) {
  const router = useRouter();
  const user = useUserStore((state) => state.user);
  const userId = user?.id;
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  const [checkoutProgressText, setCheckoutProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPaymentOptions, setShowPaymentOptions] = useState(false);

  const isSlotBookable = (slot: Slot) => {
    if (slot.status !== 'AVAILABLE') return false;
    const today = getTodayInClinicTimezone();
    if (date === today) {
      const slotStart = new Date(slot.startTime);
      if (slotStart <= getAuthoritativeNow()) return false;
    }
    return true;
  };

  useEffect(() => {
    const timeout = window.setTimeout(() => setDate(getTodayInClinicTimezone()), 0);
    return () => window.clearTimeout(timeout);
  }, []);

  const clearIdempotencyKey = useCallback((slotId: string, method?: 'ONLINE' | 'OFFLINE') => {
    if (typeof window === 'undefined') return;
    if (method) {
      sessionStorage.removeItem(`checkout_idem_${userId || 'anon'}_${doctorId}_${slotId}_${method}`);
    } else {
      sessionStorage.removeItem(`checkout_idem_${userId || 'anon'}_${doctorId}_${slotId}_ONLINE`);
      sessionStorage.removeItem(`checkout_idem_${userId || 'anon'}_${doctorId}_${slotId}_OFFLINE`);
    }
    sessionStorage.removeItem(`checkout_active_${userId || 'anon'}_${doctorId}`);
  }, [doctorId, userId]);

  // Resume status checks across page refresh for any in-flight checkout
  useEffect(() => {
    if (!userId || !doctorId) return;
    const activeDataStr = sessionStorage.getItem(`checkout_active_${userId}_${doctorId}`);
    if (!activeDataStr) return;

    try {
      const activeData = JSON.parse(activeDataStr);
      if (!activeData?.checkoutId) return;

      const checkActive = async () => {
        try {
          const res = await fetch(`/api/checkout/${encodeURIComponent(activeData.checkoutId)}/status`, {
            credentials: 'include',
          });
          if (res.ok) {
            const data = await res.json();
            if (data.isConfirmed && data.appointment) {
              clearIdempotencyKey(activeData.slotId, activeData.paymentMethod);
              showToast.success('Appointment confirmed! Redirecting to dashboard...');
              router.push('/patient');
              return;
            }
            if (data.status === 'REFUNDED' || data.refundStatus === 'REFUNDED') {
              clearIdempotencyKey(activeData.slotId, activeData.paymentMethod);
              showToast.info('Your reservation expired. Payment has been refunded.');
              return;
            }
            if (data.status === 'REFUND_PENDING' || data.refundStatus === 'REFUND_PENDING') {
              showToast.warning('Reservation expired. A refund has been initiated and is pending.');
              return;
            }
            if (data.status === 'READY_FOR_PAYMENT') {
              // Restore active slot reservation state on refresh
              if (activeData.date) {
                setDate(activeData.date);
              }
              setSelectedSlot(activeData.slotId);
              setShowPaymentOptions(true);
              return;
            }
            if (data.status === 'UNRESOLVED') {
              showToast.info('Payment verification in progress for your slot reservation.');
              setSelectedSlot(activeData.slotId);
              return;
            }
            if (data.status === 'EXPIRED' || data.status === 'FAILED') {
              clearIdempotencyKey(activeData.slotId, activeData.paymentMethod);
            }
          }
        } catch {
          // ignore transient mount fetch error
        }
      };

      void checkActive();
    } catch {
      sessionStorage.removeItem(`checkout_active_${userId}_${doctorId}`);
    }
  }, [userId, doctorId, clearIdempotencyKey, router]);

  useEffect(() => {
    if (!doctorId || !date) return;
    // A slower response for a date the patient already moved away from must not replace
    // the slots shown for the date they picked now.
    const controller = new AbortController();
    const fetchSlots = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`/api/doctors/${doctorId}/slots?date=${date}`, {
          credentials: 'include',
          signal: controller.signal,
        });
        const payload = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(payload.error || 'Unable to load slots');
        setSlots(payload.slots || []);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Unable to load slots');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void fetchSlots();
    return () => controller.abort();
  }, [doctorId, date]);

  const formatTime = (dateString: string, slot?: Slot, includeTimezone = false) => {
    if (!dateString) return '';
    const legacy = isLegacySlot(slot);
    return formatAppointmentTime(dateString, DEFAULT_CLINIC_TIMEZONE, {
      includeTimezone,
      isLegacy: legacy,
    });
  };

  const getOrGenerateIdempotencyKey = useCallback((slotId: string, method: 'ONLINE' | 'OFFLINE') => {
    if (typeof window === 'undefined') return `ord_${userId || 'anon'}_${slotId}_${method}_${Date.now()}`;
    const storageKey = `checkout_idem_${userId || 'anon'}_${doctorId}_${slotId}_${method}`;
    let key = sessionStorage.getItem(storageKey);
    if (!key) {
      key = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `ord_${userId?.slice(-6) || 'usr'}_${slotId}_${method}_${Date.now()}`;
      sessionStorage.setItem(storageKey, key);
    }
    return key;
  }, [doctorId, userId]);

  const handleOfflineBooking = async (slotId: string) => {
    if (!userId) {
      showToast.warning('Please login to book an appointment');
      return;
    }

    try {
      setBooking(true);
      setCheckoutProgressText('Confirming clinic booking...');
      const idempotencyKey = getOrGenerateIdempotencyKey(slotId, 'OFFLINE');

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'INITIATE',
          doctorId,
          slotId,
          paymentMethod: 'OFFLINE',
          idempotencyKey,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 || payload.canRestart) {
          clearIdempotencyKey(slotId, 'OFFLINE');
        }
        throw new Error(payload.error || payload.message || 'Unable to confirm booking');
      }

      clearIdempotencyKey(slotId, 'OFFLINE');
      setSlots((previous) => previous.map((slot) => slot.id === slotId ? { ...slot, status: 'BOOKED' } : slot));
      setSelectedSlot(null);
      setShowPaymentOptions(false);
      showToast.success('Appointment confirmed! Redirecting to dashboard...');
      setTimeout(() => {
        router.push('/patient');
      }, 1000);
    } catch (cause) {
      showToast.error(cause instanceof Error ? cause.message : 'Unable to book this slot');
    } finally {
      setBooking(false);
      setCheckoutProgressText(null);
    }
  };

  const handleOnlinePayment = async (slotId: string) => {
    if (!userId) {
      showToast.warning('Please login to pay online');
      return;
    }

    try {
      setBooking(true);
      const idempotencyKey = getOrGenerateIdempotencyKey(slotId, 'ONLINE');

      const payment = await processOnlinePayment({
        doctorId,
        slotId,
        userId,
        idempotencyKey,
        userEmail: user?.email || undefined,
        userName: user?.name || undefined,
        userPhone: user?.phoneNo || undefined,
        onStateChange: (state: CheckoutState) => {
          switch (state) {
            case 'LOADING_SDK':
            case 'CREATING_ORDER':
              setCheckoutProgressText('Preparing payment...');
              break;
            case 'AWAITING_PAYMENT':
              setCheckoutProgressText('Awaiting payment...');
              break;
            case 'CONFIRMING':
              setCheckoutProgressText('Confirming booking...');
              break;
            default:
              setCheckoutProgressText(null);
              break;
          }
        },
      });

      if (payment.state === 'BOOKED' && payment.success && payment.appointmentId) {
        clearIdempotencyKey(slotId, 'ONLINE');
        setSlots((previous) => previous.map((slot) => slot.id === slotId ? { ...slot, status: 'BOOKED' } : slot));
        setSelectedSlot(null);
        setShowPaymentOptions(false);
        showToast.success('Payment successful and appointment confirmed! Redirecting to dashboard...');
        setTimeout(() => {
          router.push('/patient');
        }, 1000);
        return;
      }

      if (payment.state === 'REFUNDED') {
        clearIdempotencyKey(slotId, 'ONLINE');
        showToast.error(payment.error || 'The slot reservation expired. Your payment has been refunded.');
        return;
      }

      if (payment.state === 'REFUND_PENDING') {
        clearIdempotencyKey(slotId, 'ONLINE');
        showToast.error(payment.error || 'The slot reservation expired. A refund has been initiated and is pending.');
        return;
      }

      if (payment.state === 'PAYMENT_RECEIVED_BOOKING_PENDING') {
        if (payment.checkoutId) {
          sessionStorage.setItem(
            `checkout_active_${userId}_${doctorId}`,
            JSON.stringify({ checkoutId: payment.checkoutId, slotId, doctorId, paymentMethod: 'ONLINE', date })
          );
        }
        showToast.warning('Payment was received! Your booking confirmation is finalizing. Redirecting to dashboard...');
        setTimeout(() => {
          router.push('/patient');
        }, 2000);
        return;
      }

      if (payment.state === 'FAILED') {
        clearIdempotencyKey(slotId, 'ONLINE');
      }

      throw new Error(payment.error || 'Payment failed or was cancelled');
    } catch (cause) {
      showToast.error(cause instanceof Error ? cause.message : 'Online payment failed');
    } finally {
      setBooking(false);
      setCheckoutProgressText(null);
    }
  };

  const bookable = slots.filter(isSlotBookable);
  const selected = slots.find((slot) => slot.id === selectedSlot);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="date-picker">Select Date</Label>
        <Input
          id="date-picker"
          type="date"
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setSelectedSlot(null);
            setShowPaymentOptions(false);
          }}
          min={getTodayInClinicTimezone()}
          className="w-full"
        />
      </div>

      <div>
        <h3 className="text-sm font-medium text-foreground">
          Available Slots for{" "}
          {date &&
            formatCalendarDate(date, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
        </h3>

        {loading ? (
          <div className="mt-3 grid grid-cols-3 gap-2" aria-busy="true" aria-label="Loading slots">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : bookable.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No open slots on this day. Try another date; most doctors open slots a week ahead.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Open time slots">
            {bookable.map((slot) => {
              const active = selectedSlot === slot.id;
              return (
                <Button
                  key={slot.id}
                  onClick={() => {
                    setSelectedSlot(slot.id);
                    setShowPaymentOptions(false);
                  }}
                  disabled={booking}
                  variant={active ? "default" : "outline"}
                  aria-pressed={active}
                  className="tabular-nums"
                >
                  {formatTime(slot.startTime, slot)}
                </Button>
              );
            })}
          </div>
        )}
      </div>

      {selectedSlot && (
        <div className="space-y-4 rounded-lg border bg-muted/60 p-4">
          <div>
            <p className="text-sm text-muted-foreground">Selected Time</p>
            <p className="text-lg font-semibold tabular-nums text-foreground">
              {formatTime(selected?.startTime || "", selected, true)}
            </p>
            {checkoutProgressText && (
              <p className="mt-1 text-sm font-medium text-primary" role="status">
                {checkoutProgressText}
              </p>
            )}
          </div>
          {!showPaymentOptions ? (
            <Button onClick={() => setShowPaymentOptions(true)} size="lg" disabled={booking} className="w-full">
              Proceed to Book
            </Button>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">How would you like to pay?</p>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => void handleOnlinePayment(selectedSlot)} disabled={booking} size="lg">
                  {booking ? checkoutProgressText || "Booking..." : "Pay Online"}
                </Button>
                <Button onClick={() => void handleOfflineBooking(selectedSlot)} disabled={booking} size="lg" variant="outline">
                  {booking ? checkoutProgressText || "Booking..." : "Pay at Clinic"}
                </Button>
              </div>
              <Button onClick={() => setShowPaymentOptions(false)} disabled={booking} variant="ghost" size="sm" className="w-full">
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
          {error}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        When you continue to payment, the slot is held for you for up to 10 minutes.
      </p>
    </div>
  );
}
