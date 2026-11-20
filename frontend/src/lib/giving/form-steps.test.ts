import type Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';
import { formStepColumns, funnelBySource, type FormStepRecord } from '@/lib/dashboard/form-steps';
import { toCsv } from '@/lib/dashboard/csv';
import { hourOf } from './form-steps';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ adminClient: () => ({}) }));
const { paidStepOf } = await import('./form-steps-server');

const meta = {
  campaign_id: 'masjid-expansion',
  frequency: 'one-off',
  gift_aid: 'yes',
  utm_source: 'fb',
  utm_content: 'video1',
  journey_id: 'j-1',
  donor_email: 'aisha@example.com',
};
const event = (type: string, object: unknown) =>
  ({ type, livemode: true, created: 1793000000, data: { object } }) as unknown as Stripe.Event;

describe('paidStepOf', () => {
  it('counts a paid one-off gift once, keyed by its session, with no personal details', () => {
    const found = paidStepOf(
      event('checkout.session.completed', {
        id: 'cs_1',
        mode: 'payment',
        payment_status: 'paid',
        metadata: meta,
      }),
    );
    expect(found).toEqual({
      ref: 'cs_1',
      step: {
        step: 'paid',
        cause: 'masjid-expansion',
        utmSource: 'fb',
        utmContent: 'video1',
        frequency: 'one-off',
        giftAid: true,
        journey: 'j-1',
      },
    });
    expect(JSON.stringify(found)).not.toContain('aisha');
  });

  it('waits for Direct Debit, and counts only the first weekly / monthly payment', () => {
    const unpaid = { id: 'cs_2', mode: 'payment', payment_status: 'unpaid', metadata: meta };
    expect(paidStepOf(event('checkout.session.completed', unpaid))).toBeNull();
    const invoice = (billing_reason: string) =>
      event('invoice.paid', {
        id: 'in_1',
        billing_reason,
        parent: { subscription_details: { metadata: { ...meta, frequency: 'monthly' } } },
      });
    expect(paidStepOf(invoice('subscription_create'))?.step.frequency).toBe('monthly');
    expect(paidStepOf(invoice('subscription_cycle'))).toBeNull();
  });

  it("ignores the Stripe account's other payments", () => {
    const other = { id: 'cs_3', mode: 'payment', payment_status: 'paid', metadata: {} };
    expect(paidStepOf(event('checkout.session.completed', other))).toBeNull();
  });
});

describe('form step reports', () => {
  const row = (step: FormStepRecord['step'], utmSource?: string): FormStepRecord => ({
    hour: '2026-11-20T14:00:00.000Z',
    step,
    cause: 'masjid-expansion',
    ...(utmSource && { utmSource }),
    frequency: 'one-off',
    livemode: true,
  });

  it('counts each step by utm_source, with a total row', () => {
    const funnel = funnelBySource([
      row('amount_completed', 'fb'),
      row('amount_completed', 'fb'),
      row('paid', 'fb'),
      row('amount_completed'),
    ]);
    expect(funnel.map((f) => [f.source, f.counts.amount_completed, f.counts.paid])).toEqual([
      ['fb', 2, 1],
      ['(none)', 1, 0],
      ['All', 3, 1],
    ]);
  });

  it('exports date, hour and the step fields, nothing personal', () => {
    expect(toCsv([row('details_completed', 'ig')], formStepColumns)).toBe(
      'date,hour,step,utm_source,utm_content,frequency,gift_aid,cause,session\r\n' +
        '2026-11-20,14,details_completed,ig,,one-off,,masjid-expansion,',
    );
  });

  it('keeps only the hour', () => {
    expect(hourOf(new Date('2026-11-20T14:37:12Z'))).toBe('2026-11-20T14:00:00.000Z');
  });
});
