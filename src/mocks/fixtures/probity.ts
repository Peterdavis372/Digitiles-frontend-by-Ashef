/**
 * Probity Ceramic LLP — vendor profile and catalogue, generated from the vendor's PDF catalogues
 * (scripts/probity). Product data lives in ./probity/products.json; this file validates it and maps it onto the
 * marketplace contracts. Nothing here is invented: price, stock, weight, colour and origin are not in the
 * catalogues, so products are "price on request" and those fields stay empty / "Not stated".
 */
import { z } from 'zod';
import { Brand, Partner, Product, Swatch } from '@/contracts';
import raw from './probity/products.json';

export const PROBITY_PARTNER_ID = 'probity';
export const PROBITY_BRAND_ID = 'b-probity';
/** Marketplace category for every Probity tile (600 x 1200 mm glazed tiles); the catalogue series is `collection`. */
export const PROBITY_MARKET_CATEGORY = 'c-floor';
const NOT_STATED = 'Not stated';

export const ProbityItem = z.object({
  id: z.string().regex(/^probity-[a-z0-9-]+$/),
  name: z.string().min(1),
  code: z.string().nullable(),
  category: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1) }),
  specs: z.object({
    size: z.string().optional(),
    faces: z.string().optional(),
    finish: z.string().optional(),
    thickness: z.string().optional(),
    type: z.string().optional(),
  }),
  image: z.object({
    src: z.string().startsWith('/probity/'),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    thumb: z.string().startsWith('/probity/'),
    thumbWidth: z.number().int().positive(),
    thumbHeight: z.number().int().positive(),
  }),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  source: z.object({ pdf: z.string(), page: z.number().int().positive() }),
  confidence: z.enum(['high', 'low']),
  featured: z.boolean(),
});
export type ProbityItem = z.infer<typeof ProbityItem>;

export const probityItems: ProbityItem[] = z.array(ProbityItem).parse(raw);

export const probityBrand: Brand = {
  id: PROBITY_BRAND_ID,
  name: 'Probity Ceramic',
  origin: NOT_STATED,
  verified: true,
};

export const probityPartner: Partner = Partner.parse({
  id: PROBITY_PARTNER_ID,
  slug: 'probity',
  name: 'Probity Ceramic LLP',
  type: 'manufacturer',
  verification: 'approved',
  district: '',
  area: '',
  about: {
    // PLACEHOLDER — replace with Probity's approved company description.
    bn: '[প্লেসহোল্ডার] প্রোবিটি সিরামিক এলএলপি-র পরিচিতি এখানে বসবে।',
    en: '[Placeholder] Company description for Probity Ceramic LLP goes here.',
  },
  rating: 0,
  reviewCount: 0,
  branches: [],
  brands: ['Probity Ceramic'],
  coverageDistricts: [],
  contact: null,
  swatch: { base: '#2B2F36', accent: '#E07B24', pattern: 'plain' },
  joinedAt: '2026-12-01T00:00:00.000Z',
  logo: '/probity/brand/logo.webp',
  banner: '/probity/brand/banner.webp',
});

/** Coverage of one piece in sqft, from the printed size ("600 x 1200 mm"). */
function pieceSqft(size?: string): number | null {
  const m = size?.match(/(\d+)\s*x\s*(\d+)\s*mm/i);
  return m ? Math.round(((Number(m[1]) * Number(m[2])) / 92903.04) * 100) / 100 : null;
}

export const specLine = (x: ProbityItem) =>
  [x.specs.size, x.specs.finish].filter(Boolean).join(' · ') || x.category.label;

function toProduct(x: ProbityItem): Product {
  const s = x.specs;
  const size = s.size ?? NOT_STATED;
  const swatch: Swatch = { base: x.color, accent: x.color, pattern: 'plain' };
  const catalogueSpecs: [string, string][] = [
    ['Size', s.size],
    ['Face', s.faces],
    ['Finish', s.finish],
    ['Thickness', s.thickness],
    ['Type', s.type],
    ['Code', x.code ?? undefined],
    ['Collection', x.category.label],
  ].filter((r): r is [string, string] => !!r[1]);
  const facts = [s.size, s.faces, s.finish, s.thickness, s.type].filter(Boolean).join(' · ');
  const description = `${x.name} — ${facts}. Probity ${x.category.label} catalogue.`;
  return {
    id: x.id,
    slug: x.id,
    name: { bn: x.name, en: x.name },
    description: { bn: description, en: description },
    categoryId: PROBITY_MARKET_CATEGORY,
    brandId: PROBITY_BRAND_ID,
    partnerId: PROBITY_PARTNER_ID,
    status: 'published',
    spaces: [],
    type: s.type ? 'gvt' : '',
    colour: '',
    design: '',
    specs: {
      origin: NOT_STATED,
      usage: { bn: '—', en: '—' },
      thicknessMm: s.thickness ? Number.parseFloat(s.thickness) : undefined,
      antiSkid: false,
    },
    variants: [
      {
        id: `${x.id}-v`,
        sku: x.code ?? x.id,
        size,
        finish: s.finish ?? x.category.label,
        pricePerBox: 0,
        vatRateBps: 1500,
        // Sold per piece: one piece covers exactly its printed size. Weight is not stated (0).
        piecesPerBox: 1,
        coveragePerBoxSqft: pieceSqft(s.size) ?? 1,
        weightPerBoxKg: 0,
        unit: 'piece',
        lots: [],
      },
    ],
    swatch,
    rating: 0,
    trending: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    image: x.image,
    collection: { slug: x.category.slug, name: { bn: x.category.label, en: x.category.label } },
    code: x.code ?? undefined,
    catalogueSpecs,
    priceOnRequest: true,
    featured: x.featured,
  };
}

export const probityProducts: Product[] = z.array(Product).parse(probityItems.map(toProduct));

/** Adds Probity to a mock database that was seeded (or saved in the browser) before Probity existed. */
export function withProbity<T extends { partners: Partner[]; brands: Brand[]; products: Product[] }>(
  db: T,
): T {
  if (!db.partners.some((p) => p.id === PROBITY_PARTNER_ID))
    db.partners.push(structuredClone(probityPartner));
  if (!db.brands.some((b) => b.id === PROBITY_BRAND_ID)) db.brands.push(structuredClone(probityBrand));
  const have = new Set(db.products.map((p) => p.id));
  for (const p of probityProducts) if (!have.has(p.id)) db.products.push(structuredClone(p));
  return db;
}
