// Online checkout: create the order, run Razorpay Checkout, then let the server confirm the booking.
import { loadRazorpaySDK, type RazorpayOptions, type RazorpaySuccessResponse } from '@/lib/payments/razorpay';
import { pollPaymentStatus } from '@/lib/payments/paymentStatus';

export { loadRazorpaySDK } from '@/lib/payments/razorpay';
export { pollPaymentStatus } from '@/lib/payments/paymentStatus';

export type CheckoutState =
  | 'IDLE'
  | 'LOADING_SDK'
  | 'CREATING_ORDER'
  | 'AWAITING_PAYMENT'
  | 'CONFIRMING'
  | 'BOOKED'
  | 'PAYMENT_RECEIVED_BOOKING_PENDING'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'FAILED';

export interface ProcessPaymentResult {
  success: boolean;
  state: CheckoutState;
  transactionId: string | null;
  checkoutId?: string | null;
  orderId?: string | null;
  appointmentId?: string;
  amount?: number;
  currency?: string;
  refundStatus?: 'REFUNDED' | 'REFUND_PENDING' | 'FAILED';
  error?: string;
  message?: string;
  paymentCaptured?: boolean;
}

export interface ProcessOnlinePaymentParams {
  doctorId: string;
  slotId: string;
  userId: string;
  idempotencyKey?: string;
  holdToken?: string;
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  onStateChange?: (state: CheckoutState, details?: Partial<ProcessPaymentResult>) => void;
}

interface GatewayOrder {
  checkoutId: string | null;
  orderId: string;
  keyId: string;
  amount?: number;
  currency: string;
}

const BRAND_COLOR = '#2f5d50';
let isCheckoutActive = false;

const failed = (error: string, extra: Partial<ProcessPaymentResult> = {}): ProcessPaymentResult => ({
  success: false,
  state: 'FAILED',
  transactionId: null,
  ...extra,
  error,
});

async function postJson(url: string, body: unknown): Promise<{ res: Response; data: any }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  return { res, data: await res.json().catch(() => ({})) };
}

/** Creates (or resumes) the gateway order. Returns the order or a terminal failure result. */
async function createGatewayOrder(
  params: ProcessOnlinePaymentParams,
  clientKey: string,
): Promise<GatewayOrder | ProcessPaymentResult> {
  const { doctorId, slotId, userId, holdToken } = params;
  let { res, data } = await postJson('/api/checkout', {
    action: 'INITIATE',
    doctorId,
    slotId,
    paymentMethod: 'ONLINE',
    idempotencyKey: clientKey,
  });

  if (!res.ok) {
    if (res.status !== 404 || !holdToken) {
      return failed(data.error || data.message || 'Failed to initialize payment order. Slot may no longer be available.');
    }
    ({ data } = await postJson(`/api/user/${userId}/payments/createOrder`, {
      doctorId,
      slotId,
      holdToken,
      idempotencyKey: clientKey,
    }));
  }

  const checkoutId: string | null = data.checkoutId || null;
  const orderId: string | null = data.orderId || data.order?.razorpayOrderId || null;

  if (data.ok === false) {
    if (data.status === 'PENDING_ORDER' || data.canRetry) {
      return {
        ...failed(data.message || 'Payment order initialization is in progress. Please retry in a moment.', { checkoutId }),
        state: 'CREATING_ORDER',
      };
    }
    if (data.status === 'EXPIRED' || data.canRestart) {
      return failed(data.error || 'Checkout reservation has expired. Please select a time slot to restart.', { checkoutId });
    }
    return failed(data.error || data.message || 'Unable to start checkout.', { checkoutId });
  }

  if (!orderId || !data.keyId) {
    return failed(data.message || data.error || 'Invalid gateway order response received.', { checkoutId });
  }

  return {
    checkoutId,
    orderId,
    keyId: data.keyId,
    amount: data.amount || data.order?.amount,
    currency: data.currency || data.order?.currency || 'INR',
  };
}

