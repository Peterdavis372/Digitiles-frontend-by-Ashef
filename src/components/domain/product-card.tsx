'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { motion } from 'motion/react';
import { BadgeCheck, Heart } from 'lucide-react';
import type { ProductCard as Card, ProductCardLite } from '@/contracts';
import { Link, useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { useSaved, useToggleSaved } from '@/hooks/use-api';
import { useSession } from '@/hooks/use-session';
import { useToast } from '@/components/ui/feedback';
import { TileSwatch } from './tile-swatch';
import { cn } from '@/lib/utils';

const isCatalogue = (p: Card | ProductCardLite): p is ProductCardLite => p.priceOnRequest === true;

/** Figma 01/02 card: size, brand, name, verified seller + stock note, coverage line, BDT price, কোটেশন চান, save heart. */
export function ProductCard({
  p,
  layout = 'grid',
  eager = false,
}: {
  p: Card | ProductCardLite;
  layout?: 'grid' | 'list';
  /** Load the image immediately (first row); otherwise lazy. */
  eager?: boolean;
}) {
  if (isCatalogue(p)) return <CatalogueCard p={p} eager={eager} />;
  return <PricedCard p={p} layout={layout} />;
}

function PricedCard({ p, layout }: { p: Card; layout: 'grid' | 'list' }) {
  const t = useTranslations();
  const f = useFormat();
  const unitKey = `units.${p.unit}` as 'units.box';
  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('card group relative flex overflow-hidden', layout === 'grid' ? 'flex-col' : 'flex-row')}
      data-testid="product-card"
    >
      <Link
        href={`/marketplace/${p.slug}`}
        className={cn(
          'relative block shrink-0 overflow-hidden bg-fill-subtle',
          layout === 'grid' ? 'h-32 md:h-40' : 'h-auto w-32',
        )}
        aria-label={f.tx(p.name)}
      >
        <TileSwatch
          swatch={p.swatch}
          seed={p.id}
          className="transition-transform duration-300 group-hover:scale-105"
        />
        <span className="absolute left-2.5 top-2.5 rounded-pill bg-card/95 px-2.5 py-1 text-xs font-semibold text-text">
          {f.digits(p.size)}
        </span>
        <span className="absolute bottom-2.5 right-2.5 max-w-[70%] truncate rounded-[5px] bg-navy px-2 py-1 text-2xs font-semibold text-white">
          {p.brand}
        </span>
      </Link>
      <SaveHeart product={p} />
      <div className="flex min-w-0 flex-1 flex-col p-3 md:p-3.5">
        <h3 className="line-clamp-2 text-base font-semibold">
          <Link href={`/marketplace/${p.slug}`} className="hover:text-primary">
            {f.tx(p.name)}
          </Link>
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-success-fg">
          {p.sellerVerified && <BadgeCheck className="size-3.5" aria-hidden />}
          {p.sellerVerified ? t('product.verifiedSeller') : p.sellerName} •{' '}
          {p.inStock ? t('product.inStock') : t('product.outOfStock')}
        </p>
        <p className="mt-1 text-xs text-text-muted">
          {p.unit === 'box'
            ? t('product.coverage', { sqft: f.num(p.coveragePerBoxSqft) })
            : t('product.perUnit', { unit: t(unitKey) })}
        </p>
        <div className="mt-auto pt-2">
          <div className="border-t border-border pt-2">
            <p className="text-md font-bold text-primary">
              {f.money(p.pricePerBox)}{' '}
              <span className="text-xs font-normal text-text-muted">/ {t(unitKey)}</span>
            </p>
            <p className="text-2xs text-text-muted">
              {t('product.vatNote', { rate: f.num(p.vatRateBps / 100) })}
            </p>
          </div>
          <QuoteButton slug={p.slug} productId={p.id} />
        </div>
      </div>
    </motion.article>
  );
}

/**
 * Catalogue listing card (price on request): real photo in a fixed 4:5 frame with a colour placeholder,
 * name, collection and one spec line. Full specs live on the detail page.
 */
const CatalogueCard = React.memo(function CatalogueCard({
  p,
  eager,
}: {
  p: ProductCardLite;
  eager: boolean;
}) {
  const t = useTranslations();
  const f = useFormat();
  const name = f.tx(p.name);
  const [broken, setBroken] = React.useState(!p.image);
  return (
    <article className="card group relative flex flex-col overflow-hidden" data-testid="product-card">
      <Link
        href={`/marketplace/${p.slug}`}
        className="relative block aspect-[4/5] shrink-0 overflow-hidden"
        style={{ backgroundColor: p.swatch.base }}
        aria-label={name}
      >
        {broken ? (
          <span
            className="absolute inset-0 grid place-items-center bg-fill-subtle text-sm font-semibold text-text-muted"
            data-testid="image-fallback"
          >
            {p.code ?? p.brand}
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- static WebP thumbnails; no image optimizer on Workers
          <img
            src={p.image!.thumb}
            width={p.image!.thumbWidth}
            height={p.image!.thumbHeight}
            alt={name}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : 'auto'}
            decoding="async"
            onError={() => setBroken(true)}
            className="size-full object-cover transition-transform duration-150 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        )}
      </Link>
      <SaveHeart product={p} />
      <div className="flex min-w-0 flex-1 flex-col p-3 md:p-3.5">
        <h3 className="line-clamp-2 text-base font-semibold">
          <Link href={`/marketplace/${p.slug}`} className="hover:text-primary">
            {name}
          </Link>
        </h3>
        {p.collection && <p className="mt-0.5 text-xs font-medium text-primary">{f.tx(p.collection.name)}</p>}
        {p.specLine && <p className="mt-0.5 truncate text-xs text-text-muted">{f.digits(p.specLine)}</p>}
        <div className="mt-auto pt-2">
          <p className="border-t border-border pt-2 text-sm font-semibold text-text">
            {t('product.priceOnRequest')}
          </p>
          <QuoteButton slug={p.slug} productId={p.id} />
        </div>
      </div>
    </article>
  );
});

function QuoteButton({ productId }: { slug: string; productId: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <Button block size="sm" className="mt-2" onClick={() => router.push(`/rfq/new?product=${productId}`)}>
      {t('product.requestQuote')}
    </Button>
  );
}

export function SaveHeart({
  product,
  className,
}: {
  product: Pick<Card, 'id' | 'name' | 'swatch' | 'slug'>;
  className?: string;
}) {
  const t = useTranslations();
  const { signedIn } = useSession();
  const saved = useSaved();
  const toggle = useToggleSaved();
  const toast = useToast();
  const router = useRouter();
  const isSaved = !!saved.data?.items.some((s) => s.kind === 'product' && s.refId === product.id);
  return (
    <button
      type="button"
      aria-pressed={isSaved}
      aria-label={isSaved ? t('actions.unsave') : t('actions.save')}
      onClick={() => {
        if (!signedIn) {
          router.push(`/login?next=/marketplace/${product.slug}`);
          return;
        }
        toggle.mutate(
          {
            refId: product.id,
            kind: 'product',
            title: product.name,
            swatch: product.swatch,
            href: `/marketplace/${product.slug}`,
          },
          {
            onSuccess: (r) =>
              toast({ tone: 'success', title: r.saved ? t('toast.saved') : t('toast.unsaved') }),
          },
        );
      }}
      className={cn(
        'absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-card/95 text-text shadow-sm transition hover:text-danger max-md:size-11',
        isSaved && 'text-danger',
        className,
      )}
    >
      <Heart className={cn('size-4', isSaved && 'fill-current')} aria-hidden />
    </button>
  );
}
