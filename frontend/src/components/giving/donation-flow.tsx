'use client';

import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRightIcon, ChevronIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import type { DonationProgram } from '@/lib/donations/types';
import { nextPaymentDate } from '@/lib/giving/confirmation';
import { readSource } from '@/lib/giving/attribution';
import { sendFormStep } from '@/lib/giving/form-steps';
import { measurePageLoad, paymentTimer } from '@/lib/giving/form-timing';
import { paymentsMode, previewPay, referenceFromSession } from '@/lib/giving/payments';
import { nextFridayCharge, remainingCharges, type DailyPlan } from '@/lib/giving/schedule';
import {
  causeParam,
  completionEvent,
  donationParams,
  newId,
  paymentMethodParam,
  track,
} from '@/lib/giving/tracking';
import {
  REGULAR_PRESETS,
  amountSchema,
  amountWithFrequency,
  detailsSchema,
  fieldErrors,
  normalisePostcode,
  type DonationRequest,
  type Donor,
  givingUnit,
} from '@/lib/giving/types';
import { useMediaQuery } from '@/lib/hooks/use-media-query';
import { cn } from '@/lib/utils/cn';
import { AmountStep, amountFor, initialAmount, type AmountValue } from './amount-step';
import { DonatePanel } from './donate-panel';
import { DetailsStep } from './details-step';
import { HumanCheck } from './human-check';
import { PaymentStep } from './payment-step';
import { STEPS, Stepper } from './stepper';
import { StripePayment, type PaidResult } from './stripe-payment';
import { ThankYou } from './thank-you';

/** The URL's query doesn't change while the form is open. */
const noSubscribe = () => () => {};

const EMPTY_DONOR: Donor = {
  type: 'personal',
  firstName: '',
  lastName: '',
  email: '',
};

/**
 * One cause's donation page: Amount → Details → Payment → Thank you. The first
 * step is customised to the cause (`AmountStep`); the cause is chosen beforehand on /donate.
 * Step 3 shows Stripe's Payment Element when Stripe keys are configured (`paymentsMode`).
 * Dark theme; steps slide/fade with framer-motion (respects reduced motion).
 * Tag Manager events (`lib/giving/tracking.ts`) fire from the code that changes the step, since
 * every step is on the same URL.
 */
