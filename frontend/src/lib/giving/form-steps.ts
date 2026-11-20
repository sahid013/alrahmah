/**
 * Donation form step counter (marketing team, November 2026): one row in Supabase `form_steps`
 * each time someone completes a step, to see where people drop off, by ad source. Anonymous by
 * design: the hour, the step, cause, UTM source and content, frequency, Gift Aid and `journey`
 * (the form's random attempt id, kept in memory only, never stored on the device). No names,
 * emails, IP addresses, cookies or donor ids. Pure and zod-free (used by the form in the browser).
 *
 *   amount_completed   step 1 → Next              browser → POST /api/giving/step
 *   details_completed  step 2 → Next              browser → POST /api/giving/step
 *   payment_shown      Stripe's payment form has loaded (after the CAPTCHA and the session)
 *   paid               the payment succeeded: the Stripe webhook (`paidStepOf`), like receipts
 */
export const FORM_STEPS = [
  'amount_completed',
  'details_completed',
  'payment_shown',
  'paid',
] as const;
export type FormStep = (typeof FORM_STEPS)[number];

/** The `/api/giving/step` body (and, with `hour`, a `form_steps` row). */
export interface FormStepEvent {
  step: FormStep;
  cause: string;
  utmSource?: string;
  utmContent?: string;
  frequency?: 'one-off' | 'weekly' | 'monthly' | 'daily';
  giftAid?: boolean;
  journey?: string;
}

/** Sends one step from the browser. Fire-and-forget: the form never waits on it. */
export function sendFormStep(event: FormStepEvent) {
  try {
    void fetch('/api/giving/step', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(event),
    }).catch(() => {
      /* counting only */
    });
  } catch {
    /* counting only */
  }
}

/** The hour a step happened in (ISO, UTC), so rows can't be lined up with a payment's time. */
export const hourOf = (date: Date) => {
  const d = new Date(date);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString();
};
