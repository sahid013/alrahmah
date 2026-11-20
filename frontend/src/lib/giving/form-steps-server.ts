import 'server-only';
import type Stripe from 'stripe';
import { adminClient } from '@/lib/supabase/server';
import { hourOf, type FormStepEvent } from './form-steps';

/** Saves one step (`form_steps`). Logs and carries on if it can't: it's counting only. */
export async function recordFormStep(
  e: FormStepEvent,
  { at = new Date(), livemode = true, ref }: { at?: Date; livemode?: boolean; ref?: string } = {},
) {
  const row = {
    hour: hourOf(at),
    step: e.step,
    cause: e.cause,
    utm_source: e.utmSource || null,
    utm_content: e.utmContent || null,
    frequency: e.frequency ?? null,
    gift_aid: e.giftAid ?? null,
    journey: e.journey || null,
    livemode,
    ...(ref && { ref }),
  };
  try {
    const db = adminClient().from('form_steps');
    // `ref` is unique: a Stripe retry of the same payment is ignored.
    const { error } = ref
      ? await db.upsert(row, { onConflict: 'ref', ignoreDuplicates: true })
      : await db.insert(row);
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error(
      '[giving] could not record form step',
      e.step,
      error instanceof Error ? error.message : error,
    );
  }
}

type Meta = Record<string, string>;
const FREQUENCIES = ['one-off', 'weekly', 'monthly', 'daily'] as const;

function fromMeta(m: Meta): FormStepEvent | null {
  if (!m.campaign_id) return null;
  return {
    step: 'paid',
    cause: m.campaign_id,
    utmSource: m.utm_source || undefined,
    utmContent: m.utm_content || undefined,
    frequency: FREQUENCIES.find((f) => f === m.frequency) ?? 'one-off',
    giftAid: m.gift_aid === 'yes',
    journey: m.journey_id || undefined,
  };
}

/**
 * The `paid` step a webhook event completes, with its `ref`, or null: the same moments as the
 * receipt (`receiptFor`): a one-off payment that's paid (Direct Debit once it clears), a daily
 * cause's or Jumu'ah giving's card saved, or the first weekly / monthly payment. Payments from
 * the account's other integrations carry no `campaign_id` and are ignored.
 */
export function paidStepOf(event: Stripe.Event): { step: FormStepEvent; ref: string } | null {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      const m = (s.metadata ?? {}) as Meta;
      const savesCard =
        s.mode === 'setup' && (m.giving_kind === 'daily' || m.giving_kind === 'jumuah');
      const paid = s.mode === 'payment' && s.payment_status === 'paid';
      if (!savesCard && !paid) return null;
      if (savesCard && event.type !== 'checkout.session.completed') return null;
      const step = fromMeta(m);
      return step && { step, ref: s.id };
    }
    case 'invoice.paid': {
      const inv = event.data.object;
      const m = (inv.parent?.subscription_details?.metadata ?? {}) as Meta;
      if (
        !inv.id ||
        inv.billing_reason !== 'subscription_create' ||
        m.giving_kind === 'daily' ||
        m.giving_kind === 'jumuah'
      )
        return null;
      const step = fromMeta(m);
      return step && { step, ref: inv.id };
    }
    default:
      return null;
  }
}

/** Records the `paid` step for a webhook event, if it completes one. Never throws. */
export async function recordPaidStep(event: Stripe.Event) {
  const found = paidStepOf(event);
  if (found)
    await recordFormStep(found.step, {
      at: new Date(event.created * 1000),
      livemode: event.livemode,
      ref: found.ref,
    });
}
