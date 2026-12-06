import { Suspense } from 'react';
import type { Metadata } from 'next';
import type { ProductCardLite } from '@/contracts';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MapPin } from 'lucide-react';
import { directoryService } from '@/services/catalog';
import { PageHeader, Section, Stars, KeyValue } from '@/components/domain/blocks';
import { ProductCard } from '@/components/domain/product-card';
import { TileSwatch } from '@/components/domain/tile-swatch';
import { Badge } from '@/components/ui/badge';
import { ContactReveal } from '@/components/directory/contact-reveal';
import { PartnerCatalogue } from '@/components/probity/partner-catalogue';
import { GridSkeleton } from '@/components/domain/states';
import { districtName } from '@/lib/geo';
import { formatDate, formatNumber, type AppLocale } from '@/domain/format';
import { tx } from '@/lib/utils';

const DIR_HREF: Record<string, string> = {
  dealer: '/dealers',
  showroom: '/dealers',
  supplier: '/suppliers',
  manufacturer: '/manufacturers',
  transport: '/transport',
};
const load = (slug: string) => directoryService.partner(slug).catch(() => null);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const d = await load(slug);
  return d
    ? { title: d.partner.name, description: tx(d.partner.about, locale).slice(0, 160) }
    : { title: 'Not found', robots: { index: false } };
}

export default async function PartnerPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const l = locale as AppLocale;
  const t = await getTranslations();
  const d = await load(slug);
  if (!d) notFound();
  const p = d.partner;
  // Catalogue (price-on-request) listings get the filterable listing; only the fields a card needs are sent.
  const catalogue: ProductCardLite[] = d.products
    .filter((x) => x.priceOnRequest)
    .map((x) => ({
      id: x.id,
      slug: x.slug,
      name: x.name,
      brand: x.brand,
      swatch: x.swatch,
      image: x.image,
      collection: x.collection,
      specLine: x.specLine,
      code: x.code,
      priceOnRequest: true,
    }));
  const priced = d.products.filter((x) => !x.priceOnRequest);
  return (
    <div className="container pb-20 pt-6">
      <div className="relative mb-6 h-32 overflow-hidden rounded-card border border-border md:h-44">
        {p.banner ? (
          // eslint-disable-next-line @next/next/no-img-element -- static WebP banner; no image optimizer on Workers
          <img
            src={p.banner}
            alt=""
            width={1600}
            height={400}
            fetchPriority="high"
            className="size-full object-cover"
          />
        ) : (
          <TileSwatch swatch={p.swatch} seed={p.id} tileSize={80} />
        )}
        {p.logo && (
          // eslint-disable-next-line @next/next/no-img-element -- static logo
          <img
            src={p.logo}
            alt={p.name}
            width={160}
            height={132}
            className="absolute left-4 top-1/2 h-20 w-auto -translate-y-1/2 md:h-28"
          />
        )}
      </div>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.name}
            {p.verification === 'approved' && (
              <Badge tone="verified" icon>
                {t('trust.verified')}
              </Badge>
            )}
          </span>
        }
        subtitle={
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-4" aria-hidden />
            {[p.area, p.district && districtName(p.district, l), t(`partnerType.${p.type}`)]
              .filter(Boolean)
              .join(' • ')}
          </span>
        }
        crumbs={[
          { label: t('nav.home'), href: '/' },
          { label: t(`directory.${p.type}.title`), href: DIR_HREF[p.type] },
          { label: p.name },
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <p className="text-base leading-relaxed">{tx(p.about, l)}</p>
          {catalogue.length > 0 && (
            <Section title={t('probity.products')} className="mt-0" id="products">
              <Suspense fallback={<GridSkeleton />}>
                <PartnerCatalogue items={catalogue} />
              </Suspense>
            </Section>
          )}
          {priced.length > 0 && (
            <Section title={t('storefront.products')} className="mt-0">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {priced.map((x) => (
                  <ProductCard key={x.id} p={x} />
                ))}
              </div>
            </Section>
          )}
          <Section title={t('product.reviews')}>
            {d.reviews.length === 0 ? (
              <p className="text-text-muted">{t('product.noReviews')}</p>
            ) : (
              <ul className="space-y-3">
                {d.reviews.map((r) => (
                  <li key={r.id} className="card p-4">
                    <div className="flex justify-between">
                      <p className="font-semibold">{r.author}</p>
                      <Stars value={r.rating} />
                    </div>
                    <p className="mt-1">{tx(r.body, l)}</p>
                    <p className="text-xs text-text-muted">{formatDate(r.at, l)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        <aside className="space-y-4">
          <div className="card p-4">
            <Stars value={p.rating} count={p.reviewCount} />
            <KeyValue
              className="mt-3"
              rows={[
                [t('storefront.joined'), formatDate(p.joinedAt, l)],
                [t('storefront.brands'), p.brands.join(', ') || '—'],
                [
                  t('storefront.coverage'),
                  p.coverageDistricts.map((x) => districtName(x, l)).join(', ') || '—',
                ],
                [t('storefront.branches'), formatNumber(p.branches.length, l)],
              ]}
            />
          </div>
          {p.branches.length > 0 && (
            <div className="card p-4">
              <p className="mb-2 font-semibold">{t('storefront.branches')}</p>
              <ul className="space-y-1 text-sm">
                {p.branches.map((b) => (
                  <li key={b.id}>
                    {b.name} — {b.area}, {districtName(b.district, l)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ContactReveal partnerId={p.id} />
        </aside>
      </div>
    </div>
  );
}
