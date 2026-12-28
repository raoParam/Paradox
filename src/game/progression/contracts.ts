import type { AbilityId, AnomalyId, EndReason, GameStats } from '../types.ts';

/**
 * Extensible contracts for future meta-game systems.
 * Intentionally contains interfaces and no-op defaults only — no economy, shop,
 * cosmetic rendering, achievement awarding, or seasonal gameplay is active yet.
 */

export type CurrencyId = 'chronons';

export interface CurrencyDefinition {
  readonly id: CurrencyId;
  readonly name: string;
  readonly symbol: string;
}

export const CURRENCY_DEFINITIONS: Readonly<Record<CurrencyId, CurrencyDefinition>> = Object.freeze({
  chronons: {
    id: 'chronons',
    name: 'Chronons',
    symbol: 'CR',
  },
});

export interface WalletSnapshot {
  readonly balances: Readonly<Partial<Record<CurrencyId, number>>>;
}

export interface EconomyPort {
  getBalance(currency: CurrencyId): number;
  canAfford(cost: Readonly<Partial<Record<CurrencyId, number>>>): boolean;
  grant(currency: CurrencyId, amount: number, reason: string): void;
  spend(cost: Readonly<Partial<Record<CurrencyId, number>>>, reason: string): boolean;
}

export type CosmeticSlot = 'ship' | 'trail' | 'pulse' | 'arena_theme';

export interface AvatarDef {
  readonly id: string;
  readonly name: string;
  readonly unlockHint: string;
  readonly primaryColor: string;
  readonly accentColor: string;
}

export interface CosmeticDef {
  readonly id: string;
  readonly slot: CosmeticSlot;
  readonly name: string;
  readonly rarity: 'common' | 'rare' | 'epic' | 'mythic';
  readonly accent: string;
}

export interface InventoryItemDef {
  readonly id: string;
  readonly kind: 'cosmetic' | 'avatar' | 'consumable' | 'badge';
  readonly name: string;
  readonly maxStack: number;
}

export interface InventoryPort {
  hasItem(itemId: string): boolean;
  getCount(itemId: string): number;
  getEquippedCosmetic(slot: CosmeticSlot): string | null;
}

export interface AchievementDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly hidden?: boolean;
}

export interface AchievementPort {
  isUnlocked(id: string): boolean;
  unlock(id: string): void;
}

export interface SeasonalEventDef {
  readonly id: string;
  readonly name: string;
  readonly startsAtIso: string;
  readonly endsAtIso: string;
  readonly featuredLevelId?: string;
  readonly featuredAnomalyId?: AnomalyId;
}

export interface SeasonalPort {
  getActiveEvents(nowIso: string): readonly SeasonalEventDef[];
}

export interface RunStartEvent {
  readonly levelId: string;
  readonly seed: number;
}

export interface ShardCollectedEvent {
  readonly levelId: string;
  readonly timeline: number;
  readonly combo: number;
  readonly totalShards: number;
}

export interface TimelineClearedEvent {
  readonly levelId: string;
  readonly timeline: number;
  readonly activeAbilityId: AbilityId | null;
  readonly anomalyId: AnomalyId | null;
}

export interface RunEndedEvent {
  readonly levelId: string;
  readonly victory: boolean;
  readonly reason: EndReason;
  readonly stats: GameStats;
}

/**
 * Observer hooks invoked by ParadoxSimulation at key lifecycle points.
 * Implementations are strictly passive so they cannot break deterministic replay.
 */
export interface ProgressionHooks {
  onRunStarted?: (event: RunStartEvent) => void;
  onShardCollected?: (event: ShardCollectedEvent) => void;
  onTimelineCleared?: (event: TimelineClearedEvent) => void;
  onRunEnded?: (event: RunEndedEvent) => void;
}

export const NOOP_PROGRESSION_HOOKS: Readonly<ProgressionHooks> = Object.freeze({});
