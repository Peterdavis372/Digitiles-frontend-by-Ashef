'use client';
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChevronDown, Search, SearchX } from 'lucide-react';
import type { ProductCardLite } from '@/contracts';
import { ProductCard } from '@/components/domain/product-card';
import { EmptyState } from '@/components/domain/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/dropdown';
import { useFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import { ALL, MAX_CHIPS, PAGE_SIZE, buildChips, filterItems, type Chip } from './catalogue-filter';

const SCROLL_KEY = 'catalogue-scroll';

/** Writes state to the URL without a navigation (no server round trip, no history entry). */
function writeUrl(params: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  }
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

/**
 * Seller profile product listing: category chips, search by name or code, 24 at a time with "Load more".
 * Filtering is client-side over the lite card data the page passed in. State lives in ?category, ?q and ?n.
 */
export function PartnerCatalogue({ items }: { items: ProductCardLite[] }) {
  const t = useTranslations();
  const f = useFormat();
  const sp = useSearchParams();
  const chips = React.useMemo(
    () => buildChips(items, t('probity.all'), (x) => (x.collection ? f.tx(x.collection.name) : 'Others')),
    [items, t, f],
  );
  const initialCat = sp.get('category') ?? ALL;
  const [category, setCategory] = React.useState(chips.some((c) => c.slug === initialCat) ? initialCat : ALL);
  const [text, setText] = React.useState(sp.get('q') ?? '');
  const [query, setQuery] = React.useState(text);
  const [pages, setPages] = React.useState(Math.max(1, Number(sp.get('n')) || 1));
  const deferredQuery = React.useDeferredValue(query);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);

  // Debounced search (200 ms); typing never waits for the grid.
  React.useEffect(() => {
    if (text === query) return;
    const id = window.setTimeout(() => {
      setQuery(text);
      setPages(1);
      writeUrl({ q: text.trim() || null, n: null });
    }, 200);
    return () => window.clearTimeout(id);
  }, [text, query]);

  const filtered = React.useMemo(
    () => filterItems(items, category, deferredQuery),
    [items, category, deferredQuery],
  );
  const visible = React.useMemo(() => filtered.slice(0, pages * PAGE_SIZE), [filtered, pages]);

  // Back from a product page: restore the scroll position saved when the card was opened.
  React.useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? 'null') as {
        url: string;
        y: number;
      } | null;
      if (saved && saved.url === window.location.pathname + window.location.search) {
        requestAnimationFrame(() => window.scrollTo(0, saved.y));
      }
      sessionStorage.removeItem(SCROLL_KEY);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const rememberScroll = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest('a[href]')) return;
    try {
      sessionStorage.setItem(
        SCROLL_KEY,
        JSON.stringify({ url: window.location.pathname + window.location.search, y: window.scrollY }),
      );
    } catch {
      /* storage unavailable */
    }
  };

  const selectCategory = (slug: string) => {
    if (slug === category) return;
    setCategory(slug);
    setPages(1);
    writeUrl({ category: slug === ALL ? null : slug, n: null });
    // Bring the top of the grid into view (below the sticky chip bar), not the page top.
    const grid = gridRef.current;
    if (grid) {
      const offset = (barRef.current?.getBoundingClientRect().bottom ?? 0) + 8;
      const top = grid.getBoundingClientRect().top;
      if (top < offset) window.scrollTo({ top: window.scrollY + top - offset });
    }
  };
  const loadMore = () => {
    const n = pages + 1;
    setPages(n);
    writeUrl({ n: String(n) });
  };
  const reset = () => {
    setText('');
    setQuery('');
    setCategory(ALL);
    setPages(1);
    writeUrl({ q: null, category: null, n: null });
  };

  const shown = chips.slice(0, MAX_CHIPS);
  const more = chips.slice(MAX_CHIPS);
  const activeInMore = more.find((c) => c.slug === category);
  const chipLabel = (c: Chip) => `${c.label} (${f.num(c.count)})`;

  return (
    <div onClickCapture={rememberScroll}>
      <div
        ref={barRef}
        className="bg-bg/95 z-20 -mx-4 px-4 py-2 backdrop-blur max-md:sticky max-md:top-[60px] md:mx-0 md:px-0"
      >
        <div
          role="group"
          aria-label={t('probity.products')}
          className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 [mask-image:linear-gradient(to_right,transparent,#000_8px,#000_calc(100%-28px),transparent)] [scrollbar-width:none] md:flex-wrap md:[mask-image:none]"
          data-testid="category-chips"
        >
          {shown.map((c) => (
            <button
              key={c.slug}
              type="button"
              aria-pressed={category === c.slug}
              onClick={() => selectCategory(c.slug)}
              className={cn(
                'min-h-[44px] shrink-0 snap-start whitespace-nowrap rounded-pill border px-4 text-sm font-semibold transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
                category === c.slug
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-card text-text hover:border-primary',
              )}
            >
              {chipLabel(c)}
            </button>
          ))}
          {more.length > 0 && (
            <Dropdown>
              <DropdownTrigger asChild>
                <button
                  type="button"
                  aria-pressed={!!activeInMore}
                  className={cn(
                    'inline-flex min-h-[44px] shrink-0 snap-start items-center gap-1 whitespace-nowrap rounded-pill border px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    activeInMore ? 'border-primary bg-primary text-white' : 'border-border bg-card',
                  )}
                >
                  {activeInMore ? chipLabel(activeInMore) : t('probity.more')}
                  <ChevronDown className="size-4" aria-hidden />
                </button>
              </DropdownTrigger>
              <DropdownContent>
                {more.map((c) => (
                  <DropdownItem key={c.slug} onSelect={() => selectCategory(c.slug)}>
                    {chipLabel(c)}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </Dropdown>
          )}
        </div>
      </div>
      <div className="mb-3 mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">{t('probity.search')}</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
            aria-hidden
          />
          <Input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('probity.searchPlaceholder')}
            className="min-h-[44px] pl-9"
            data-testid="catalogue-search"
          />
        </label>
        <p aria-live="polite" className="text-sm text-text-muted" data-testid="catalogue-count">
          {t('probity.showing', { shown: f.num(visible.length), total: f.num(filtered.length) })}
        </p>
      </div>
      <div ref={gridRef} className="scroll-mt-32">
        {filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={t('probity.noMatch')}
            body={t('probity.noMatchBody')}
            action={
              <Button variant="secondary" onClick={reset}>
                {t('actions.clearFilters')}
              </Button>
            }
          />
        ) : (
          <ul
            className={cn(
              'grid grid-cols-2 gap-3 transition-opacity duration-100 sm:grid-cols-3 md:gap-4 lg:grid-cols-4',
              deferredQuery !== query && 'opacity-70',
            )}
            data-testid="catalogue-grid"
          >
            {visible.map((x, i) => (
              <li key={x.id} className="flex">
                <div className="flex w-full [&>article]:w-full">
                  <ProductCard p={x} eager={i < 4} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {visible.length < filtered.length && (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" size="lg" onClick={loadMore} data-testid="load-more">
            {t('probity.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
