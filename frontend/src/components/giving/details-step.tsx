import { useEffect, useState, type ReactNode } from 'react';
import { GIFT_AID, MARKETING_CONSENT } from '@/lib/giving/consent';
import {
  DONOR_TYPE_LABELS,
  DONOR_TYPES,
  formatGbp,
  giftAidBonus,
  isUkPostcode,
  normalisePostcode,
  type Donor,
  type DonorType,
} from '@/lib/giving/types';
import { GiveField, GiveInput, GiveSelect, StepTitle, PrivacyNoticeLink } from './fields';

/** Text inputs for the donor fields, keyed by name. */
type TextKey = Exclude<keyof Donor, 'type' | 'country'>;

/**
 * Step 2 (simpler form, marketing team, November 2026): name and email for everyone, phone
 * optional, then Gift Aid straight after; the home address (house name or number and postcode)
 * only appears once Gift Aid is ticked, as HMRC needs it. No country: Gift Aid addresses are UK.
 */
export function DetailsStep({
  donor,
  marketingConsent,
  giftAid,
  amount,
  errors,
  onDonor,
  onConsent,
  onGiftAid,
}: {
  donor: Donor;
  marketingConsent: boolean;
  /** Gift Aid declared (personal donations only). */
  giftAid: boolean;
  /** This payment's amount, for "£50 becomes £62.50". */
  amount: number;
  errors: Record<string, string>;
  onDonor: (patch: Partial<Donor>) => void;
  onConsent: (consent: boolean) => void;
  onGiftAid: (declared: boolean) => void;
}) {
  const err = (k: keyof Donor) => errors[`donor.${k}`];
  /** Props for a donor text input: value, change handler, error state. */
  const text = (key: TextKey, required = true) => ({
    value: donor[key] ?? '',
    'aria-invalid': !!err(key),
    'aria-required': required,
    onChange: (e: { target: { value: string } }) =>
      onDonor({ [key]: e.target.value || (required ? '' : undefined) }),
  });
  const personal = donor.type === 'personal';

  return (
    <div className="space-y-10">
      <StepTitle id="step-title" className="max-sm:mb-5">
        Your details
      </StepTitle>

      <div className="grid gap-6 sm:grid-cols-2">
        <GiveField label="Donating as" required className="sm:col-span-2">
          <GiveSelect
            value={donor.type}
            onChange={(e) => {
              const type = e.target.value as DonorType;
              onDonor({ type, ...(type === 'personal' && { organisation: undefined }) });
              // Gift Aid is only for individuals.
              if (type !== 'personal') onGiftAid(false);
            }}
          >
            {DONOR_TYPES.map((t) => (
              <option key={t} value={t}>
                {DONOR_TYPE_LABELS[t]}
              </option>
            ))}
          </GiveSelect>
        </GiveField>

        {!personal && (
          <GiveField
            label="Organisation name"
            required
            error={err('organisation')}
            className="sm:col-span-2"
          >
            <GiveInput autoComplete="organization" {...text('organisation')} />
          </GiveField>
        )}

        <GiveField label="First name" required error={err('firstName')}>
          <GiveInput autoComplete="given-name" {...text('firstName')} />
        </GiveField>
        <GiveField label="Last name" required error={err('lastName')}>
          <GiveInput autoComplete="family-name" {...text('lastName')} />
        </GiveField>

        {/* Phones: Email after Phone, so Gift Aid comes straight after Email (marketing team). */}
        <GiveField
          label="Email"
          required
          hint="We'll email your receipt here."
          error={err('email')}
          className="max-sm:order-1"
        >
          <GiveInput type="email" autoComplete="email" {...text('email')} />
        </GiveField>
        <GiveField label="Phone" optional error={err('phone')}>
          <GiveInput
            type="tel"
            autoComplete="tel"
            placeholder="07700 900123"
            {...text('phone', false)}
            className="font-ui"
          />
        </GiveField>
      </div>

      {/* Gift Aid: individual UK taxpayers only, unticked by default. */}
      {personal && (
        <section aria-labelledby="gift-aid-title" className="space-y-3">
          <h3
            id="gift-aid-title"
            className="font-label text-sm font-bold tracking-[0.12em] text-white uppercase"
          >
            {GIFT_AID.title}
          </h3>
          <p className="text-primary-100">
            {GIFT_AID.intro}
            {Number.isFinite(amount) && amount > 0 && (
              <>
                {' '}
                Your <span className="font-ui">{formatGbp(amount)}</span> becomes{' '}
                <strong className="font-ui text-secondary-300">
                  {formatGbp(amount + giftAidBonus(amount))}
                </strong>
                .
              </>
            )}
          </p>
          <Checkbox checked={giftAid} onChange={onGiftAid} error={errors['giftAid.declared']}>
            <strong>Yes, {GIFT_AID.declarationLead}</strong> {GIFT_AID.declarationRest}
          </Checkbox>
          {/* HMRC: the donor sees the whole declaration, taxpayer statement included, before ticking. */}
          <div className="space-y-2 text-sm text-primary-200">
            <p>{GIFT_AID.taxpayer}</p>
            {giftAid && <p>{GIFT_AID.changes}</p>}
          </div>

          {giftAid && (
            <div className="grid gap-6 pt-3 sm:grid-cols-2">
              <GiveField label="House name or number" required error={err('address')}>
                <GiveInput autoComplete="address-line1" {...text('address')} />
              </GiveField>
              <GiveField label="Postcode" required error={err('postcode')}>
                <GiveInput
                  autoComplete="postal-code"
                  {...text('postcode')}
                  onBlur={(e) =>
                    e.target.value && onDonor({ postcode: normalisePostcode(e.target.value) })
                  }
                  className="font-ui uppercase"
                />
                {!err('postcode') && (
                  <PostcodeCheck
                    postcode={donor.postcode ?? ''}
                    onTown={(city) => onDonor({ city })}
                  />
                )}
              </GiveField>
            </div>
          )}
        </section>
      )}

      {/* Marketing / data consent: optional, unticked by default. */}
      <section aria-label="Keeping in touch" className="space-y-3">
        <Checkbox checked={marketingConsent} onChange={onConsent}>
          <strong>{MARKETING_CONSENT.title}</strong> {MARKETING_CONSENT.body}
        </Checkbox>
        <p className="text-sm text-primary-200">
          We use your details to process your donation, send your receipt and claim Gift Aid if you
          add it. We never sell your information. See our <PrivacyNoticeLink /> for who we share it
          with.
        </p>
      </section>
    </div>
  );
}

