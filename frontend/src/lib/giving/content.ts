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
