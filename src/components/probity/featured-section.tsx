import { getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import type { ProductCard as Card } from '@/contracts';
import { Link } from '@/i18n/navigation';
import { Section } from '@/components/domain/blocks';
import { ProductCard } from '@/components/domain/product-card';
import { Button } from '@/components/ui/button';

/** Homepage: eight featured Probity products in a plain grid (no carousel) with a link to the full catalogue. */
export async function ProbityFeatured({ items, href }: { items: Card[]; href: string }) {
  if (items.length === 0) return null;
  const t = await getTranslations();
  return (
    <Section
      id="probity-featured"
      title={t('probity.featured')}
      subtitle={t('probity.featuredSub')}
      action={
        <Button asChild variant="link">
          <Link href={href}>
            {t('actions.viewAll')} <ArrowRight />
          </Link>
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4" data-testid="probity-featured">
        {items.map((p) => (
          <ProductCard key={p.id} p={p} />
        ))}
      </div>
    </Section>
  );
}
