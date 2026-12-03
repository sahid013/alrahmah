import 'server-only';
import { adminClient } from '@/lib/supabase/server';
import { hourOf } from './form-steps';
import type { FormTiming } from './form-timing';

/** Saves one timing (`form_timings`). Logs and carries on if it can't: it's measuring only. */
export async function recordFormTiming(
  t: FormTiming,
  { at = new Date(), livemode = true }: { at?: Date; livemode?: boolean } = {},
) {
  try {
    const { error } = await adminClient()
      .from('form_timings')
      .insert({
        hour: hourOf(at),
        metric: t.metric,
        outcome: t.outcome,
        cause: t.cause,
        device: t.device,
        network: t.network || null,
        ms: t.ms,
        parts: t.parts,
        livemode,
      });
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error(
      '[giving] could not record form timing',
      t.metric,
      error instanceof Error ? error.message : error,
    );
  }
}
