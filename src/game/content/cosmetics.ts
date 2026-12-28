import { createRegistry } from './registry.ts';
import type { ArenaThemeConfig } from './levels.ts';

export type CosmeticSlot = 'ship' | 'arena_theme' | 'trail' | 'pulse' | 'dash' | 'banner';
export type CosmeticRarity = 'common' | 'rare' | 'epic' | 'mythic';

export interface ShipShapeMeta {
  readonly kind:
    | 'paper_plane'
    | 'delta_wing'
    | 'interceptor'
    | 'crane'
    | 'void_dart'
    | 'chrono_prism'
    | 'solar_kite'
    | 'sovereign';
  readonly primary: string;
  readonly secondary: string;
  readonly core: string;
}

export interface TrailStyleMeta {
  readonly color: string;
  readonly accent: string;
  readonly style: 'standard' | 'frost' | 'ember' | 'prism' | 'void';
}

export interface PulseStyleMeta {
  readonly color: string;
  readonly core: string;
  readonly rings: number;
  readonly dashed?: boolean;
}

export interface DashStyleMeta {
  readonly color: string;
  readonly burstCount: number;
  readonly ring: boolean;
}

export interface BannerStyleMeta {
  readonly border: string;
  readonly glow: string;
  readonly badge: string;
  readonly gradient: string;
}

export interface CosmeticItemDef {
  readonly id: string;
  readonly slot: CosmeticSlot;
  readonly name: string;
  readonly description: string;
  readonly rarity: CosmeticRarity;
  readonly priceChronons: number; // 0 = free default
  readonly isDefault?: boolean;
  readonly accent: string;
  readonly ship?: ShipShapeMeta;
  readonly arenaTheme?: Partial<ArenaThemeConfig> & { gridColor?: string };
  readonly trail?: TrailStyleMeta;
  readonly pulse?: PulseStyleMeta;
  readonly dash?: DashStyleMeta;
  readonly banner?: BannerStyleMeta;
}

/**
 * Data-driven cosmetic catalog registry.
 * Future cosmetics can be added directly here without modifying store or inventory logic.
 * Prices are balanced against Chapter 1 Chronon earnings (first clear 150/120/100/80,
 * star bonuses +40/+60, milestones 100-400, daily 25 + 7-day streak 200).
 */