/** Asks the server to verify a submitted payment and maps its answer to a checkout result. */
async function confirmPayment(
  params: ProcessOnlinePaymentParams,
  order: GatewayOrder,
  response: RazorpaySuccessResponse,
): Promise<ProcessPaymentResult> {
  const paid = (state: CheckoutState, extra: Partial<ProcessPaymentResult> = {}): ProcessPaymentResult => ({
    success: state === 'BOOKED',
    state,
    transactionId: response.razorpay_payment_id,
    checkoutId: order.checkoutId,
    orderId: response.razorpay_order_id,
    amount: order.amount,
    currency: order.currency,
    paymentCaptured: true,
    ...extra,
  });
  const fromPoll = async (pendingError: string): Promise<ProcessPaymentResult> => {
    const polled = await pollPaymentStatus(params.userId, order.checkoutId || response.razorpay_order_id);
    if (polled?.state === 'BOOKED') {
      return paid('BOOKED', { appointmentId: polled.status.appointment?.id || polled.status.id });
    }
    if (polled?.state === 'REFUNDED') {
      return paid('REFUNDED', { refundStatus: 'REFUNDED', error: 'Reservation expired. Your payment has been refunded.' });
    }
    if (polled?.state === 'REFUND_PENDING') {
      return paid('REFUND_PENDING', {
        refundStatus: 'REFUND_PENDING',
        error: 'Reservation expired. A refund has been initiated and is pending.',
      });
    }
    return paid('PAYMENT_RECEIVED_BOOKING_PENDING', { error: pendingError });
  };

  try {
    let { res, data } = await postJson('/api/checkout', {
      action: 'VERIFY',
      checkoutId: order.checkoutId || undefined,
      orderId: response.razorpay_order_id,
      paymentId: response.razorpay_payment_id,
      signature: response.razorpay_signature,
    });
    if (!res.ok && res.status === 404) {
      ({ res, data } = await postJson(`/api/user/${params.userId}/payments/verifyOrder`, {
        orderId: response.razorpay_order_id,
        paymentId: response.razorpay_payment_id,
        signature: response.razorpay_signature,
      }));
    }

    if (res.ok && data.appointment) {
      return paid('BOOKED', {
        appointmentId: data.appointment.id,
        message: data.message || 'Appointment confirmed successfully',
      });
    }
    if (res.status === 202 || data.status === 'PENDING_CAPTURE') {
      return paid('PAYMENT_RECEIVED_BOOKING_PENDING', {
        paymentCaptured: false,
        message: data.message || 'Payment authorized. Awaiting capture confirmation.',
      });
    }
    if (res.status === 409) {
      const refundStatus = data.refundStatus;
      if (refundStatus === 'REFUNDED' || data.status === 'SLOT_UNAVAILABLE_REFUNDED') {
        return paid('REFUNDED', {
          refundStatus: 'REFUNDED',
          error: data.message || 'Reservation expired. Your payment has been refunded.',
        });
      }
      if (refundStatus === 'REFUND_PENDING') {
        return paid('REFUND_PENDING', {
          refundStatus: 'REFUND_PENDING',
          error: data.message || 'Reservation expired. A refund has been initiated and is pending.',
        });
      }
      return paid('FAILED', {
        paymentCaptured: refundStatus === 'FAILED',
        refundStatus: refundStatus === 'FAILED' ? 'FAILED' : undefined,
        error: data.message || data.error || 'The slot reservation conflict or expired. Please select a time slot again.',
      });
    }
    return fromPoll('Payment was captured but booking confirmation is pending. Please check dashboard.');
  } catch (networkError) {
    console.warn('[processOnlinePayment] Network error verifying order, polling status...', networkError);
    return fromPoll('Payment authorized but verification network failed. Confirmation is finalizing.');
  }
}

function contactPrefill({ userName, userEmail, userPhone }: ProcessOnlinePaymentParams) {
  const prefill: Record<string, string> = {};
  if (userName?.trim()) prefill.name = userName.trim();
  if (userEmail?.trim()) prefill.email = userEmail.trim();
  const phone = userPhone?.replace(/\D/g, '').slice(-10);
  if (phone?.length === 10) prefill.contact = phone;
  return Object.keys(prefill).length > 0 ? prefill : undefined;
}

