import { z } from 'zod';
import { SOURCE_LIMITS } from './source-limits';
import { COUNTRY_CODES } from './countries';

/**
 * Public donation form contract. The browser sends a `DonationRequest` to the backend, which
 * creates the Stripe PaymentIntent (one-off) or Subscription (weekly/monthly) for the campaign's
 * Stripe product and returns a client secret for the on-page Stripe Payment Element.
 */
/** The choices on a `regular` cause's form (e.g. Masjid Expansion). */
export const REGULAR_FREQUENCIES = ['one-off', 'weekly', 'monthly'] as const;
/** `daily`: one payment on each night/day of a daily cause (see `lib/giving/schedule.ts`). */
export const FREQUENCIES = [...REGULAR_FREQUENCIES, 'daily'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const FREQUENCY_LABELS: Record<Frequency, string> = {
  'one-off': 'One-off',
  weekly: 'Weekly',
  monthly: 'Monthly',
  daily: 'Daily',
};
export const MAX_PEOPLE = 50;

/**
 * Amount tiles for regular causes (Masjid Expansion), per frequency, and the one pre-selected
 * (launch, October 2026: one-off £50, matching the ads' "£50 from 4,000 people"; monthly £20).
 * One-off is the default frequency; Monthly is highlighted ("Most impact", `RECOMMENDED_FREQUENCY`).
 */
export const REGULAR_PRESETS: Record<
  (typeof REGULAR_FREQUENCIES)[number],
  { amounts: readonly number[]; preselected: number }
> = {
  'one-off': { amounts: [25, 50, 100, 250], preselected: 50 },
  weekly: { amounts: [10, 25, 50, 100], preselected: 10 },
  monthly: { amounts: [10, 20, 50, 100], preselected: 20 },
};
export const RECOMMENDED_FREQUENCY = 'monthly' satisfies Frequency;
export const MIN_AMOUNT = 1;
export const MAX_AMOUNT = 25_000;

/** Full UK postcode, e.g. "LS7 3JB" (any spacing/case). */
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
export const isUkPostcode = (v: string) => UK_POSTCODE.test(v.trim());
export const normalisePostcode = (value: string) => {
  const compact = value.replace(/\s+/g, '').toUpperCase();
  return compact.length > 3 ? `${compact.slice(0, -3)} ${compact.slice(-3)}` : compact;
};

export const amountSchema = z.object({
  campaignId: z.string().min(1, 'Choose where your donation goes'),
  frequency: z.enum(FREQUENCIES),
  amount: z
    .number({ error: 'Enter an amount' })
    .min(MIN_AMOUNT, `The minimum donation is £${MIN_AMOUNT}`)
    .max(MAX_AMOUNT, `For gifts over £${MAX_AMOUNT.toLocaleString('en-GB')}, please contact us`)
    .refine(
      (n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6,
      'Use pounds and pence, e.g. 12.50',
    ),
  /** Per-person causes (Fitrana): how many people the donor is paying for. */
  people: z
    .number()
    .int('Enter a whole number of people')
    .min(1, 'Pay for at least 1 person')
    .max(MAX_PEOPLE, `For more than ${MAX_PEOPLE} people, please contact us`)
    .optional(),
});

export const DONOR_TYPES = ['personal', 'organisation'] as const;
export type DonorType = (typeof DONOR_TYPES)[number];
export const DONOR_TYPE_LABELS: Record<DonorType, string> = {
  personal: 'Personal',
  organisation: 'Corporate / Group',
};

/**
 * Donor fields as collected by the donation form (also the dashboard's donor record). Since
 * November 2026 (marketing team, Irfan's approval) the form asks everyone only for name and email,
 * with phone optional; the home address (house name or number and postcode, UK) is asked only
 * when Gift Aid is ticked, as HMRC needs it (`checkGiftAid`). Country is no longer asked: Gift
 * Aid addresses are UK (`country` GB, set by the server). Older donations carry a full address,
 * town, county and country, so those fields stay, optional.
 */
export const donorFields = z.object({
  type: z.enum(DONOR_TYPES),
  /** Company, mosque committee, school or group name (Corporate / Group only). */
  organisation: z.string().trim().max(100).optional(),
  firstName: z.string().trim().min(1, 'Enter your first name').max(60),
  lastName: z.string().trim().min(1, 'Enter your last name').max(60),
  /** Gift Aid: house name or number. Older donations: the full address. */
  address: z.string().trim().max(300).optional(),
  /** ISO 3166-1 alpha-2 code, e.g. GB. */
  country: z
    .string()
    .refine((c) => COUNTRY_CODES.has(c), 'Choose your country')
    .optional(),
  postcode: z.string().trim().max(12).optional(),
  /** From the postcode lookup (Gift Aid), or typed on older donations. */
  city: z.string().trim().max(60).optional(),
  /** County (UK, optional) or state / province (elsewhere), older donations only. */
  region: z.string().trim().max(60).optional(),
  email: z.email('Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/, 'Enter a valid phone number')
    .optional(),
});

export const donorSchema = donorFields.superRefine((d, ctx) => {
  if (d.type === 'organisation' && !d.organisation)
    ctx.addIssue({
      code: 'custom',
      path: ['organisation'],
      message: 'Enter the organisation name',
    });
});
export type Donor = z.infer<typeof donorSchema>;

/**
 * Where the donor came from, captured when they first arrive on the site (UTM tags, ad click ids,
 * referring site, landing page) and sent with the donation, so the dashboard can report sources
 * and the Meta server events can be matched to the ad click (`fbclid`).
 */
export const sourceSchema = z.object({
  utmSource: z.string().max(SOURCE_LIMITS.utmSource).optional(),
  utmMedium: z.string().max(SOURCE_LIMITS.utmMedium).optional(),
  utmCampaign: z.string().max(SOURCE_LIMITS.utmCampaign).optional(),
  utmContent: z.string().max(SOURCE_LIMITS.utmContent).optional(),
  utmTerm: z.string().max(SOURCE_LIMITS.utmTerm).optional(),
  fbclid: z.string().max(SOURCE_LIMITS.fbclid).optional(),
  /** When the fbclid arrived (ms), for building `fbc` if the _fbc cookie is missing. */
  fbclidAt: z.number().int().positive().optional(),
  gclid: z.string().max(SOURCE_LIMITS.gclid).optional(),
  gbraid: z.string().max(SOURCE_LIMITS.gbraid).optional(),
  wbraid: z.string().max(SOURCE_LIMITS.wbraid).optional(),
  referrer: z.string().max(SOURCE_LIMITS.referrer).optional(),
  landingPage: z.string().max(SOURCE_LIMITS.landingPage).optional(),
});
export type DonationSource = z.infer<typeof sourceSchema>;

/**
 * Gift Aid declaration (individual UK taxpayers only). The donor's name and home address from
 * the form are what HMRC needs (house name or number + postcode, `houseFromAddress`).
 */
export const giftAidSchema = z.object({ declared: z.boolean() });

const detailsShape = {
  donor: donorSchema,
  giftAid: giftAidSchema,
  /** Opt-in to email updates (unticked by default, separate from the donation). */
  marketingConsent: z.boolean(),
  source: sourceSchema.optional(),
  /** The form's random attempt id, for the anonymous step counter (`form-steps.ts`). */
  journey: z.string().max(64).optional(),
};

/**
 * Gift Aid is for individual taxpayers only, not companies or groups, and needs the donor's home
 * address: house name or number and a UK postcode (what HMRC's schedule asks for).
 */
const checkGiftAid = (
  r: {
    donor: { type: DonorType; address?: string; postcode?: string };
    giftAid: { declared: boolean };
  },
  ctx: z.RefinementCtx,
) => {
  if (!r.giftAid.declared) return;
  if (r.donor.type !== 'personal')
    ctx.addIssue({
      code: 'custom',
      path: ['giftAid', 'declared'],
      message: 'Gift Aid can only be added to personal donations',
    });
  if (!r.donor.address)
    ctx.addIssue({
      code: 'custom',
      path: ['donor', 'address'],
      message: 'Enter your house name or number',
    });
  if (!UK_POSTCODE.test(r.donor.postcode ?? ''))
    ctx.addIssue({
      code: 'custom',
      path: ['donor', 'postcode'],
      message: r.donor.postcode ? 'Enter a full UK postcode' : 'Enter your postcode',
    });
};

/** Step 2 (Details) on its own. */
export const detailsSchema = z.object(detailsShape).superRefine(checkGiftAid);

export const donationRequestSchema = amountSchema.extend(detailsShape).superRefine(checkGiftAid);
export type DonationRequest = z.infer<typeof donationRequestSchema>;
export type AmountStep = z.infer<typeof amountSchema>;

/** "House name or number" for HMRC's Gift Aid schedule: the first part of the address. */
export function houseFromAddress(address: string): string {
  const first = address.split(/[\n,]/)[0]!.trim();
  // "6 Sheepscar Way" → "6", "12A High St" → "12A"; otherwise it's a house name ("Rose Cottage").
  return first.match(/^\d+[a-z]?\b/i)?.[0] ?? first.slice(0, 40);
}

/** Gift Aid adds 25p for every £1 (basic-rate tax reclaimed from HMRC). */
export const giftAidBonus = (amount: number) => Math.round(amount * 25) / 100;

export const formatGbp = (n: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);

const PER: Record<Exclude<Frequency, 'one-off'>, string> = {
  weekly: 'week',
  monthly: 'month',
  daily: 'day',
};

/**
 * "£50", "£50 a week", "£50 a month", "£5 a night", "£10 every Friday" (`unit` names a daily
 * cause's payment, or `Friday` for Jumu'ah giving).
 */
export const amountWithFrequency = (
  amount: number,
  frequency: Frequency,
  unit?: 'night' | 'day' | 'Friday',
) => {
  if (frequency === 'one-off') return formatGbp(amount);
  if (unit === 'Friday') return `${formatGbp(amount)} every Friday`;
  return `${formatGbp(amount)} a ${frequency === 'daily' && unit ? unit : PER[frequency]}`;
};

/** The `unit` for `amountWithFrequency` for a cause's kind of giving. */
export const givingUnit = (giving: { kind: string; unit?: 'night' | 'day' }) =>
  giving.kind === 'daily'
    ? giving.unit
    : giving.kind === 'jumuah'
      ? ('Friday' as const)
      : undefined;

/** Field errors keyed by path ("donor.email", "people"). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[issue.path.join('.')] ??= issue.message;
  return out;
}
