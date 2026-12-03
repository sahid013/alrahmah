'use client';

import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
} from '@stripe/react-stripe-js/checkout';
import { motion } from 'motion/react';
import { loadStripe, type Appearance, type Stripe } from '@stripe/stripe-js';
import { useMemo, useRef, useState } from 'react';
import { HeartIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { paymentTimer } from '@/lib/giving/form-timing';
import type { DailyPlan } from '@/lib/giving/schedule';
import { amountWithFrequency, type DonationRequest } from '@/lib/giving/types';
import { cn } from '@/lib/utils/cn';
import { ErrorBox } from './fields';
import { PaymentLoading } from './payment-loading';

/** A finished payment step, for the Thank you step and the Purchase / Subscribe event. */
export interface PaidResult {
  sessionId: string;
  /** The donation's event_id (made by the server, shared with the Meta server event). */
  eventId: string;
  /** Set for daily causes (card saved, charges scheduled). */
  plan?: DailyPlan;
  /** The Payment Element's method type (card, apple_pay, bacs_debit, …). */
  method: string;
  /** The money was taken (or the card saved) now; false while Direct Debit is processing. */
  instant: boolean;
}

/**
 * Stripe.js, loaded only when a payment starts, with the publishable key the server sends with
 * the session (live or test, whichever mode the donation is in). Cached per key. Stripe's
 * developer assistant (the floating "stripe" button shown in test mode) is always off, so donors
 * never see it.
 */
const stripeByKey = new Map<string, Promise<Stripe | null>>();
function loadStripeFor(publishableKey: string) {
  let stripe = stripeByKey.get(publishableKey);
  if (!stripe) {
    stripe = loadStripe(publishableKey, { developerTools: { assistant: { enabled: false } } });
    stripeByKey.set(publishableKey, stripe);
  }
  return stripe;
}

/** Stripe's form, styled to match the dark donation page: square corners, brand colours, Poppins. */
const appearance: Appearance = {
  theme: 'night',
  variables: {
    colorPrimary: '#25a6de',
    colorBackground: '#1e1c4a',
    colorText: '#ffffff',
    colorTextSecondary: '#c3c2db',
    colorTextPlaceholder: '#9a98c3',
    colorDanger: '#fca5a5',
    fontFamily: 'Poppins, system-ui, sans-serif',
    fontSizeBase: '16px',
    borderRadius: '0px',
    spacingUnit: '4px',
  },
  rules: {
    '.Input': {
      border: '1px solid rgba(255,255,255,0.15)',
      boxShadow: 'none',
      padding: '12px 16px',
    },
    '.Input:focus': { borderColor: '#5cbce6', boxShadow: '0 0 0 2px #5cbce6' },
    '.Label': { fontWeight: '600', color: '#ffffff' },
    '.Tab': {
      border: '1px solid rgba(255,255,255,0.15)',
      boxShadow: 'none',
      backgroundColor: '#1e1c4a',
    },
    '.Tab:hover': { borderColor: 'rgba(255,255,255,0.3)' },
    '.Tab--selected': { borderColor: '#25a6de', boxShadow: '0 0 0 1px #25a6de' },
  },
};

/** Daily causes / Jumu'ah giving: schedule the charges for the saved card (idempotent). */
async function finaliseDaily(sessionId: string): Promise<DailyPlan> {
  const res = await fetch('/api/giving/finalise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  const data = (await res.json().catch(() => ({}))) as { plan?: DailyPlan; error?: string };
  if (!res.ok || !data.plan)
    throw new Error(data.error ?? 'Your card was saved, but the donations could not be scheduled.');
  return data.plan;
}

interface PaymentSession {
  clientSecret: string;
  publishableKey: string;
  eventId: string;
}

async function startSession(
  request: DonationRequest,
  captchaToken: string | null,
): Promise<PaymentSession> {
  const res = await fetch('/api/giving/session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(captchaToken && { 'x-turnstile-token': captchaToken }),
    },
    body: JSON.stringify(request),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<PaymentSession> & {
    error?: string;
  };
  if (!res.ok || !data.clientSecret || !data.publishableKey || !data.eventId)
    throw new Error(data.error ?? 'Could not start the payment.');
  return {
    clientSecret: data.clientSecret,
    publishableKey: data.publishableKey,
    eventId: data.eventId,
  };
}

/**
 * Creates a Stripe session for this exact donation and renders the Payment Element. Remount
 * (via `key`) whenever the donation changes so the amount always matches the session.
 */
export function StripePayment({
  request,
  unit,
  captchaToken,
  onRetry,
  onPaid,
  onShown,
}: {
  request: DonationRequest;
  /** Daily causes: "night" or "day" (for the button). */
  unit?: 'night' | 'day' | 'Friday';
  /** Turnstile token from `HumanCheck` (null when it isn't set up). */
  captchaToken: string | null;
  /** Starts again with a fresh check, when the session couldn't start. */
  onRetry: () => void;
  onPaid: (result: PaidResult) => void;
  /** Stripe's payment form has loaded (the step counter's `payment_shown`). */
  onShown?: () => void;
}) {
  // One session per mount; the promises are created once. If the session can't start, both
  // reject and Stripe's provider shows the error.
  const [{ stripe, clientSecret, eventId }] = useState(() => {
    // Speed (`lib/giving/form-timing.ts`): the CAPTCHA has passed; then the session.
    paymentTimer.mark('check');
    const session = startSession(request, captchaToken);
    session.then(
      () => paymentTimer.mark('session'),
      () => paymentTimer.stop('error'),
    );
    return {
      stripe: session.then((s) => loadStripeFor(s.publishableKey)),
      clientSecret: session.then((s) => s.clientSecret),
      eventId: session.then((s) => s.eventId),
    };
  });
  const options = useMemo(
    () => ({
      clientSecret,
      // Prefill the billing name, country (UK) and, with Gift Aid, the postcode from the Details
      // step. The email is already set on the session server-side (customer_email), so it is
      // not repeated. The house number alone isn't a billing address line, so it isn't passed.
      defaultValues: {
        billingAddress: {
          name: `${request.donor.firstName} ${request.donor.lastName}`,
          address: {
            country: request.donor.country ?? 'GB',
            ...(request.donor.postcode && { postal_code: request.donor.postcode }),
            ...(request.donor.city && { city: request.donor.city }),
          },
        },
      },
      elementsOptions: {
        appearance,
        fonts: [
          {
            cssSrc:
              'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap',
          },
        ],
      },
    }),
    [clientSecret, request],
  );

  return (
    <CheckoutElementsProvider stripe={stripe} options={options}>
      <PaymentForm
        request={request}
        unit={unit}
        eventId={eventId}
        onRetry={onRetry}
        onPaid={onPaid}
        onShown={onShown}
      />
    </CheckoutElementsProvider>
  );
}

function PaymentForm({
  request,
  unit,
  eventId,
  onRetry,
  onPaid,
  onShown,
}: {
  request: DonationRequest;
  unit?: 'night' | 'day' | 'Friday';
  /** Resolved before the form shows (it comes with the session). */
  eventId: Promise<string>;
  onRetry: () => void;
  onPaid: (result: PaidResult) => void;
  /** Stripe's payment form has loaded (the step counter's `payment_shown`). */
  onShown?: () => void;
}) {
  const state = useCheckoutElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Stripe's fields take a moment to draw after the session loads: keep the loader until then.
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const method = useRef('card');

  if (state.type === 'loading') return <PaymentLoading />;
  if (state.type === 'error' || loadError)
    return (
      <ErrorBox>
        {state.type === 'error' ? state.error.message : loadError}{' '}
        <button type="button" onClick={onRetry} className="underline hover:text-white">
          Try again
        </button>
      </ErrorBox>
    );

  const { checkout } = state;

  const pay = async () => {
    setBusy(true);
    setError(undefined);
    try {
      // Bank checks that need a redirect return to the session's return_url (/donate/complete).
      const result = await checkout.confirm({ redirect: 'if_required' });
      if (result.type === 'error') return setError(result.error.message);
      const { id, status } = result.session;
      const instant = status.type === 'complete' && status.paymentStatus !== 'unpaid';
      // Daily causes and Jumu'ah giving: the card is saved; schedule its charges.
      const savesCard = request.frequency === 'daily' || unit === 'Friday';
      const plan = savesCard ? await finaliseDaily(id) : undefined;
      onPaid({ sessionId: id, eventId: await eventId, plan, method: method.current, instant });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'The payment did not go through. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      {!ready && <PaymentLoading />}
      {/* Laid out (and drawing) invisibly behind the loader, then faded in. */}
      <motion.div
        initial={false}
        animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        transition={{ duration: 0.45, ease: [0.45, 0, 0.2, 1] }}
        aria-hidden={!ready}
        className={cn('space-y-6', !ready && 'pointer-events-none absolute inset-x-0 top-0')}
      >
        <PaymentElement
          options={{ layout: 'tabs' }}
          onReady={() => {
            setReady(true);
            onShown?.();
          }}
          onLoadError={() => {
            paymentTimer.stop('error');
            setLoadError('The payment options couldn’t load. Check your connection.');
          }}
          onChange={(e) => {
            method.current = e.value.type;
          }}
        />
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button
          type="button"
          size="lg"
          variant="secondary"
          className="w-full"
          loading={busy}
          disabled={!checkout.canConfirm}
          onClick={() => void pay()}
        >
          <HeartIcon className="size-4" />
          {busy
            ? 'Processing…'
            : `${request.frequency === 'daily' || unit === 'Friday' ? 'Confirm' : 'Donate'} ${amountWithFrequency(request.amount, request.frequency, unit)}`}
        </Button>
      </motion.div>
    </div>
  );
}
