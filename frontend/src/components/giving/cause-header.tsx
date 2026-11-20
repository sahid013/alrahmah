import { Container } from '@/components/ui/container';
import { causeHeaders } from '@/lib/giving/content';

/**
 * The cause's header above the donation form (`causeHeaders`), as the page's `h1`; nothing for
 * causes without one. Navy band with the star pattern, kept short so the form stays near the top
 * on phones.
 */
export function CauseHeader({ causeId }: { causeId: string }) {
  const header = causeHeaders[causeId];
  if (!header) return null;
  return (
    <section className="relative isolate border-b border-white/10 bg-primary-900 text-white">
      <div aria-hidden className="bg-islamic-pattern absolute inset-0 -z-10 opacity-[0.06]" />
      <Container className="py-6 sm:py-8 lg:py-12">
        <h1 className="text-title-2xl leading-none text-white sm:text-title-4xl">{header.title}</h1>
        <p className="mt-3 max-w-3xl leading-relaxed text-pretty text-primary-100 sm:mt-4 sm:text-xl">
          {header.before}
          <strong className="font-ui font-semibold text-secondary-300">{header.highlight}</strong>
          {header.after}
        </p>
      </Container>
    </section>
  );
}
