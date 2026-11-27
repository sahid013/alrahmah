import { siteConfig } from '@/config/site';

/**
 * Copy for the donation page's left panel ("other ways to give").
 * TODO: confirm with the masjid: donation boxes, envelope details, and add cheque payee /
 * bank transfer details if they want them published.
 */
export const donatePanel = {
  background: {
    src: '/images/services/al-rahmah-madrasah.webp',
    alt: '',
  },
  title: siteConfig.name,
  heading: 'Other ways to give',
  paragraphs: [
    `Cash and cheques can be placed in the donation boxes inside the masjid at ${siteConfig.address.street}, ${siteConfig.address.locality} ${siteConfig.address.postalCode}.`,
    `Please put them in an envelope with your full name, address, email and phone number, so we can thank you.`,
  ],
  contact: {
    email: siteConfig.contact.email,
  },
  closing: 'Jazakum Allahu khairan',
};

/**
 * A header above the donation form, for causes that have one (Irfan's approved wording,
 * November 2026: Masjid Expansion only). `highlight` is shown in the numbers font, as it's
 * the figure and date to read precisely.
 */
export const causeHeaders: Record<
  string,
  { title: string; before: string; highlight: string; after: string }
> = {
  'masjid-expansion': {
    title: 'Make Space for Rahmah',
    before: '',
    highlight: '£200,000 by 31 December',
    after:
      ' secures the leasehold on our target property - the next milestone towards our new home.',
  },
};

/**
 * What an amount pays for, shown under "Other amount" (Irfan's approved wording, switched on
 * 27 November 2026, a week after the simpler form so their effects can be told apart). Masjid
 * Expansion only, for every frequency. `amounts` describe the tiles; `always` is shown
 * underneath for any amount, and alone for a typed amount.
 */
export const amountImpact: Record<string, { amounts: Record<number, string>; always: string }> = {
  'masjid-expansion': {
    amounts: {
      25: 'lay a brick in our new home',
      50: 'the cost of a prayer mat in our new prayer hall',
      100: 'the cost of a classroom desk for our madrasah',
      250: 'the cost of a parking space for our community',
    },
    always: 'All donations go towards the Make Space for Rahmah appeal.',
  },
};

/**
 * The lines for a cause and the selected tile (`null` when an amount is typed): the tile's
 * description when it has one, and always the appeal line. Null for other causes.
 */
export function amountImpactFor(
  causeId: string,
  tile: number | null,
): { tile?: { amount: number; description: string }; always: string } | null {
  const impact = amountImpact[causeId];
  if (!impact) return null;
  const description = tile === null ? undefined : impact.amounts[tile];
  return {
    ...(tile !== null && description && { tile: { amount: tile, description } }),
    always: impact.always,
  };
}
