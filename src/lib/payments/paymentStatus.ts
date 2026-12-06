// Server-side checkout status polling, used when verification is uncertain.

export type PolledPaymentState = 'BOOKED' | 'REFUNDED' | 'REFUND_PENDING' | 'FAILED';

export interface PolledPaymentStatus {
  state: PolledPaymentState;
  refundStatus?: 'REFUNDED' | 'REFUND_PENDING' | 'FAILED';
  status: { id?: string; appointment?: { id?: string } } & Record<string, unknown>;
}

type StatusPayload = Record<string, any>;

/** Maps one status response to a terminal state, or null while the outcome is still open. */
export function interpretPaymentStatus(data: StatusPayload | null | undefined): PolledPaymentStatus | null {
  if (!data?.ok) return null;
  const appt = data.appointment || (typeof data.status === 'object' && data.status?.appointment);
  const paymentStatusObj = data.paymentStatus || (typeof data.status === 'object' ? data.status : null);
  const statusStr = typeof data.status === 'string' ? data.status : paymentStatusObj?.status;
  const refundStatus =
    data.refundStatus ||
    paymentStatusObj?.refundStatus ||
    (statusStr === 'REFUNDED' ? 'REFUNDED' : statusStr === 'REFUND_PENDING' ? 'REFUND_PENDING' : null);

  // A canonical appointment record is required before declaring the booking done.
  if (appt && (appt.id || statusStr === 'CONFIRMED')) {
    return { state: 'BOOKED', status: paymentStatusObj || { ...data, appointment: appt } };
  }
  if (refundStatus === 'REFUNDED') {
    return { state: 'REFUNDED', refundStatus: 'REFUNDED', status: paymentStatusObj || data };
  }
  if (refundStatus === 'REFUND_PENDING') {
    return { state: 'REFUND_PENDING', refundStatus: 'REFUND_PENDING', status: paymentStatusObj || data };
  }
  if (refundStatus === 'FAILED') {
    return { state: 'FAILED', refundStatus: 'FAILED', status: paymentStatusObj || data };
  }
  if (statusStr === 'FAILED' || statusStr === 'EXPIRED') {
    return { state: 'FAILED', status: paymentStatusObj || data };
  }
  return null;
}

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/** Polls the checkout status endpoint (falling back to the legacy payment route) until terminal. */
export async function pollPaymentStatus(
  userId: string,
  checkoutIdOrOrderId: string,
  maxAttempts = IS_TEST ? 1 : 5,
  intervalMs = IS_TEST ? 10 : 2000,
): Promise<PolledPaymentStatus | null> {
  const id = encodeURIComponent(checkoutIdOrOrderId);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      let res = await fetch(`/api/checkout/${id}/status`, { credentials: 'include' });
      if (!res.ok) {
        res = await fetch(`/api/user/${userId}/payments/${id}/status`, { credentials: 'include' });
      }
      if (res.ok) {
        const result = interpretPaymentStatus(await res.json());
        if (result) return result;
      }
    } catch {
      // Transient network error: try again after the interval.
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
  return null;
}
