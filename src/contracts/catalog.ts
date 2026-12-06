import { z } from 'zod';
import { IsoDate, LocalizedText, Paisa, Swatch } from './common';
import { MembershipStatus, PartnerType, Profession } from './auth';

export const Category = z.object({
  id: z.string(),
  slug: z.string(),
  name: LocalizedText,
  group: z.enum(['tiles', 'cement', 'adhesive', 'sanitary', 'cladding', 'panel', 'accessory']),
  swatch: Swatch,
});
export type Category = z.infer<typeof Category>;

export const Attribute = z.object({
  id: z.string(),
  key: z.string(),
  name: LocalizedText,
  values: z.array(z.string()),
});
export type Attribute = z.infer<typeof Attribute>;

export const Brand = z.object({
  id: z.string(),
  name: z.string(),
  origin: z.string(),
  verified: z.boolean(),
});
export type Brand = z.infer<typeof Brand>;

export const Lot = z.object({
  id: z.string(),
  lotNo: z.string(),
  shadeCode: z.string(),
  caliber: z.string(),
  boxes: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative().default(0),
  receivedAt: IsoDate,
});
export type Lot = z.infer<typeof Lot>;

export const Variant = z.object({
  id: z.string(),
  sku: z.string(),
  size: z.string(),
  finish: z.string(),
  pricePerBox: Paisa,
  /** VAT rate in basis points (1500 = 15%). */
  vatRateBps: z.number().int(),
  piecesPerBox: z.number().int().positive(),
  coveragePerBoxSqft: z.number().positive(),
  /** 0 = not stated by the seller (catalogue listings). */
  weightPerBoxKg: z.number().nonnegative(),
  unit: z.enum(['box', 'bag', 'piece', 'kg']),
  lots: z.array(Lot),
});
export type Variant = z.infer<typeof Variant>;

export const ProductStatus = z.enum([
  'draft',
  'submitted',
  'in_review',
  'published',
  'rejected',
  'needs_changes',
  'unpublished',
  'suspended',
]);
export type ProductStatus = z.infer<typeof ProductStatus>;

export const ProductSpecs = z.object({
  origin: z.string(),
  usage: LocalizedText,
  waterAbsorption: z.string().optional(),
  pei: z.string().optional(),
  slipResistance: z.string().optional(),
  thicknessMm: z.number().optional(),
  antiSkid: z.boolean().default(false),
});

/** Real product photo (catalogue image). Products without one fall back to their swatch. */
export const ProductImage = z.object({
  src: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thumb: z.string(),
  thumbWidth: z.number().int().positive(),
  thumbHeight: z.number().int().positive(),
});
export type ProductImage = z.infer<typeof ProductImage>;

/** A seller's own catalogue grouping (series / finish), shown on the seller profile. */
export const ProductCollection = z.object({ slug: z.string(), name: LocalizedText });
export type ProductCollection = z.infer<typeof ProductCollection>;

export const Product = z.object({
  id: z.string(),
  slug: z.string(),
  name: LocalizedText,
  description: LocalizedText,
  categoryId: z.string(),
  brandId: z.string(),
  partnerId: z.string(),
  status: ProductStatus,
  spaces: z.array(z.string()),
  type: z.string(),
  colour: z.string(),
  design: z.string(),
  specs: ProductSpecs,
  variants: z.array(Variant).min(1),
  swatch: Swatch,
  rating: z.number(),
  trending: z.number(),
  createdAt: IsoDate,
  image: ProductImage.optional(),
  collection: ProductCollection.optional(),
  /** Seller's product code as printed in its catalogue. */
  code: z.string().optional(),
  /** Specs exactly as the seller's catalogue states them (label → value), shown on the detail page. */
  catalogueSpecs: z.array(z.tuple([z.string(), z.string()])).optional(),
  /** No price published: cards and the buy box show "price on request" and offer a quotation only. */
  priceOnRequest: z.boolean().optional(),
  featured: z.boolean().optional(),
});
export type Product = z.infer<typeof Product>;

/** Public card projection: no partner contact data (zero-PII boundary). */
export const ProductCard = z.object({
  id: z.string(),
  slug: z.string(),
  name: LocalizedText,
  brand: z.string(),
  categoryId: z.string(),
  size: z.string(),
  pricePerBox: Paisa,
  vatRateBps: z.number().int(),
  unit: z.enum(['box', 'bag', 'piece', 'kg']),
  coveragePerBoxSqft: z.number(),
  inStock: z.boolean(),
  sellerVerified: z.boolean(),
  sellerName: z.string(),
  swatch: Swatch,
  rating: z.number(),
  image: ProductImage.optional(),
  collection: ProductCollection.optional(),
  /** One short spec line for catalogue cards, e.g. "600 x 1200 mm · Glossy". */
  specLine: z.string().optional(),
  code: z.string().optional(),
  priceOnRequest: z.boolean().optional(),
});
export type ProductCard = z.infer<typeof ProductCard>;

