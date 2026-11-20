import { FORM_STEPS, type FormStep } from '@/lib/giving/form-steps';
import type { CsvColumn } from './csv';

/** One `form_steps` row as the dashboard shows and exports it (see `lib/giving/form-steps.ts`). */
export interface FormStepRecord {
  /** ISO, the start of the hour. */
  hour: string;
  step: FormStep;
  cause: string;
  utmSource?: string;
  utmContent?: string;
  frequency?: string;
  giftAid?: boolean;
  journey?: string;
  livemode: boolean;
}

export interface FormStepRow {
  hour: string;
  step: string;
  cause: string;
  utm_source: string | null;
  utm_content: string | null;
  frequency: string | null;
  gift_aid: boolean | null;
  journey: string | null;
  livemode: boolean;
}
export const FORM_STEP_COLUMNS =
  'hour, step, cause, utm_source, utm_content, frequency, gift_aid, journey, livemode';

export function rowToFormStep(r: FormStepRow): FormStepRecord | null {
  const step = FORM_STEPS.find((s) => s === r.step);
  if (!step) return null;
  return {
    hour: r.hour,
    step,
    cause: r.cause,
    ...(r.utm_source && { utmSource: r.utm_source }),
    ...(r.utm_content && { utmContent: r.utm_content }),
    ...(r.frequency && { frequency: r.frequency }),
    ...(r.gift_aid !== null && { giftAid: r.gift_aid }),
    ...(r.journey && { journey: r.journey }),
    livemode: r.livemode,
  };
}

export const FORM_STEP_LABELS: Record<FormStep, string> = {
  amount_completed: 'Amount',
  details_completed: 'Details',
  payment_shown: 'Payment shown',
  paid: 'Paid',
};

/** "(none)" for visits without a utm_source. */
export const NO_SOURCE = '(none)';

export interface FunnelRow {
  source: string;
  counts: Record<FormStep, number>;
}

/** Steps completed per utm_source (most amount steps first), plus a total row last. */
export function funnelBySource(rows: FormStepRecord[]): FunnelRow[] {
  const empty = () => Object.fromEntries(FORM_STEPS.map((s) => [s, 0])) as Record<FormStep, number>;
  const bySource = new Map<string, Record<FormStep, number>>();
  const total = empty();
  for (const r of rows) {
    const source = r.utmSource || NO_SOURCE;
    const counts = bySource.get(source) ?? empty();
    counts[r.step] += 1;
    total[r.step] += 1;
    bySource.set(source, counts);
  }
  return [
    ...[...bySource]
      .map(([source, counts]) => ({ source, counts }))
      .sort((a, b) => b.counts.amount_completed - a.counts.amount_completed),
    { source: 'All', counts: total },
  ];
}

/** The weekly export the marketing team asked for: one row per step completed. */
export const formStepColumns: CsvColumn<FormStepRecord>[] = [
  { header: 'date', value: (r) => r.hour.slice(0, 10) },
  { header: 'hour', value: (r) => r.hour.slice(11, 13) },
  { header: 'step', value: (r) => r.step },
  { header: 'utm_source', value: (r) => r.utmSource },
  { header: 'utm_content', value: (r) => r.utmContent },
  { header: 'frequency', value: (r) => r.frequency },
  {
    header: 'gift_aid',
    value: (r) => (r.giftAid === undefined ? '' : r.giftAid ? 'yes' : 'no'),
  },
  { header: 'cause', value: (r) => r.cause },
  { header: 'session', value: (r) => r.journey },
];
