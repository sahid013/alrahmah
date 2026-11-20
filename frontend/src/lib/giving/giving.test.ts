import { describe, expect, it } from 'vitest';
import {
  amountSchema,
  amountWithFrequency,
  detailsSchema,
  donationRequestSchema,
  fieldErrors,
  giftAidBonus,
  houseFromAddress,
  normalisePostcode,
  type DonationRequest,
} from './types';

const donor: DonationRequest['donor'] = {
  type: 'personal',
  firstName: 'Aisha',
  lastName: 'Rahman',
  address: '6 Sheepscar Way',
  country: 'GB',
  postcode: 'LS7 3JB',
  city: 'Leeds',
  email: 'aisha@example.com',
  phone: '07700 900123',
};
const valid: DonationRequest = {
  campaignId: 'sadaqah',
  frequency: 'one-off',
  amount: 50,
  donor,
  marketingConsent: false,
  giftAid: { declared: false },
};
const errorsOf = (input: unknown) => {
  const r = detailsSchema.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
};

describe('donation request', () => {
  it('accepts a complete personal donation', () => {
    expect(donationRequestSchema.safeParse(valid).success).toBe(true);
  });

  it('requires name and email only; phone is optional but checked when given', () => {
    const errors = errorsOf({
      ...valid,
      donor: { type: 'personal', firstName: '', lastName: 'Ahmed', email: 'x', phone: '12' },
    });
    expect(Object.keys(errors).sort()).toEqual(
      ['donor.email', 'donor.firstName', 'donor.phone'].sort(),
    );
    const simple = { type: 'personal', firstName: 'Aisha', lastName: 'Ahmed', email: 'a@b.co' };
    expect(errorsOf({ ...valid, donor: simple })).toEqual({});
  });

  it('asks for a house name or number and UK postcode only with Gift Aid', () => {
    const simple = { type: 'personal', firstName: 'Aisha', lastName: 'Ahmed', email: 'a@b.co' };
    const giftAid = { declared: true };
    expect(Object.keys(errorsOf({ ...valid, donor: simple, giftAid })).sort()).toEqual([
      'donor.address',
      'donor.postcode',
    ]);
    expect(
      errorsOf({ ...valid, donor: { ...simple, address: '6', postcode: '7221' }, giftAid })[
        'donor.postcode'
      ],
    ).toMatch(/UK postcode/);
    expect(
      errorsOf({ ...valid, donor: { ...simple, address: '6', postcode: 'LS7 3JB' }, giftAid }),
    ).toEqual({});
  });

  it('needs an organisation name for Corporate / Group', () => {
    const org = { ...donor, type: 'organisation' };
    expect(errorsOf({ ...valid, donor: org })['donor.organisation']).toBeDefined();
    expect(
      errorsOf({ ...valid, donor: { ...org, organisation: 'Leeds Traders' } })[
        'donor.organisation'
      ],
    ).toBeUndefined();
  });

  it('validates amounts', () => {
    const errors = (amount: number) =>
      fieldErrors(amountSchema.safeParse({ ...valid, amount }).error!).amount;
    expect(errors(0.5)).toMatch(/minimum/);
    expect(errors(30_000)).toMatch(/contact us/);
    expect(errors(10.555)).toMatch(/pence/);
    expect(amountSchema.safeParse({ ...valid, amount: 12.5 }).success).toBe(true);
  });
});

describe('giving helpers', () => {
  it('formats amounts with frequency', () => {
    expect(amountWithFrequency(50, 'one-off')).toBe('£50');
    expect(amountWithFrequency(12.5, 'monthly')).toBe('£12.50 a month');
    expect(amountWithFrequency(5, 'weekly')).toBe('£5 a week');
  });
  it('normalises postcodes', () => {
    expect(normalisePostcode(' ls73jb ')).toBe('LS7 3JB');
    expect(normalisePostcode('sw1a 1aa')).toBe('SW1A 1AA');
  });
});

describe('countries', () => {
  it('lists the United Kingdom first, then A–Z, with English names', async () => {
    const { COUNTRY_OPTIONS, countryName } = await import('./countries');
    expect(COUNTRY_OPTIONS[0]).toEqual(['GB', 'United Kingdom']);
    expect(COUNTRY_OPTIONS[1]![1]).toBe('Afghanistan');
    expect(countryName('BD')).toBe('Bangladesh');
    expect(COUNTRY_OPTIONS.length).toBeGreaterThan(200);
  });
});

describe('Gift Aid', () => {
  it('can be declared on a personal donation', () => {
    expect(donationRequestSchema.safeParse({ ...valid, giftAid: { declared: true } }).success).toBe(
      true,
    );
  });

  it('is refused for Corporate / Group donations', () => {
    const errors = errorsOf({
      ...valid,
      donor: { ...donor, type: 'organisation', organisation: 'Leeds Traders' },
      giftAid: { declared: true },
    });
    expect(errors['giftAid.declared']).toMatch(/personal/);
  });

  it('adds 25p for every £1', () => {
    expect(giftAidBonus(50)).toBe(12.5);
    expect(giftAidBonus(10.1)).toBe(2.53);
  });

  it('finds the house name or number for the HMRC schedule', () => {
    expect(houseFromAddress('6 Sheepscar Way')).toBe('6');
    expect(houseFromAddress('12A High Street\nLeeds')).toBe('12A');
    expect(houseFromAddress('Rose Cottage, Mill Lane')).toBe('Rose Cottage');
  });
});