export async function processOnlinePayment(params: ProcessOnlinePaymentParams): Promise<ProcessPaymentResult> {
  if (isCheckoutActive) {
    return failed('A checkout process is already active. Please finish or close the payment window.');
  }
  isCheckoutActive = true;

  const { doctorId, slotId, userId, idempotencyKey, onStateChange } = params;
  const updateState = (state: CheckoutState, details?: Partial<ProcessPaymentResult>) => onStateChange?.(state, details);

  let resolveResult!: (result: ProcessPaymentResult) => void;
  const result = new Promise<ProcessPaymentResult>((resolve) => {
    resolveResult = resolve;
  });
  let settled = false;
  const finish = (outcome: ProcessPaymentResult) => {
    if (settled) return;
    settled = true;
    isCheckoutActive = false;
    updateState(outcome.state, outcome);
    resolveResult(outcome);
  };

  let order: GatewayOrder | null = null;
  try {
    updateState('LOADING_SDK');
    const isLoaded = await loadRazorpaySDK();
    if (!isLoaded || !window.Razorpay) {
      finish(failed('Unable to load payment gateway. Please verify your internet connection and try again.'));
      return result;
    }

    updateState('CREATING_ORDER');
    const clientKey =
      idempotencyKey ||
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `ord_${userId.slice(-6)}_${slotId}_${Date.now()}`);
    const created = await createGatewayOrder(params, clientKey);
    if ('state' in created) {
      finish(created);
      return result;
    }
    order = created;
    const activeOrder = created;

    if (activeOrder.checkoutId) {
      sessionStorage.setItem(
        `checkout_active_${userId}_${doctorId}`,
        JSON.stringify({
          checkoutId: activeOrder.checkoutId,
          slotId,
          doctorId,
          paymentMethod: 'ONLINE',
          orderId: activeOrder.orderId,
        }),
      );
    }

    const orderDetails = {
      checkoutId: activeOrder.checkoutId,
      orderId: activeOrder.orderId,
      amount: activeOrder.amount,
      currency: activeOrder.currency,
    };
    updateState('AWAITING_PAYMENT', orderDetails);

    let paymentSubmitted = false;
    // Razorpay keeps the modal open after a failed attempt so the patient can retry, so a
    // failure is only final once the modal is closed without a successful payment.
    let lastFailure: string | null = null;

    const options: RazorpayOptions = {
      key: activeOrder.keyId,
      amount: activeOrder.amount,
      currency: activeOrder.currency,
      name: 'Quick Clinic',
      description: 'Medical Consultation Booking',
      order_id: activeOrder.orderId,
      prefill: contactPrefill(params),
      handler: async (response) => {
        paymentSubmitted = true;
        updateState('CONFIRMING', {
          ...orderDetails,
          transactionId: response.razorpay_payment_id,
          orderId: response.razorpay_order_id,
        });
        finish(await confirmPayment(params, activeOrder, response));
      },
      modal: {
        ondismiss: () => {
          if (paymentSubmitted) return;
          finish(failed(lastFailure || 'Payment was cancelled.', orderDetails));
        },
      },
      theme: { color: BRAND_COLOR },
    };

    const checkout = new window.Razorpay(options);
    checkout.on('payment.failed', (failure) => {
      lastFailure = failure?.error?.description || 'Payment was declined or failed.';
      updateState('AWAITING_PAYMENT', { ...orderDetails, error: lastFailure });
    });
    checkout.open();
  } catch (err: unknown) {
    console.error('[processOnlinePayment] Unexpected error:', err);
    finish(
      failed(err instanceof Error ? err.message : 'Unexpected payment error occurred', {
        checkoutId: order?.checkoutId ?? null,
        orderId: order?.orderId ?? null,
      }),
    );
  }
  return result;
}