/** The fields a catalogue (price-on-request) card needs; what the seller profile listing ships to the client. */
export type ProductCardLite = Pick<ProductCard, 'id' | 'slug' | 'name' | 'swatch' | 'brand'> & {
  image?: ProductImage;
  collection?: ProductCollection;
  specLine?: string;
  code?: string;
  priceOnRequest: true;
};

export const Branch = z.object({ id: z.string(), name: z.string(), district: z.string(), area: z.string() });

export const Partner = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  type: PartnerType,
  verification: MembershipStatus,
  district: z.string(),
  area: z.string(),
  about: LocalizedText,
  rating: z.number(),
  reviewCount: z.number().int(),
  branches: z.array(Branch),
  brands: z.array(z.string()),
  coverageDistricts: z.array(z.string()),
  fleet: z
    .array(z.object({ type: z.string(), count: z.number().int(), capacityTons: z.number() }))
    .optional(),
  /** null on public responses unless the platform allows contact (approved partner + signed-in user). */
  contact: z.object({ phone: z.string(), email: z.string() }).nullable(),
  swatch: Swatch,
  joinedAt: IsoDate,
  logo: z.string().optional(),
  banner: z.string().optional(),
});
export type Partner = z.infer<typeof Partner>;

export const ProService = z.object({
  id: z.string(),
  title: LocalizedText,
  description: LocalizedText,
  priceFrom: Paisa,
  unit: z.enum(['sqft', 'visit', 'day', 'project']),
  durationDays: z.number(),
  active: z.boolean().default(true),
});
export type ProService = z.infer<typeof ProService>;

export const Professional = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  profession: Profession,
  verification: MembershipStatus,
  years: z.number().int(),
  skills: z.array(z.string()),
  serviceAreas: z.array(z.string()),
  rating: z.number(),
  reviewCount: z.number().int(),
  rateFrom: Paisa,
  bio: LocalizedText,
  availability: z.array(z.number().int().min(0).max(6)),
  services: z.array(ProService),
  portfolio: z.array(
    z.object({
      id: z.string(),
      title: LocalizedText,
      location: z.string(),
      swatch: Swatch,
      year: z.number(),
    }),
  ),
  swatch: Swatch,
});
export type Professional = z.infer<typeof Professional>;

export const Review = z.object({
  id: z.string(),
  targetType: z.enum(['product', 'partner', 'professional']),
  targetId: z.string(),
  author: z.string(),
  rating: z.number().min(1).max(5),
  body: LocalizedText,
  at: IsoDate,
});
export type Review = z.infer<typeof Review>;

export const ProductQuery = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  brand: z.array(z.string()).optional(),
  size: z.array(z.string()).optional(),
  space: z.string().optional(),
  finish: z.array(z.string()).optional(),
  colour: z.array(z.string()).optional(),
  design: z.string().optional(),
  type: z.string().optional(),
  origin: z.array(z.string()).optional(),
  district: z.string().optional(),
  priceMin: z.number().optional(),
  priceMax: z.number().optional(),
  verified: z.boolean().optional(),
  inStock: z.boolean().optional(),
  antiSkid: z.boolean().optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'newest', 'trending']).optional(),
  page: z.number().int().optional(),
  pageSize: z.number().int().optional(),
  partner: z.string().optional(),
  featured: z.boolean().optional(),
});
export type ProductQuery = z.infer<typeof ProductQuery>;

export const Facets = z.object({
  brands: z.array(z.object({ value: z.string(), count: z.number() })),
  sizes: z.array(z.object({ value: z.string(), count: z.number() })),
  finishes: z.array(z.object({ value: z.string(), count: z.number() })),
  colours: z.array(z.object({ value: z.string(), count: z.number() })),
  origins: z.array(z.object({ value: z.string(), count: z.number() })),
});

export const ProductDetail = z.object({
  product: Product,
  brand: Brand,
  category: Category,
  partner: Partner,
  related: z.array(ProductCard),
  offers: z.array(
    z.object({ partnerId: z.string(), partnerName: z.string(), pricePerBox: Paisa, verified: z.boolean() }),
  ),
});
export type ProductDetail = z.infer<typeof ProductDetail>;

export const SearchSuggestion = z.object({
  kind: z.enum(['product', 'category', 'partner', 'professional', 'query']),
  label: z.string(),
  href: z.string(),
});