function Checkbox({
  checked,
  onChange,
  error,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-secondary-500"
        />
        <span className="text-white">{children}</span>
      </label>
      {error && <p className="mt-1.5 text-sm text-error-300">{error}</p>}
    </div>
  );
}

type Lookup = { postcode: string; town?: string; found: boolean };

/**
 * Looks the postcode up once it's complete (`/api/giving/postcode`, open data from
 * postcodes.io, asked by the server so the donor's browser doesn't contact anyone else) and
 * shows its town, so the donor can see it's right. The town is saved with the address. If the
 * lookup can't be done, nothing is shown and the form carries on.
 */
function PostcodeCheck({
  postcode,
  onTown,
}: {
  postcode: string;
  onTown: (town: string | undefined) => void;
}) {
  const [lookup, setLookup] = useState<Lookup>();
  const complete = isUkPostcode(postcode) ? normalisePostcode(postcode) : undefined;

  useEffect(() => {
    if (!complete) return;
    const controller = new AbortController();
    fetch(`/api/giving/postcode?postcode=${encodeURIComponent(complete)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 404) return { postcode: complete, found: false };
        if (!res.ok) return undefined;
        const { town } = (await res.json()) as { town?: string };
        return { postcode: complete, town, found: true };
      })
      .then((result) => {
        setLookup(result);
        onTown(result?.town);
      })
      .catch(() => {
        /* aborted or offline: no check shown */
      });
    return () => controller.abort();
    // onTown changes every render; the lookup only depends on the postcode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete]);

  if (!complete || lookup?.postcode !== complete) return null;
  return lookup.found ? (
    <span className="mt-1.5 block text-sm text-secondary-300" role="status">
      ✓ {lookup.town ? `${lookup.town}, ` : ''}
      <span className="font-ui">{complete}</span>
    </span>
  ) : (
    <span className="mt-1.5 block text-sm text-error-300" role="status">
      We couldn&apos;t find this postcode. Please check it.
    </span>
  );
}
