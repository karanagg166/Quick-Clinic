// Razorpay Checkout SDK loader and the subset of its browser API this app uses.

const RAZORPAY_CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

let sdkLoadPromise: Promise<boolean> | null = null;

/** Loads the Razorpay checkout script once and shares the pending load between callers. */
export function loadRazorpaySDK(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise<boolean>((resolve) => {
    let script = document.querySelector(`script[src="${RAZORPAY_CHECKOUT_SRC}"]`) as HTMLScriptElement | null;

    if (!script) {
      script = document.createElement('script');
      script.src = RAZORPAY_CHECKOUT_SRC;
      script.async = true;
      document.body.appendChild(script);
    }

    if (window.Razorpay) {
      resolve(true);
      return;
    }

    script.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
    script.addEventListener(
      'error',
      () => {
        sdkLoadPromise = null;
        resolve(false);
      },
      { once: true },
    );
  });

  return sdkLoadPromise;
}

export interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: { description?: string };
}

export interface RazorpayOptions {
  key: string;
  amount?: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: Record<string, string>;
  handler: (response: RazorpaySuccessResponse) => Promise<void>;
  modal: { ondismiss: () => void };
  theme: { color: string };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => {
      open: () => void;
      on: (event: 'payment.failed', callback: (response: RazorpayFailureResponse) => void) => void;
    };
  }
}
