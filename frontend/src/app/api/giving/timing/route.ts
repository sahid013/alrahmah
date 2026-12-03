import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { loadDonations } from '@/lib/donations/repository';
import {
  DEVICES,
  MAX_TIMING_MS,
  TIMING_METRICS,
  TIMING_OUTCOMES,
  TIMING_PARTS,
} from '@/lib/giving/form-timing';
import { recordFormTiming } from '@/lib/giving/form-timing-server';
import { currentStripeMode } from '@/lib/giving/stripe-mode';

/**
 * POST from the donation form with one speed measurement (`lib/giving/form-timing.ts`): saves one
 * anonymous `form_timings` row. Same-site requests for an existing cause only; nothing about the
 * visitor (IP, cookies) is read or stored. Always answers 204: the form never waits on it.
 */
const ms = z.number().int().min(0).max(MAX_TIMING_MS);
const bodySchema = z.object({
  metric: z.enum(TIMING_METRICS),
  outcome: z.enum(TIMING_OUTCOMES),
  cause: z.string().min(1).max(100),
  device: z.enum(DEVICES),
  network: z
    .string()
    .regex(/^[a-z0-9-]{1,12}$/)
    .optional(),
  ms,
  parts: z.partialRecord(z.enum(TIMING_PARTS), ms),
});

export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return done;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return done;
  const { programs } = await loadDonations();
  if (!programs.some((p) => p.id === parsed.data.cause)) return done;
  await recordFormTiming(parsed.data, { livemode: (await currentStripeMode()) === 'live' });
  return done;
}
