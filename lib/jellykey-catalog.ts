import rawCatalog from '../data/jellykey-collections.json' with { type: 'json' };
import type { AccessoryProduct } from './build-accessories.ts';

export type JellyKeyProfile = 'Droplet' | 'SA' | 'Cherry' | 'OEM' | 'Cubic';

export type JellyKeyFamilyId =
  | 'zen-pond'
  | 'betta-saga'
  | 'dragons-of-eden'
  | 'retro-tv'
  | 'arcade-cabinets'
  | 'eight-bit'
  | 'coral-ocean'
  | 'artifact-realms'
  | 'born-of-forest'
  | 'cosmos-nebula'
  | 'peaks-elements'
  | 'mischief-creatures'
  | 'pastry-botanical'
  | 'emblems-editions';

export type JellyKeyMotionEngine =
  | 'swimming-koi-caustics'
  | 'flowing-fin-silk'
  | 'breathing-ember-runes'
  | 'crt-scanline-diorama'
  | 'arcade-attract-leds'
  | 'voxel-neon-drift'
  | 'swaying-anemone-bubbles'
  | 'drifting-mist-monolith'
  | 'bioluminescent-spores-sway'
  | 'parallax-nebula-meteors'
  | 'ember-snow-refraction'
  | 'blinking-breathing-companion'
  | 'shimmer-steam-sparkle'
  | 'prism-caustic-pulse';

export type JellyKeyFamilySpec = {
  id: JellyKeyFamilyId;
  label: string;
  motionEngine: JellyKeyMotionEngine;
  archetypeGlb: string;
  resinTint: readonly [number, number, number];
  baseColor: string;
  accentColors: readonly string[];
  profiles: readonly JellyKeyProfile[];
  sizesU: readonly number[];
  editions: readonly string[];
};

export type JellyKeyCollectionSpec = {
  slug: string;
  name: string;
  familyId: JellyKeyFamilyId;
  familyLabel: string;
  motionEngine: JellyKeyMotionEngine;
  source: string;
  seed: number;
  editions: readonly string[];
  sizesU: readonly number[];
  profiles: readonly JellyKeyProfile[];
  resinTint: readonly [number, number, number];
  baseColor: string;
  accentColors: readonly string[];
};

export type JellyKeyVariant = {
  id: string;
  collectionSlug: string;
  collectionName: string;
  familyId: JellyKeyFamilyId;
  familyLabel: string;
  motionEngine: JellyKeyMotionEngine;
  edition: string;
  editionIndex: number;
  profile: JellyKeyProfile;
  sizeU: number;
  seed: number;
  resinTint: readonly [number, number, number];
  baseColor: string;
  accentColors: readonly string[];
  archetypeGlb: string;
  source: string;
  product: AccessoryProduct;
};

export const jellyKeyFamilies: readonly JellyKeyFamilySpec[] =
  rawCatalog.families as unknown as readonly JellyKeyFamilySpec[];

export const jellyKeyCollections: readonly JellyKeyCollectionSpec[] =
  rawCatalog.collections as unknown as readonly JellyKeyCollectionSpec[];

const familyById = new Map<JellyKeyFamilyId, JellyKeyFamilySpec>(
  jellyKeyFamilies.map((f) => [f.id, f]),
);

function editionSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildAllVariants(): readonly JellyKeyVariant[] {
  const result: JellyKeyVariant[] = [];
  for (const col of jellyKeyCollections) {
    const family = familyById.get(col.familyId);
    const glb =
      family?.archetypeGlb ?? 'models/jellykeys/jelly-zen-pond-2.25u.glb';
    col.editions.forEach((edition, editionIndex) => {
      const profile =
        col.profiles[editionIndex % col.profiles.length] ?? 'Droplet';
      for (const sizeU of col.sizesU) {
        const id = `jk:${col.slug}:${editionSlug(edition)}:${sizeU}u`;
        const seed =
          (col.seed + editionIndex * 7919 + Math.round(sizeU * 100) * 31) %
          100000;
        const product: AccessoryProduct = {
          id,
          name: `${col.name} · ${edition} · ${sizeU}u (${profile})`,
          brand: 'Jelly Key',
          kind: 'artisan',
          placement: 'key',
          sizeU,
          stem: 'mx',
          detail: `${col.familyLabel} living resin study (${profile} profile, ${col.motionEngine}). Illustrative Blender diorama; physical stem/clearance unverified.`,
          source: col.source,
        };
        result.push({
          id,
          collectionSlug: col.slug,
          collectionName: col.name,
          familyId: col.familyId,
          familyLabel: col.familyLabel,
          motionEngine: col.motionEngine,
          edition,
          editionIndex,
          profile,
          sizeU,
          seed,
          resinTint: col.resinTint,
          baseColor: col.baseColor,
          accentColors: col.accentColors,
          archetypeGlb: glb,
          source: col.source,
          product,
        });
      }
    });
  }
  return result;
}

export const jellyKeyVariants: readonly JellyKeyVariant[] = buildAllVariants();

const variantById = new Map<string, JellyKeyVariant>(
  jellyKeyVariants.map((v) => [v.id, v]),
);

