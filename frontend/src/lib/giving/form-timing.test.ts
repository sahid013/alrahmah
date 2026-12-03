import { describe, expect, it } from 'vitest';
import {
  percentile,
  rowToFormTiming,
  summariseSpeed,
  type FormTimingRecord,
} from '@/lib/dashboard/form-timings';
import { cleanMs, createPaymentTimer, deviceFor } from './form-timing';

const clock = (times: number[]) => {
  let i = 0;
  return (): number => times[i++] ?? times[times.length - 1] ?? 0;
};

describe('payment timer', () => {
  it('splits Next → payment form into check, session and form', () => {
    const t = createPaymentTimer(clock([1000, 1400, 2600, 3500]));
    t.start('masjid-expansion');
    t.mark('check');
    t.mark('session');
    expect(t.finish('shown')).toEqual({
      metric: 'payment_ready',
      outcome: 'shown',
      cause: 'masjid-expansion',
      ms: 2500,
      parts: { check: 400, session: 1200, form: 900 },
    });
    expect(t.running).toBe(false);
  });

  it('records how far a donor got when they go back', () => {
    const t = createPaymentTimer(clock([0, 800, 5000]));
    t.start('fitrana');
    t.mark('check');
    expect(t.finish('back')).toMatchObject({ outcome: 'back', ms: 5000, parts: { check: 800 } });
  });

  it('only measures once', () => {
    const t = createPaymentTimer(clock([0, 100]));
    expect(t.finish('shown')).toBeNull();
    t.start('fitrana');
    expect(t.finish('error')).not.toBeNull();
    expect(t.finish('shown')).toBeNull();
  });
});

describe('timing helpers', () => {
  it('classes devices by screen width', () => {
    expect([deviceFor(390), deviceFor(800), deviceFor(1440)]).toEqual([
      'phone',
      'tablet',
      'computer',
    ]);
  });

  it('keeps whole milliseconds up to 5 minutes', () => {
    expect([cleanMs(1234.6), cleanMs(-1), cleanMs(400_000), cleanMs(NaN)]).toEqual([
      1235,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('speed summary', () => {
  const rec = (r: Partial<FormTimingRecord>): FormTimingRecord => ({
    hour: '2026-12-02T10:00:00.000Z',
    metric: 'payment_ready',
    outcome: 'shown',
    cause: 'masjid-expansion',
    device: 'phone',
    ms: 1000,
    parts: {},
    livemode: true,
    ...r,
  });

  it('nearest-rank percentiles', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2);
    expect(percentile([1, 2, 3, 4], 0.75)).toBe(3);
    expect(percentile([], 0.5)).toBeUndefined();
  });

  it('typical and slow-end waits per device, with the parts and drop-outs', () => {
    const rows = [
      rec({ ms: 2000, parts: { check: 300, session: 900, form: 800 } }),
      rec({ ms: 3000, parts: { check: 500, session: 1500, form: 1000 } }),
      rec({ ms: 4000, parts: { check: 700, session: 2000, form: 1300 } }),
      rec({ ms: 9000, outcome: 'left' }),
      rec({ metric: 'page_load', device: 'computer', ms: 900, parts: { ttfb: 200 } }),
    ];
    const [page, payment] = summariseSpeed(rows);
    expect(page).toMatchObject({ metric: 'page_load', device: 'computer', count: 1, median: 900 });
    expect(payment).toMatchObject({
      metric: 'payment_ready',
      device: 'phone',
      count: 3,
      median: 3000,
      p75: 4000,
      parts: { check: 500, session: 1500, form: 1000 },
      notShown: { left: 1 },
    });
  });

  it('reads rows and drops unknown values', () => {
    const row = {
      hour: '2026-12-02T10:00:00+00:00',
      metric: 'page_load',
      outcome: 'shown',
      cause: 'fitrana',
      device: 'phone',
      network: '4g',
      ms: 1200,
      parts: { ttfb: 300, junk: 5, lcp: 'x' },
      livemode: true,
    };
    expect(rowToFormTiming(row)).toMatchObject({ network: '4g', parts: { ttfb: 300 } });
    expect(rowToFormTiming({ ...row, metric: 'other' })).toBeNull();
  });
});
