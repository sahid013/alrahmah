import {
  DEVICES,
  TIMING_METRICS,
  TIMING_OUTCOMES,
  TIMING_PARTS,
  type Device,
  type TimingMetric,
  type TimingOutcome,
  type TimingPart,
} from '@/lib/giving/form-timing';
import type { CsvColumn } from './csv';

/** One `form_timings` row as the dashboard shows and exports it (see `lib/giving/form-timing.ts`). */
export interface FormTimingRecord {
  /** ISO, the start of the hour. */
  hour: string;
  metric: TimingMetric;
  outcome: TimingOutcome;
  cause: string;
  device: Device;
  network?: string;
  ms: number;
  parts: Partial<Record<TimingPart, number>>;
  livemode: boolean;
}

export interface FormTimingRow {
  hour: string;
  metric: string;
  outcome: string;
  cause: string;
  device: string;
  network: string | null;
  ms: number;
  parts: Record<string, unknown> | null;
  livemode: boolean;
}
export const FORM_TIMING_COLUMNS =
  'hour, metric, outcome, cause, device, network, ms, parts, livemode';

export function rowToFormTiming(r: FormTimingRow): FormTimingRecord | null {
  const metric = TIMING_METRICS.find((m) => m === r.metric);
  const outcome = TIMING_OUTCOMES.find((o) => o === r.outcome);
  const device = DEVICES.find((d) => d === r.device);
  if (!metric || !outcome || !device) return null;
  const parts = Object.fromEntries(
    TIMING_PARTS.flatMap((p) => {
      const v = r.parts?.[p];
      return typeof v === 'number' ? [[p, v]] : [];
    }),
  );
  return {
    hour: r.hour,
    metric,
    outcome,
    cause: r.cause,
    device,
    ...(r.network && { network: r.network }),
    ms: r.ms,
    parts,
    livemode: r.livemode,
  };
}

/** The value below which `p` (0–1) of the sorted numbers fall (nearest rank). */
export function percentile(sorted: number[], p: number): number | undefined {
  if (!sorted.length) return undefined;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}

const median = (values: number[]) =>
  percentile(
    [...values].sort((a, b) => a - b),
    0.5,
  );

export interface SpeedSummary {
  metric: TimingMetric;
  device: Device;
  /** Measurements that finished (page loaded / payment form shown). */
  count: number;
  /** Half of donors waited this long or less. */
  median?: number;
  /** 3 in 4 donors waited this long or less (the usual "slow end" figure). */
  p75?: number;
  /** Median of each part (page_load: ttfb, fcp, lcp, load; payment_ready: check, session, form). */
  parts: Partial<Record<TimingPart, number>>;
  /** payment_ready only: how many gave up or hit an error before the payment form showed. */
  notShown: Partial<Record<Exclude<TimingOutcome, 'shown'>, number>>;
}

export const SPEED_PARTS: Record<TimingMetric, TimingPart[]> = {
  page_load: ['ttfb', 'fcp', 'lcp', 'load'],
  payment_ready: ['check', 'session', 'form'],
};

/** One summary per metric and device that has measurements, phones first. */
export function summariseSpeed(rows: FormTimingRecord[]): SpeedSummary[] {
  const out: SpeedSummary[] = [];
  for (const metric of TIMING_METRICS)
    for (const device of DEVICES) {
      const all = rows.filter((r) => r.metric === metric && r.device === device);
      if (!all.length) continue;
      const shown = all.filter((r) => r.outcome === 'shown');
      const times = shown.map((r) => r.ms).sort((a, b) => a - b);
      const notShown: SpeedSummary['notShown'] = {};
      for (const r of all)
        if (r.outcome !== 'shown') notShown[r.outcome] = (notShown[r.outcome] ?? 0) + 1;
      out.push({
        metric,
        device,
        count: shown.length,
        median: percentile(times, 0.5),
        p75: percentile(times, 0.75),
        parts: Object.fromEntries(
          SPEED_PARTS[metric].flatMap((p) => {
            const m = median(shown.flatMap((r) => r.parts[p] ?? []));
            return m === undefined ? [] : [[p, m]];
          }),
        ),
        notShown,
      });
    }
  return out;
}

/** "1.4 s" (one decimal), or "–". */
export const seconds = (ms: number | undefined) =>
  ms === undefined ? '–' : `${(ms / 1000).toFixed(1)} s`;

/** One row per measurement, times in milliseconds. */
export const formTimingColumns: CsvColumn<FormTimingRecord>[] = [
  { header: 'date', value: (r) => r.hour.slice(0, 10) },
  { header: 'hour', value: (r) => r.hour.slice(11, 13) },
  { header: 'measurement', value: (r) => r.metric },
  { header: 'outcome', value: (r) => r.outcome },
  { header: 'device', value: (r) => r.device },
  { header: 'network', value: (r) => r.network },
  { header: 'cause', value: (r) => r.cause },
  { header: 'ms', value: (r) => String(r.ms) },
  ...TIMING_PARTS.map((p): CsvColumn<FormTimingRecord> => ({
    header: `${p}_ms`,
    value: (r) => (r.parts[p] === undefined ? '' : String(r.parts[p])),
  })),
];
