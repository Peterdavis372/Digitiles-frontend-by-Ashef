import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Partner, Product, ProductCard } from '@/contracts';
import {
  PROBITY_PARTNER_ID,
  probityItems,
  probityPartner,
  probityProducts,
  withProbity,
} from '@/mocks/fixtures/probity';
import { createSeed } from '@/mocks/db';
import { queryProducts } from '@/mocks/handlers/catalog';
import { toCard } from '@/mocks/http';
import { ALL, buildChips, filterItems } from '@/components/probity/catalogue-filter';
import type { ProductCardLite } from '@/contracts';

const PDFS = [
  'CARVING_.pdf',
  'GLOSSY_.pdf',
  'GLOSSY_ENDLESS_.pdf',
  'HIGH_GLOSSY_.pdf',
  'Imperia_Collection.pdf',
];
const lite = (): ProductCardLite[] =>
  probityProducts.map((p) => ({ ...toCard(p), priceOnRequest: true }) as ProductCardLite);

describe('Probity fixtures', () => {
  it('validate against the contracts', () => {
    expect(() => Partner.parse(probityPartner)).not.toThrow();
    for (const p of probityProducts) expect(() => Product.parse(p)).not.toThrow();
    expect(probityProducts.length).toBe(probityItems.length);
    expect(probityProducts.length).toBeGreaterThan(300);
  });

  it('have unique ids and slugs, and non-empty names', () => {
    expect(new Set(probityProducts.map((p) => p.id)).size).toBe(probityProducts.length);
    expect(new Set(probityProducts.map((p) => p.slug)).size).toBe(probityProducts.length);
    for (const p of probityProducts) expect(p.name.en.trim()).not.toBe('');
  });

  it('every category has at least 3 products', () => {
    const counts = new Map<string, number>();
    for (const x of probityItems) counts.set(x.category.slug, (counts.get(x.category.slug) ?? 0) + 1);
    expect(counts.size).toBeGreaterThan(0);
    for (const n of counts.values()) expect(n).toBeGreaterThanOrEqual(3);
  });

  it('features exactly 8 high-confidence products across several categories', () => {
    const f = probityItems.filter((x) => x.featured);
    expect(f).toHaveLength(8);
    expect(f.every((x) => x.confidence === 'high')).toBe(true);
    expect(new Set(f.map((x) => x.category.slug)).size).toBeGreaterThanOrEqual(4);
  });

  it('point at image files that exist under public/', () => {
    for (const x of probityItems) {
      for (const src of [x.image.src, x.image.thumb]) {
        expect(src).toMatch(/^\/probity\/[a-z0-9-]+\/probity-[a-z0-9-]+(-thumb)?\.webp$/);
        expect(fs.existsSync(path.join('public', src)), src).toBe(true);
      }
      expect(x.image.src).toBe(`/probity/${x.category.slug}/${x.id}.webp`);
    }
    for (const f of [probityPartner.logo!, probityPartner.banner!])
      expect(fs.existsSync(path.join('public', f))).toBe(true);
  });

  it('has at least one product from every catalogue PDF', () => {
    for (const pdf of PDFS)
      expect(
        probityItems.some((x) => x.source.pdf === pdf),
        pdf,
      ).toBe(true);
  });

  it('publishes no phone numbers or emails and no invented prices', () => {
    const pub = JSON.stringify([probityPartner, probityProducts]);
    expect(probityPartner.contact).toBeNull();
    expect(pub).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(pub).not.toMatch(/(\+?880|\b01[3-9])\d{8}/);
    for (const p of probityProducts) {
      expect(p.priceOnRequest).toBe(true);
      expect(p.variants[0].pricePerBox).toBe(0);
      expect(p.variants[0].lots).toEqual([]);
    }
  });
});

describe('Probity in the marketplace', () => {
  const db = createSeed();

  it('is seeded, and merged into a database saved before Probity existed', () => {
    expect(db.partners.some((p) => p.id === PROBITY_PARTNER_ID)).toBe(true);
    const old = { partners: [], brands: [], products: [] };
    withProbity(old);
    withProbity(old); // idempotent
    expect(old.products).toHaveLength(probityProducts.length);
    expect(old.partners).toHaveLength(1);
  });

  it('cards validate and carry the catalogue fields', () => {
    const c = toCard(probityProducts[0]);
    expect(() => ProductCard.parse(c)).not.toThrow();
    expect(c.image?.thumb).toMatch(/-thumb\.webp$/);
    expect(c.specLine).toBeTruthy();
    expect(c.priceOnRequest).toBe(true);
  });

  it('filters by partner and featured, and keeps unpriced listings out of price filters and after priced ones', () => {
    const q = (s: string) => queryProducts(new URL(`http://x/catalog/products?${s}`));
    expect(q('partner=probity').length).toBe(probityProducts.length);
    expect(q('partner=probity&featured=true')).toHaveLength(8);
    expect(q('priceMax=100000').some((p) => p.priceOnRequest)).toBe(false);
    const asc = q('sort=price_asc');
    const firstUnpriced = asc.findIndex((p) => p.priceOnRequest);
    expect(asc.slice(firstUnpriced).every((p) => p.priceOnRequest)).toBe(true);
    expect(q('q=probity').length).toBeGreaterThan(0);
  });
});

describe('Profile catalogue filtering', () => {
  const items = lite();
  const chips = buildChips(items, 'All', (x) => x.collection!.name.en);

  it('puts "All" first with the full count, then categories by size', () => {
    expect(chips[0]).toMatchObject({ slug: ALL, count: items.length });
    const counts = chips.slice(1).map((c) => c.count);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(items.length);
  });

  it('filters by category and searches name or code, ignoring case and separators', () => {
    const cat = chips[1].slug;
    expect(filterItems(items, cat, '').every((x) => x.collection?.slug === cat)).toBe(true);
    expect(filterItems(items, ALL, '')).toHaveLength(items.length);
    const withCode = items.find((x) => x.code)!;
    const loose = withCode.code!.toLowerCase().replace(/_/g, ' ');
    expect(filterItems(items, ALL, loose).map((x) => x.id)).toContain(withCode.id);
    expect(filterItems(items, ALL, 'zzzz-no-such-tile')).toHaveLength(0);
  });
});
