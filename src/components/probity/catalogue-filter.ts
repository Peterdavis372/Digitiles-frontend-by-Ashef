import type { ProductCardLite } from '@/contracts';

export const PAGE_SIZE = 24;
export const MAX_CHIPS = 8;
export const ALL = 'all';

/** Lower-case, letters and digits only, so "ps2001", "Ps_2001" and "PS 2001" all match. */
export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export interface Chip {
  slug: string;
  label: string;
  count: number;
}

/** "All" first, then categories by product count (ties by name). */
export function buildChips(
  items: ProductCardLite[],
  allLabel: string,
  label: (x: ProductCardLite) => string,
): Chip[] {
  const m = new Map<string, Chip>();
  for (const x of items) {
    const slug = x.collection?.slug ?? 'others';
    const c = m.get(slug) ?? { slug, label: label(x), count: 0 };
    c.count += 1;
    m.set(slug, c);
  }
  const cats = [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return [{ slug: ALL, label: allLabel, count: items.length }, ...cats];
}

export function filterItems(items: ProductCardLite[], category: string, q: string) {
  const nq = norm(q);
  return items.filter(
    (x) =>
      (category === ALL || (x.collection?.slug ?? 'others') === category) &&
      (!nq ||
        norm(x.name.en).includes(nq) ||
        norm(x.name.bn).includes(nq) ||
        (!!x.code && norm(x.code).includes(nq))),
  );
}
