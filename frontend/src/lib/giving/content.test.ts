import { describe, expect, it } from 'vitest';
import { amountImpactFor } from './content';

describe('amountImpactFor', () => {
  const always = 'All donations go towards the Make Space for Rahmah appeal.';

  it('describes the Masjid Expansion tiles, with the appeal line underneath', () => {
    expect(amountImpactFor('masjid-expansion', 50)).toEqual({
      tile: { amount: 50, description: 'the cost of a prayer mat in our new prayer hall' },
      always,
    });
    expect(amountImpactFor('masjid-expansion', 250)?.tile?.description).toBe(
      'the cost of a parking space for our community',
    );
  });

  it('shows only the appeal line for a typed amount or a tile without a description', () => {
    expect(amountImpactFor('masjid-expansion', null)).toEqual({ always });
    expect(amountImpactFor('masjid-expansion', 20)).toEqual({ always });
  });

  it('shows nothing on other causes', () => {
    expect(amountImpactFor('fitrana', 50)).toBeNull();
  });
});