export const COSMETIC_ITEMS: readonly CosmeticItemDef[] = Object.freeze([
  // ── 8 Ship Avatars (including free original Paper Plane) ──────────
  {
    id: 'ship-paper-plane',
    slot: 'ship',
    name: 'Paper Plane',
    description: 'The original crisp emerald arrow.',
    rarity: 'common',
    priceChronons: 0,
    isDefault: true,
    accent: '#00f5a0',
    ship: { kind: 'paper_plane', primary: '#00f5a0', secondary: '#059669', core: '#e6fff5' },
  },
  {
    id: 'ship-delta-wing',
    slot: 'ship',
    name: 'Delta Wing',
    description: 'Wide swept glider tuned for clean lines.',
    rarity: 'common',
    priceChronons: 120,
    accent: '#38bdf8',
    ship: { kind: 'delta_wing', primary: '#38bdf8', secondary: '#0284c7', core: '#e0f2fe' },
  },
  {
    id: 'ship-interceptor',
    slot: 'ship',
    name: 'Interceptor',
    description: 'Forward-pronged twin-fin pursuit hull.',
    rarity: 'rare',
    priceChronons: 220,
    accent: '#2dd4bf',
    ship: { kind: 'interceptor', primary: '#2dd4bf', secondary: '#0f766e', core: '#ccfbf1' },
  },
  {
    id: 'ship-crane',
    slot: 'ship',
    name: 'Origami Crane',
    description: 'Sharp folded wings catching neon light.',
    rarity: 'rare',
    priceChronons: 280,
    accent: '#f472b6',
    ship: { kind: 'crane', primary: '#f472b6', secondary: '#be185d', core: '#fce7f3' },
  },
  {
    id: 'ship-void-dart',
    slot: 'ship',
    name: 'Void Dart',
    description: 'Needle-profile stealth lance.',
    rarity: 'epic',
    priceChronons: 360,
    accent: '#a855f7',
    ship: { kind: 'void_dart', primary: '#a855f7', secondary: '#6b21a8', core: '#f3e8ff' },
  },
  {
    id: 'ship-chrono-prism',
    slot: 'ship',
    name: 'Chrono Prism',
    description: 'Faceted diamond frame forged from shards.',
    rarity: 'epic',
    priceChronons: 420,
    accent: '#fbbf24',
    ship: { kind: 'chrono_prism', primary: '#fbbf24', secondary: '#b45309', core: '#fef3c7' },
  },
  {
    id: 'ship-solar-kite',
    slot: 'ship',
    name: 'Solar Kite',
    description: 'Radiant four-point festival sail.',
    rarity: 'epic',
    priceChronons: 480,
    accent: '#fb923c',
    ship: { kind: 'solar_kite', primary: '#fb923c', secondary: '#c2410c', core: '#ffedd5' },
  },
  {
    id: 'ship-sovereign',
    slot: 'ship',
    name: 'Paradox Sovereign',
    description: 'Crowned apex vessel for loop breakers.',
    rarity: 'mythic',
    priceChronons: 750,
    accent: '#22d3ee',
    ship: { kind: 'sovereign', primary: '#22d3ee', secondary: '#a855f7', core: '#f8fafc' },
  },

  // ── 6 Cosmetic Arena Themes (visual only — zero gameplay impact) ──
  {
    id: 'theme-neon-core',
    slot: 'arena_theme',
    name: 'Neon Core',
    description: 'Original near-black tactical grid.',
    rarity: 'common',
    priceChronons: 0,
    isDefault: true,
    accent: '#00f5a0',
    arenaTheme: {
      background: '#05070a',
      floor: '#080b10',
      wall: '#1e293b',
      player: '#00f5a0',
      shard: '#fbbf24',
      gridColor: 'rgba(148, 163, 184, 0.06)',
    },
  },
  {
    id: 'theme-winter',
    slot: 'arena_theme',
    name: 'Winter Frost',
    description: 'Glacial slate floor with crisp ice lines.',
    rarity: 'rare',
    priceChronons: 260,
    accent: '#7dd3fc',
    arenaTheme: {
      background: '#040a12',
      floor: '#081421',
      wall: '#2b5f84',
      player: '#7dd3fc',
      shard: '#e0f2fe',
      gridColor: 'rgba(125, 211, 252, 0.09)',
    },
  },
  {
    id: 'theme-christmas',
    slot: 'arena_theme',
    name: 'Christmas Eve',
    description: 'Evergreen pine, gold sparks, crimson trim.',
    rarity: 'rare',
    priceChronons: 300,
    accent: '#ef4444',
    arenaTheme: {
      background: '#060c08',
      floor: '#0a160f',
      wall: '#991b1b',
      player: '#22c55e',
      shard: '#facc15',
      gridColor: 'rgba(34, 197, 94, 0.08)',
    },
  },
  {
    id: 'theme-diwali',
    slot: 'arena_theme',
    name: 'Diwali Festival',
    description: 'Deep indigo sky with warm marigold glow.',
    rarity: 'epic',
    priceChronons: 380,
    accent: '#f59e0b',
    arenaTheme: {
      background: '#0b0610',
      floor: '#140b1d',
      wall: '#b45309',
      player: '#fbbf24',
      shard: '#fb7185',
      gridColor: 'rgba(251, 191, 36, 0.085)',
    },
  },
  {
    id: 'theme-cyberpunk',
    slot: 'arena_theme',
    name: 'Cyberpunk',
    description: 'Electric magenta grid over midnight synth.',
    rarity: 'epic',
    priceChronons: 420,
    accent: '#f43f5e',
    arenaTheme: {
      background: '#09040e',
      floor: '#12071b',
      wall: '#be185d',
      player: '#22d3ee',
      shard: '#f472b6',
      gridColor: 'rgba(244, 114, 182, 0.09)',
    },
  },
  {
    id: 'theme-cosmic-void',
    slot: 'arena_theme',
    name: 'Cosmic Void',
    description: 'Deep starfield violet with astral edges.',
    rarity: 'mythic',
    priceChronons: 560,
    accent: '#c084fc',
    arenaTheme: {
      background: '#03020a',
      floor: '#080518',
      wall: '#581c87',
      player: '#c084fc',
      shard: '#38bdf8',
      gridColor: 'rgba(192, 132, 252, 0.085)',
    },
  },

  // ── 5 Movement Trails ─────────────────────────────────────────────
  {
    id: 'trail-standard',
    slot: 'trail',
    name: 'Signal Fade',
    description: 'Default emerald ribbon trail.',
    rarity: 'common',
    priceChronons: 0,
    isDefault: true,
    accent: '#00f5a0',
    trail: { color: '#00f5a0', accent: '#6ee7b7', style: 'standard' },
  },
  {
    id: 'trail-frost',
    slot: 'trail',
    name: 'Frost Vapor',
    description: 'Chilled ice-blue crystal wake.',
    rarity: 'common',
    priceChronons: 110,
    accent: '#7dd3fc',
    trail: { color: '#38bdf8', accent: '#e0f2fe', style: 'frost' },
  },
  {
    id: 'trail-ember',
    slot: 'trail',
    name: 'Solar Ember',
    description: 'Warm amber sparks behind every turn.',
    rarity: 'rare',
    priceChronons: 180,
    accent: '#fb923c',
    trail: { color: '#f97316', accent: '#fde047', style: 'ember' },
  },
  {
    id: 'trail-prism',
    slot: 'trail',
    name: 'Prism Drift',
    description: 'Dual-tone cyan and magenta echo.',
    rarity: 'epic',
    priceChronons: 280,
    accent: '#e879f9',
    trail: { color: '#22d3ee', accent: '#e879f9', style: 'prism' },
  },
  {
    id: 'trail-void',
    slot: 'trail',
    name: 'Void Wake',
    description: 'Dark violet shadow ribbon.',
    rarity: 'mythic',
    priceChronons: 390,
    accent: '#a855f7',
    trail: { color: '#a855f7', accent: '#f3e8ff', style: 'void' },
  },

  // ── 5 Pulse Effects ───────────────────────────────────────────────
  {
    id: 'pulse-standard',
    slot: 'pulse',
    name: 'Emerald Ring',
    description: 'Classic clean shockwave ring.',
    rarity: 'common',
    priceChronons: 0,
    isDefault: true,
    accent: '#00f5a0',
    pulse: { color: '#00f5a0', core: '#e6fff5', rings: 1 },
  },
  {
    id: 'pulse-double',
    slot: 'pulse',
    name: 'Twin Harmonic',
    description: 'Double concentric cyan ripple.',
    rarity: 'common',
    priceChronons: 130,
    accent: '#38bdf8',
    pulse: { color: '#38bdf8', core: '#e0f2fe', rings: 2 },
  },
  {
    id: 'pulse-festive',
    slot: 'pulse',
    name: 'Golden Lantern',
    description: 'Warm dashed amber starburst wave.',
    rarity: 'rare',
    priceChronons: 200,
    accent: '#fbbf24',
    pulse: { color: '#fbbf24', core: '#fef3c7', rings: 2, dashed: true },
  },
  {
    id: 'pulse-rose',
    slot: 'pulse',
    name: 'Neon Bloom',
    description: 'Vibrant magenta double-band pulse.',
    rarity: 'epic',
    priceChronons: 290,
    accent: '#f472b6',
    pulse: { color: '#f472b6', core: '#fce7f3', rings: 2 },
  },
  {
    id: 'pulse-astral',
    slot: 'pulse',
    name: 'Astral Nova',
    description: 'Triple-ring cosmic fracture blast.',
    rarity: 'mythic',
    priceChronons: 410,
    accent: '#c084fc',
    pulse: { color: '#c084fc', core: '#f3e8ff', rings: 3, dashed: true },
  },

  // ── 4 Dash Effects ────────────────────────────────────────────────
  {
    id: 'dash-standard',
    slot: 'dash',
    name: 'Slipstream',
    description: 'Clean emerald kinetic burst.',
    rarity: 'common',
    priceChronons: 0,
    isDefault: true,
    accent: '#00f5a0',
    dash: { color: '#00f5a0', burstCount: 6, ring: false },
  },
  {
    id: 'dash-cryo',
    slot: 'dash',
    name: 'Cryo Flash',
    description: 'Sharp frost ring on dash launch.',
    rarity: 'rare',
    priceChronons: 160,
    accent: '#7dd3fc',
    dash: { color: '#7dd3fc', burstCount: 8, ring: true },
  },
  {
    id: 'dash-spark',
    slot: 'dash',
    name: 'Diya Spark',
    description: 'Golden spark scatter trail.',
    rarity: 'epic',
    priceChronons: 240,
    accent: '#fbbf24',
    dash: { color: '#fbbf24', burstCount: 10, ring: true },
  },
  {
    id: 'dash-rift',
    slot: 'dash',
    name: 'Rift Blink',
    description: 'Violet warp distortion flash.',
    rarity: 'mythic',
    priceChronons: 360,
    accent: '#c084fc',
    dash: { color: '#c084fc', burstCount: 12, ring: true },
  },

  // ── 4 Profile Banners / Borders ───────────────────────────────────
  {
    id: 'banner-standard',
    slot: 'banner',
    name: 'Grid Frame',
    description: 'Minimal slate identity border.',
    rarity: 'common',
    priceChronons: 0,
    isDefault: true,
    accent: '#94a3b8',
    banner: {
      border: 'rgba(148, 163, 184, 0.3)',
      glow: 'transparent',
      badge: 'STANDARD',
      gradient: 'linear-gradient(135deg, rgba(15,23,34,0.9), rgba(7,11,18,0.95))',
    },
  },
  {
    id: 'banner-emerald',
    slot: 'banner',
    name: 'Emerald Circuit',
    description: 'Luminous green pulse frame.',
    rarity: 'rare',
    priceChronons: 140,
    accent: '#00f5a0',
    banner: {
      border: 'rgba(0, 245, 160, 0.55)',
      glow: 'rgba(0, 245, 160, 0.22)',
      badge: 'VERDANT',
      gradient: 'linear-gradient(135deg, rgba(4,32,24,0.92), rgba(7,11,18,0.95))',
    },
  },
  {
    id: 'banner-gold',
    slot: 'banner',
    name: 'Festival Gold',
    description: 'Warm Diwali gilded border.',
    rarity: 'epic',
    priceChronons: 260,
    accent: '#fbbf24',
    banner: {
      border: 'rgba(251, 191, 36, 0.65)',
      glow: 'rgba(251, 191, 36, 0.25)',
      badge: 'GILDED',
      gradient: 'linear-gradient(135deg, rgba(40,24,8,0.92), rgba(14,9,20,0.95))',
    },
  },
  {
    id: 'banner-astral',
    slot: 'banner',
    name: 'Cosmic Sovereign',
    description: 'Vibrant cyan-violet nebula border.',
    rarity: 'mythic',
    priceChronons: 400,
    accent: '#c084fc',
    banner: {
      border: 'rgba(192, 132, 252, 0.72)',
      glow: 'rgba(192, 132, 252, 0.3)',
      badge: 'MYTHIC',
      gradient: 'linear-gradient(135deg, rgba(28,12,50,0.94), rgba(6,24,38,0.95))',
    },
  },
]);

export const cosmeticRegistry = createRegistry<string, CosmeticItemDef>('cosmetics', COSMETIC_ITEMS);

export const DEFAULT_EQUIPPED_COSMETICS: Readonly<Record<CosmeticSlot, string>> = Object.freeze({
  ship: 'ship-paper-plane',
  arena_theme: 'theme-neon-core',
  trail: 'trail-standard',
  pulse: 'pulse-standard',
  dash: 'dash-standard',
  banner: 'banner-standard',
});

export function getDefaultOwnedCosmeticIds(): string[] {
  return COSMETIC_ITEMS.filter((c) => c.isDefault || c.priceChronons === 0).map((c) => c.id);
}

export function getCosmeticsBySlot(slot: CosmeticSlot): CosmeticItemDef[] {
  return COSMETIC_ITEMS.filter((c) => c.slot === slot);
}