// Map legacy Zen Pond V IDs cleanly to their full living Blender Zen Pond spec
const legacyZenPond = jellyKeyVariants.filter(
  (v) => v.collectionSlug === 'zen-pond-v' && v.editionIndex === 0,
);
for (const v of legacyZenPond) {
  variantById.set(`jelly-key-zen-pond-v-${v.sizeU}u`, v);
}

export function findJellyKeyVariant(productId: string): JellyKeyVariant | null {
  const [base, profile, ...extra] = productId.split('::');
  const variant = variantById.get(base);
  if (!variant || extra.length) return null;
  if (profile === undefined) return variant;
  const selected = jellyKeyFamilies[0].profiles.find((p) => p === profile);
  if (!selected) return null;
  return {
    ...variant,
    id: productId,
    profile: selected,
    product: {
      ...variant.product,
      id: productId,
      name: variant.product.name.replace(
        `(${variant.profile})`,
        `(${selected})`,
      ),
      detail: variant.product.detail.replace(variant.profile, selected),
    },
  };
}

export function findJellyKeyProduct(
  productId: string,
): AccessoryProduct | null {
  return findJellyKeyVariant(productId)?.product ?? null;
}

export const jellyKeyCatalogStats = {
  collections: jellyKeyCollections.length,
  families: jellyKeyFamilies.length,
  animatedVariants: jellyKeyVariants.length,
  fullProfileCombinations: rawCatalog.fullProfileVariantCount,
} as const;

export type JellyBoardPresetId =
  | 'zen-pond-symphony'
  | 'dragons-cosmos'
  | 'retro-arcade-8bit'
  | 'all-14-families';

export type JellyBoardPreset = {
  id: JellyBoardPresetId;
  name: string;
  description: string;
  families: readonly JellyKeyFamilyId[];
};

export const jellyBoardPresets: readonly JellyBoardPreset[] = [
  {
    id: 'zen-pond-symphony',
    name: 'Zen Koi & Coral Living Board',
    description:
      'Covers every key with living Zen Pond koi, Betta Saga fins, Coral Ocean reefs, and Born of Forest moss.',
    families: ['zen-pond', 'betta-saga', 'coral-ocean', 'born-of-forest'],
  },
  {
    id: 'dragons-cosmos',
    name: 'Dragons of Eden & Cosmos',
    description:
      'Coiled jade dragons, breathing runes, parallax nebulae, and alpine crystal peaks across the full board.',
    families: [
      'dragons-of-eden',
      'cosmos-nebula',
      'peaks-elements',
      'artifact-realms',
    ],
  },
  {
    id: 'retro-arcade-8bit',
    name: 'Retro TV & 8-Bit Arcade',
    description:
      'Miniature glowing CRT screens, arcade cabinets, voxel micro-cities, and mischievous companions.',
    families: [
      'retro-tv',
      'arcade-cabinets',
      'eight-bit',
      'mischief-creatures',
    ],
  },
  {
    id: 'all-14-families',
    name: 'All 14 Jelly Key Worlds',
    description:
      'A living museum across every Jelly Key archetype family — every keycap animates and ripples when you type.',
    families: [
      'zen-pond',
      'betta-saga',
      'dragons-of-eden',
      'retro-tv',
      'arcade-cabinets',
      'eight-bit',
      'coral-ocean',
      'artifact-realms',
      'born-of-forest',
      'cosmos-nebula',
      'peaks-elements',
      'mischief-creatures',
      'pastry-botanical',
      'emblems-editions',
    ],
  },
];

export function buildJellyBoardSelections(
  presetId: JellyBoardPresetId,
  layoutKeys: readonly { code: string; width: number }[],
): {
  id: string;
  productId: string;
  quantity: 1;
  location: { kind: 'key'; keyId: string };
}[] {
  const preset =
    jellyBoardPresets.find((entry) => entry.id === presetId) ??
    jellyBoardPresets[0];
  const pools = new Map<number, JellyKeyVariant[]>();
  const allowed = new Set<JellyKeyFamilyId>(preset.families);
  for (const variant of jellyKeyVariants) {
    if (!allowed.has(variant.familyId)) continue;
    const list = pools.get(variant.sizeU) ?? [];
    list.push(variant);
    pools.set(variant.sizeU, list);
  }
  const selections: {
    id: string;
    productId: string;
    quantity: 1;
    location: { kind: 'key'; keyId: string };
  }[] = [];
  const cursors = new Map<number, number>();
  for (const key of layoutKeys) {
    if (selections.length >= 100) break;
    const exact = pools.get(key.width);
    if (!exact?.length) continue;
    const idx = cursors.get(key.width) ?? 0;
    const family = preset.families[idx % preset.families.length];
    const pool = exact.filter((v) => v.familyId === family);
    const pick = pool[Math.floor(idx / preset.families.length) % pool.length];
    cursors.set(key.width, idx + 1);
    selections.push({
      id: `jk-board-${preset.id}-${key.code}`,
      productId: pick.id,
      quantity: 1,
      location: { kind: 'key', keyId: key.code },
    });
  }
  return selections;
}
