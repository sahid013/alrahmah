/**
 * Donation form speed (marketing team, December 2026): how long real donors wait, measured on
 * their own phone or computer, saved anonymously in Supabase `form_timings` (like the step
 * counter, `form-steps.ts`). Two measurements:
 *
 *   page_load      the form's page: `ms` = until the form can be used (buttons respond), plus
 *                  ttfb (server answered), fcp (first thing on screen), lcp (main content drawn)
 *                  and load (everything downloaded), all from the start of the visit.
 *   payment_ready  details step → Next until Stripe's payment form is on screen: `ms`, split into
 *                  check (the background CAPTCHA), session (our server + Stripe start the payment)
 *                  and form (Stripe draws its card form). `outcome` says how it ended: shown,
 *                  error, back (donor went back first) or left (closed the page first).
 *
 * Each row also has the hour, cause, device (phone / tablet / computer, from the screen width)
 * and network (the browser's own estimate, e.g. "4g"; Chrome and Android only, empty on iPhones).
 * No names, emails, IP addresses, cookies or ids; nothing is stored on the device. Pure and
 * zod-free (runs in the browser).
 */
export const TIMING_METRICS = ['page_load', 'payment_ready'] as const;
export type TimingMetric = (typeof TIMING_METRICS)[number];
export const TIMING_OUTCOMES = ['shown', 'error', 'back', 'left'] as const;
export type TimingOutcome = (typeof TIMING_OUTCOMES)[number];
export const DEVICES = ['phone', 'tablet', 'computer'] as const;
export type Device = (typeof DEVICES)[number];
export const TIMING_PARTS = ['ttfb', 'fcp', 'lcp', 'load', 'check', 'session', 'form'] as const;
export type TimingPart = (typeof TIMING_PARTS)[number];

/** Longest time kept (5 minutes); anything longer is a tab left open, not a wait. */
export const MAX_TIMING_MS = 300_000;

/** The `/api/giving/timing` body (and, with `hour`, a `form_timings` row). */
export interface FormTiming {
  metric: TimingMetric;
  outcome: TimingOutcome;
  cause: string;
  device: Device;
  network?: string;
  ms: number;
  parts: Partial<Record<TimingPart, number>>;
}

/** Phone below 640px wide, tablet below 1024px, otherwise computer. */
export const deviceFor = (width: number): Device =>
  width < 640 ? 'phone' : width < 1024 ? 'tablet' : 'computer';

/** Whole milliseconds, or undefined when missing or out of range. */
export const cleanMs = (v: number | undefined) =>
  v === undefined || !Number.isFinite(v) || v < 0 || v > MAX_TIMING_MS ? undefined : Math.round(v);

function send(t: Omit<FormTiming, 'device' | 'network'>) {
  try {
    const ms = cleanMs(t.ms);
    if (ms === undefined) return;
    const parts = Object.fromEntries(
      Object.entries(t.parts).flatMap(([k, v]) => {
        const c = cleanMs(v);
        return c === undefined ? [] : [[k, c]];
      }),
    );
    const network = (navigator as Navigator & { connection?: { effectiveType?: string } })
      .connection?.effectiveType;
    const body: FormTiming = {
      ...t,
      ms,
      parts,
      device: deviceFor(window.innerWidth),
      ...(network && { network }),
    };
    void fetch('/api/giving/timing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(body),
    }).catch(() => {
      /* measuring only */
    });
  } catch {
    /* measuring only */
  }
}

let pageLoadSent = false;

/**
 * Call once when the donation form has become usable (its first effect). Sends `page_load` after
 * the page has finished loading. Skipped when the form was opened by an in-site link (the browser's
 * page timings would belong to the earlier page) or restored from the back/forward cache.
 */
export function measurePageLoad(cause: string) {
  try {
    if (pageLoadSent) return;
    pageLoadSent = true;
    const nav = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined;
    if (!nav || new URL(nav.name).pathname !== location.pathname) return;
    const usable = performance.now();
    let lcp: number | undefined;
    const observer =
      typeof PerformanceObserver !== 'undefined' &&
      PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')
        ? new PerformanceObserver((list) => {
            for (const e of list.getEntries()) lcp = e.startTime;
          })
        : undefined;
    observer?.observe({ type: 'largest-contentful-paint', buffered: true });
    const report = () => {
      observer?.disconnect();
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
      send({
        metric: 'page_load',
        outcome: 'shown',
        cause,
        ms: usable,
        parts: {
          ttfb: nav.responseStart,
          fcp,
          lcp,
          load: nav.loadEventEnd || undefined,
        },
      });
    };
    // A moment after the load event, so the main content's paint has been seen.
    const afterLoad = () => window.setTimeout(report, 1000);
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
  } catch {
    /* measuring only */
  }
}

/**
 * Details → Next until the payment form shows. `start` on Next, `mark('check')` when the CAPTCHA
 * has passed, `mark('session')` when the payment session has started, then `stop(outcome)` once:
 * 'shown' when Stripe's form is ready, or 'error' / 'back' / 'left'. Calls after `stop` do nothing.
 */
export function createPaymentTimer(now: () => number = () => performance.now()) {
  let run: {
    cause: string;
    start: number;
    marks: Partial<Record<'check' | 'session', number>>;
  } | null = null;
  const onHide = () => {
    if (document.visibilityState === 'hidden') timer.stop('left');
  };
  const timer = {
    start(cause: string) {
      run = { cause, start: now(), marks: {} };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHide);
    },
    mark(name: 'check' | 'session') {
      if (run && run.marks[name] === undefined) run.marks[name] = now();
    },
    get running() {
      return run !== null;
    },
    /** The timing to send, and stops; null when not running. */
    finish(outcome: TimingOutcome): Omit<FormTiming, 'device' | 'network'> | null {
      if (!run) return null;
      const { cause, start, marks } = run;
      run = null;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHide);
      const end = now();
      const check = marks.check ?? (outcome === 'shown' ? start : undefined);
      const session = marks.session;
      return {
        metric: 'payment_ready',
        outcome,
        cause,
        ms: end - start,
        parts: {
          ...(check !== undefined && { check: check - start }),
          ...(check !== undefined && session !== undefined && { session: session - check }),
          ...(session !== undefined && outcome === 'shown' && { form: end - session }),
        },
      };
    },
    stop(outcome: TimingOutcome) {
      const t = timer.finish(outcome);
      if (t) send(t);
    },
  };
  return timer;
}

/** The donation form's payment timer (one form per page). */
export const paymentTimer = createPaymentTimer();