export function DonationFlow({
  program,
  canChangeCause = true,
}: {
  program: DonationProgram;
  /** False when this is the only cause on the website (no "Change cause" link). */
  canChangeCause?: boolean;
}) {
  const stripeMode = paymentsMode === 'stripe';
  const [step, setStep] = useState(0);
  /** +1 when moving forward, -1 when going back (drives the slide direction). */
  const [direction, setDirection] = useState(1);
  const [choice, setChoice] = useState<AmountValue>(() => initialAmount(program));
  const [donor, setDonor] = useState<Donor>(EMPTY_DONOR);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [giftAid, setGiftAid] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState<string>();
  const [reference, setReference] = useState<string>();
  /** When the payment went through (for the next payment date). */
  const [paidAt, setPaidAt] = useState<Date>();
  const [plan, setPlan] = useState<DailyPlan>();
  const formRef = useRef<HTMLDivElement>(null);
  /** One id per donation attempt: InitiateCheckout / AddPaymentInfo repeat with the same id. */
  const [attempt, setAttempt] = useState(newId);

  const giving = program.giving;
  const unit = givingUnit(giving);
  const amount = amountFor(program, choice);
  const request: DonationRequest = {
    campaignId: program.id,
    frequency: choice.frequency,
    amount,
    ...(giving.kind === 'per-person' && { people: choice.people }),
    donor: {
      type: donor.type,
      ...(donor.type === 'organisation' && { organisation: donor.organisation }),
      firstName: donor.firstName,
      lastName: donor.lastName,
      email: donor.email.trim(),
      ...(donor.phone?.trim() && { phone: donor.phone.trim() }),
      // The home address only goes with Gift Aid (house name or number, postcode, its town).
      ...(giftAid &&
        donor.type === 'personal' && {
          address: donor.address?.trim() ?? '',
          postcode: normalisePostcode(donor.postcode ?? ''),
          ...(donor.city && { city: donor.city }),
        }),
    },
    marketingConsent,
    giftAid: { declared: giftAid && donor.type === 'personal' },
    // Where the donor came from (UTM / referrer / landing page), read when the request is built.
    ...(typeof window !== 'undefined' && { source: readSource() }),
    journey: attempt,
  };

  /** One anonymous row for the step counter (`lib/giving/form-steps.ts`). */
  const countStep = (step: 'amount_completed' | 'details_completed' | 'payment_shown') => {
    // Read now: the arrival's tags may be captured after this render's request was built.
    const source = readSource();
    sendFormStep({
      step,
      cause: program.id,
      utmSource: source?.utmSource,
      utmContent: source?.utmContent,
      frequency: choice.frequency,
      ...(step !== 'amount_completed' && { giftAid: request.giftAid.declared }),
      journey: attempt,
    });
  };

  useEffect(() => {
    track(
      { event: 'ViewContent', event_id: `ViewContent-${attempt}`, cause: causeParam(program.id) },
      { once: true },
    );
    // Speed: the form is usable now (`lib/giving/form-timing.ts`).
    measurePageLoad(program.id);
    // Once per page load (a new attempt after "Give again" isn't a new page view).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program.id]);

  /** Browser event, plus its server copy for Meta with the same event_id (`/api/giving/event`). */
  const trackStep = (event: 'InitiateCheckout' | 'AddPaymentInfo') => {
    const eventId = `${event}-${attempt}`;
    track({
      event,
      event_id: eventId,
      ...donationParams(program.id, giving, choice.frequency, amount),
    });
    const { donor, ...donation } = request;
    const source = readSource();
    void fetch('/api/giving/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        event,
        eventId,
        donation: {
          campaignId: donation.campaignId,
          frequency: donation.frequency,
          amount: donation.amount,
          people: donation.people,
        },
        ...(event === 'AddPaymentInfo' && { donor }),
        source,
      }),
    }).catch(() => {
      /* tracking only: the form carries on regardless */
    });
  };

  const paid = ({ sessionId, eventId, plan, method, instant }: PaidResult) => {
    if (instant) {
      const event = completionEvent({
        sessionId,
        eventId,
        campaignId: program.id,
        giving,
        frequency: choice.frequency,
        amount,
        count: plan?.count,
        method: paymentMethodParam(method),
      });
      if (event) track(event, { once: true });
    }
    setPlan(plan);
    setReference(referenceFromSession(sessionId));
    setPaidAt(new Date());
    goTo(3);
  };

  const goTo = (next: number) => {
    navigated.current = true;
    // Left the payment step before Stripe's form showed (stops only a running timer).
    if (step === 2 && next < 2) paymentTimer.stop('back');
    setDirection(next >= step ? 1 : -1);
    setStep(next);
    setErrors({});
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** Once a step the donor navigated to has animated in, move focus to its heading. */
  const navigated = useRef(false);
  const focusHeading = () => {
    if (navigated.current) document.getElementById('step-title')?.focus({ preventScroll: true });
  };

  const clear = (keys: string[]) =>
    setErrors((e) =>
      Object.fromEntries(Object.entries(e).filter(([k]) => !keys.some((x) => k.endsWith(x)))),
    );

  const next = async () => {
    if (step === 0) {
      const r = amountSchema.safeParse(request);
      if (!r.success) return setErrors(fieldErrors(r.error));
      trackStep('InitiateCheckout');
      countStep('amount_completed');
      return goTo(1);
    }
    if (step === 1) {
      const r = detailsSchema.safeParse(request);
      if (!r.success) return setErrors(fieldErrors(r.error));
      trackStep('AddPaymentInfo');
      countStep('details_completed');
      // Without Stripe (preview) the step itself is all there is to show.
      if (!stripeMode) countStep('payment_shown');
      // Speed: Next → Stripe's payment form on screen.
      else paymentTimer.start(program.id);
      return goTo(2);
    }
    if (step === 2) {
      setBusy(true);
      setPayError(undefined);
      try {
        const { reference } = await previewPay();
        if (giving.kind === 'daily') {
          // Preview: show the plan the server would schedule.
          const charges = remainingCharges(giving);
          setPlan({
            amount,
            count: charges.length,
            firstCharge: charges[0]?.toISOString() ?? '',
            lastCharge: charges.at(-1)?.toISOString() ?? '',
          });
        }
        if (giving.kind === 'jumuah')
          setPlan({
            amount,
            count: 0,
            firstCharge: nextFridayCharge(giving).toISOString(),
            lastCharge: '',
            everyFriday: true,
          });
        setReference(reference);
        setPaidAt(new Date());
        goTo(3);
      } catch (e) {
        setPayError(
          e instanceof Error ? e.message : 'The payment did not go through. Please try again.',
        );
      } finally {
        setBusy(false);
      }
    }
  };

  const restart = () => {
    setReference(undefined);
    setPlan(undefined);
    setAttempt(newId());
    goTo(0);
  };

  /** "Make it monthly" on the thank-you screen: the form again, on Monthly with its preset. */
  const startMonthly = () => {
    setChoice((c) => ({
      ...c,
      frequency: 'monthly',
      amountText: String(REGULAR_PRESETS.monthly.preselected),
    }));
    restart();
  };

  // Arriving with ?frequency=monthly (the return page's "Make it monthly" link): start on Monthly.
  // Read after hydration (the page is static), applied once while rendering.
  const linkedMonthly = useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(window.location.search).get('frequency') === 'monthly',
    () => false,
  );
  const [linkApplied, setLinkApplied] = useState(false);
  if (linkedMonthly && !linkApplied && giving.kind === 'regular') {
    setLinkApplied(true);
    setChoice((c) => ({
      ...c,
      frequency: 'monthly',
      amountText: String(REGULAR_PRESETS.monthly.preselected),
    }));
  }

  const nextLabel =
    step === 2
      ? busy
        ? 'Processing…'
        : `Complete test donation ${Number.isFinite(amount) ? amountWithFrequency(amount, choice.frequency, unit) : ''}`
      : 'Next';
  // With Stripe, the Payment Element has its own Donate button.
  const showSubmit = !(step === 2 && stripeMode);
  // Phones (below `sm`): Back / Next stick to the bottom of the screen, and Next works only once
  // the step's required fields are filled (marketing team, November 2026). Larger screens keep
  // Next always on, showing what's missing when pressed.
  const phone = useMediaQuery('(max-width: 639.98px)');
  const stepComplete =
    step === 0
      ? amountSchema.safeParse(request).success
      : step === 1
        ? detailsSchema.safeParse(request).success
        : true;
  const waiting = phone && !stepComplete && !busy;

  const slide = {
    initial: { opacity: 0, x: 32 * direction },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -32 * direction },
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid bg-primary-950 lg:grid-cols-[5fr_7fr]">
        <DonatePanel />
        <div ref={formRef} className="scroll-mt-24 [color-scheme:dark] lg:scroll-mt-40">
          <Container className="max-w-3xl py-10 lg:px-16 lg:py-20">
            <Stepper current={step} onSelect={goTo} />
            <form
              noValidate
              className="mt-6 overflow-x-clip sm:mt-12"
              onSubmit={(e) => {
                e.preventDefault();
                void next();
              }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={step} {...slide} onAnimationComplete={focusHeading}>
                  {step === 0 && (
                    <AmountStep
                      program={program}
                      canChangeCause={canChangeCause}
                      value={choice}
                      amount={amount}
                      errors={errors}
                      onChange={(patch) => {
                        setChoice((c) => ({ ...c, ...patch }));
                        clear(Object.keys(patch).map((k) => (k === 'amountText' ? 'amount' : k)));
                      }}
                    />
                  )}
                  {step === 1 && (
                    <DetailsStep
                      donor={donor}
                      marketingConsent={marketingConsent}
                      giftAid={giftAid}
                      amount={amount}
                      errors={errors}
                      onDonor={(patch) => {
                        setDonor((d) => ({ ...d, ...patch }));
                        clear(Object.keys(patch).map((k) => `donor.${k}`));
                      }}
                      onConsent={setMarketingConsent}
                      onGiftAid={(declared) => {
                        setGiftAid(declared);
                        clear(['giftAid.declared']);
                      }}
                    />
                  )}
                  {step === 2 && (
                    <PaymentStep request={request} program={program} error={payError}>
                      {stripeMode ? (
                        <HumanCheck key={JSON.stringify(request)}>
                          {(captchaToken, retry) => (
                            <StripePayment
                              request={request}
                              unit={unit}
                              captchaToken={captchaToken}
                              onRetry={retry}
                              onPaid={paid}
                              onShown={() => {
                                countStep('payment_shown');
                                paymentTimer.stop('shown');
                              }}
                            />
                          )}
                        </HumanCheck>
                      ) : (
                        <p className="border border-dashed border-white/20 bg-white/5 p-6 text-primary-100">
                          <strong className="text-secondary-300">Preview:</strong> online card
                          payments are being set up. Completing this step now takes no payment.
                        </p>
                      )}
                    </PaymentStep>
                  )}
                  {step === 3 && reference && (
                    <ThankYou
                      confirmation={{
                        firstName: request.donor.firstName,
                        email: request.donor.email,
                        amount: plan?.amount ?? amount,
                        frequency: choice.frequency,
                        people: request.people,
                        reference,
                        plan,
                        giftAid: request.giftAid.declared,
                        // Cards saved for later (daily, Jumu'ah) show their first payment instead.
                        nextPayment:
                          !plan && paidAt ? nextPaymentDate(choice.frequency, paidAt) : undefined,
                      }}
                      program={program}
                      makeMonthly={{ onClick: startMonthly }}
                      canChangeCause={canChangeCause}
                      onAgain={restart}
                    />
                  )}
                </motion.div>
              </AnimatePresence>

              {step < STEPS.length - 1 && (
                <div
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-4',
                    // Amount step on phones: half the gap (client request, November 2026).
                    step === 0 ? 'mt-7 sm:mt-14' : 'mt-14',
                    showSubmit &&
                      'max-sm:sticky max-sm:bottom-0 max-sm:z-30 max-sm:-mx-4 max-sm:gap-y-2 max-sm:border-t max-sm:border-white/10 max-sm:bg-primary-950 max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]',
                  )}
                >
                  {waiting && (
                    <p className="w-full text-sm text-primary-200" aria-live="polite">
                      {step === 0
                        ? 'Choose an amount to continue.'
                        : 'Fill in the fields marked * to continue.'}
                    </p>
                  )}
                  {step > 0 ? (
                    <button
                      type="button"
                      onClick={() => goTo(step - 1)}
                      className="inline-flex items-center gap-2 font-label font-bold tracking-[0.12em] text-secondary-300 uppercase transition-colors hover:text-white"
                    >
                      <ChevronIcon direction="left" className="size-4" />
                      Back
                    </button>
                  ) : (
                    <span className="max-sm:hidden" />
                  )}
                  {showSubmit && (
                    <Button
                      type="submit"
                      size="lg"
                      variant="secondary"
                      loading={busy}
                      disabled={waiting}
                      className="max-sm:flex-1"
                    >
                      {nextLabel}
                      {step < 2 && <ArrowRightIcon className="size-4" />}
                    </Button>
                  )}
                </div>
              )}
            </form>
          </Container>
        </div>
      </div>
    </MotionConfig>
  );
}
