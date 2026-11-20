import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { loadDonations } from '@/lib/donations/repository';
import { FORM_STEPS } from '@/lib/giving/form-steps';
import { recordFormStep } from '@/lib/giving/form-steps-server';
import { currentStripeMode } from '@/lib/giving/stripe-mode';
import { FREQUENCIES } from '@/lib/giving/types';
import { SOURCE_LIMITS } from '@/lib/giving/source-limits';

/**
 * POST from the donation form when a step is completed (`lib/giving/form-steps.ts`): saves one
 * anonymous `form_steps` row. `paid` comes only from the Stripe webhook, never from here. Same-site
 * requests for an existing cause only; nothing about the visitor (IP, cookies) is read or stored.
 * Always answers 204: the form never waits on it.
 */
const bodySchema = z.object({
  step: z.enum(FORM_STEPS).exclude(['paid']),
  cause: z.string().min(1).max(100),
  utmSource: z.string().max(SOURCE_LIMITS.utmSource).optional(),
  utmContent: z.string().max(SOURCE_LIMITS.utmContent).optional(),
  frequency: z.enum(FREQUENCIES).optional(),
  giftAid: z.boolean().optional(),
  journey: z.string().max(64).optional(),
});

export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return done;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return done;
  const { programs } = await loadDonations();
  if (!programs.some((p) => p.id === parsed.data.cause)) return done;
  await recordFormStep(parsed.data, { livemode: (await currentStripeMode()) === 'live' });
  return done;
}
