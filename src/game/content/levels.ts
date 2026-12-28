import { abilityRegistry } from '../abilities.ts';
import { anomalyRegistry } from '../anomalies.ts';
import {
  CLONE_PALETTE,
  GAME_CONFIG,
  type AbilityId,
  type AnomalyId,
} from '../types.ts';
import { createRegistry } from './registry.ts';

export interface ArenaThemeConfig {
  readonly background: string;
  readonly floor: string;
  readonly wall: string;
  readonly player: string;
  readonly shard: string;
  readonly clonePalette: readonly string[];
}

export interface LevelConfig {
  readonly id: string;
  readonly chapterId: string;
  readonly name: string;
  readonly subtitle: string;
  readonly player: {
    readonly maxHp: number;
    readonly radius: number;
    readonly speed: number;
    readonly dashSpeed: number;
    readonly dashDurationTicks: number;
    readonly dashCooldownTicks: number;
    readonly attackRadius: number;
    readonly attackDurationTicks: number;
    readonly attackCooldownTicks: number;
    readonly hitInvulnTicks: number;
    readonly spawnShieldTicks: number;
  };
  readonly timeline: {
    readonly totalTimelines: number;
    readonly durationSec: number;
    readonly ticksPerSecond: number;
    readonly shardsPerTimeline: number;
    readonly shardRadius: number;
    readonly shardPickupBonus: number;
    readonly comboWindowTicks: number;
    readonly transitionDurationTicks: number;
    readonly countdownTicksPerBeat: number;
    readonly anomaliesStartAtTimeline: number;
  };
  readonly arena: {
    readonly width: number;
    readonly height: number;
    readonly margin: number;
    readonly theme: ArenaThemeConfig;
  };
  readonly echo: {
    readonly radius: number;
    readonly contactDamage: number;
    readonly attackDamage: number;
    readonly stunTicks: number;
    readonly trailLength: number;
    readonly nearMissPadding: number;
    readonly nearMissCooldownTicks: number;
  };
  readonly scoring: {
    readonly perShard: number;
    readonly perComboBonus: number;
    readonly perNearMiss: number;
    readonly perCloneStun: number;
    readonly perTimelineClear: number;
    readonly perVictoryHpBonus: number;
  };
  readonly pools: {
    readonly abilities: readonly AbilityId[];
    readonly anomalies: readonly AnomalyId[];
  };
}

export interface ChapterConfig {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly order: number;
  readonly levelIds: readonly string[];
}

export interface LevelValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export function validateLevelConfig(cfg: LevelConfig): LevelValidationResult {
  const errors: string[] = [];
  const checkPos = (label: string, v: number, allowZero = false) => {
    if (!Number.isFinite(v) || (allowZero ? v < 0 : v <= 0)) {
      errors.push(`${label} must be ${allowZero ? '>= 0' : '> 0'} (got ${v})`);
    }
  };

  if (!cfg.id || !/^[a-z0-9-]+$/.test(cfg.id)) {
    errors.push(`id must match /^[a-z0-9-]+$/ (got "${cfg.id}")`);
  }
  if (!cfg.chapterId) errors.push('chapterId is required');
  if (!cfg.name.trim()) errors.push('name is required');

  checkPos('player.maxHp', cfg.player.maxHp);
  checkPos('player.radius', cfg.player.radius);
  checkPos('player.speed', cfg.player.speed);
  checkPos('player.dashSpeed', cfg.player.dashSpeed);
  checkPos('player.dashDurationTicks', cfg.player.dashDurationTicks);
  checkPos('player.dashCooldownTicks', cfg.player.dashCooldownTicks, true);
  checkPos('player.attackRadius', cfg.player.attackRadius);
  checkPos('player.attackDurationTicks', cfg.player.attackDurationTicks);
  checkPos('player.attackCooldownTicks', cfg.player.attackCooldownTicks, true);
  checkPos('player.hitInvulnTicks', cfg.player.hitInvulnTicks, true);
  checkPos('player.spawnShieldTicks', cfg.player.spawnShieldTicks, true);

  checkPos('timeline.totalTimelines', cfg.timeline.totalTimelines);
  checkPos('timeline.durationSec', cfg.timeline.durationSec);
  checkPos('timeline.ticksPerSecond', cfg.timeline.ticksPerSecond);
  checkPos('timeline.shardsPerTimeline', cfg.timeline.shardsPerTimeline);
  checkPos('timeline.shardRadius', cfg.timeline.shardRadius);
  checkPos('timeline.comboWindowTicks', cfg.timeline.comboWindowTicks, true);
  checkPos('timeline.transitionDurationTicks', cfg.timeline.transitionDurationTicks, true);
  checkPos('timeline.countdownTicksPerBeat', cfg.timeline.countdownTicksPerBeat, true);
  checkPos('timeline.anomaliesStartAtTimeline', cfg.timeline.anomaliesStartAtTimeline);

  checkPos('arena.width', cfg.arena.width);
  checkPos('arena.height', cfg.arena.height);
  checkPos('arena.margin', cfg.arena.margin, true);
  const usableW = cfg.arena.width - cfg.arena.margin * 2;
  const usableH = cfg.arena.height - cfg.arena.margin * 2;
  if (usableW < cfg.player.radius * 8 || usableH < cfg.player.radius * 8) {
    errors.push('arena usable area is too small for player radius');
  }
  if (cfg.arena.theme.clonePalette.length === 0) {
    errors.push('arena.theme.clonePalette must contain at least 1 color');
  }

  checkPos('echo.radius', cfg.echo.radius);
  checkPos('echo.contactDamage', cfg.echo.contactDamage, true);
  checkPos('echo.attackDamage', cfg.echo.attackDamage, true);
  checkPos('echo.stunTicks', cfg.echo.stunTicks, true);
  checkPos('echo.trailLength', cfg.echo.trailLength, true);
  checkPos('echo.nearMissPadding', cfg.echo.nearMissPadding, true);
  checkPos('echo.nearMissCooldownTicks', cfg.echo.nearMissCooldownTicks, true);

  checkPos('scoring.perShard', cfg.scoring.perShard, true);
  checkPos('scoring.perComboBonus', cfg.scoring.perComboBonus, true);
  checkPos('scoring.perNearMiss', cfg.scoring.perNearMiss, true);
  checkPos('scoring.perCloneStun', cfg.scoring.perCloneStun, true);
  checkPos('scoring.perTimelineClear', cfg.scoring.perTimelineClear, true);
  checkPos('scoring.perVictoryHpBonus', cfg.scoring.perVictoryHpBonus, true);

  for (const id of cfg.pools.abilities) {
    if (!abilityRegistry.has(id)) {
      errors.push(`pools.abilities references unknown ability "${id}"`);
    }
  }
  for (const id of cfg.pools.anomalies) {
    if (!anomalyRegistry.has(id)) {
      errors.push(`pools.anomalies references unknown anomaly "${id}"`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export const BASELINE_CHAPTER_ID = 'fracture-core';
export const BASELINE_LEVEL_ID = 'core-loop-v1';

/**
 * Exact baseline registration matching the shipped PARADOX Power & Chaos balance.
 * Every numeric value mirrors GAME_CONFIG directly to guarantee identical behavior.
 */
export const BASELINE_LEVEL_CONFIG: LevelConfig = Object.freeze({
  id: BASELINE_LEVEL_ID,
  chapterId: BASELINE_CHAPTER_ID,
  name: 'Core Loop',
  subtitle: 'Six timelines. Fight your past.',
  player: {
    maxHp: GAME_CONFIG.playerMaxHp,
    radius: GAME_CONFIG.playerRadius,
    speed: GAME_CONFIG.playerSpeed,
    dashSpeed: GAME_CONFIG.dashSpeed,
    dashDurationTicks: GAME_CONFIG.dashDurationTicks,
    dashCooldownTicks: GAME_CONFIG.dashCooldownTicks,
    attackRadius: GAME_CONFIG.attackRadius,
    attackDurationTicks: GAME_CONFIG.attackDurationTicks,
    attackCooldownTicks: GAME_CONFIG.attackCooldownTicks,
    hitInvulnTicks: GAME_CONFIG.hitInvulnTicks,
    spawnShieldTicks: GAME_CONFIG.spawnShieldTicks,
  },
  timeline: {
    totalTimelines: GAME_CONFIG.totalTimelines,
    durationSec: GAME_CONFIG.timelineDurationSec,
    ticksPerSecond: GAME_CONFIG.ticksPerSecond,
    shardsPerTimeline: GAME_CONFIG.shardsPerTimeline,
    shardRadius: GAME_CONFIG.shardRadius,
    shardPickupBonus: GAME_CONFIG.shardPickupBonus,
    comboWindowTicks: GAME_CONFIG.comboWindowTicks,
    transitionDurationTicks: GAME_CONFIG.transitionDurationTicks,
    countdownTicksPerBeat: GAME_CONFIG.countdownTicksPerBeat,
    anomaliesStartAtTimeline: 2,
  },
  arena: {
    width: GAME_CONFIG.arenaWidth,
    height: GAME_CONFIG.arenaHeight,
    margin: GAME_CONFIG.arenaMargin,
    theme: {
      background: '#05070a',
      floor: '#080b10',
      wall: '#1e293b',
      player: '#00f5a0',
      shard: '#fbbf24',
      clonePalette: [...CLONE_PALETTE],
    },
  },
  echo: {
    radius: GAME_CONFIG.cloneRadius,
    contactDamage: GAME_CONFIG.cloneContactDamage,
    attackDamage: GAME_CONFIG.cloneAttackDamage,
    stunTicks: GAME_CONFIG.cloneStunTicks,
    trailLength: GAME_CONFIG.cloneTrailLength,
    nearMissPadding: GAME_CONFIG.nearMissPadding,
    nearMissCooldownTicks: GAME_CONFIG.nearMissCooldownTicks,
  },
  scoring: {
    perShard: GAME_CONFIG.scorePerShard,
    perComboBonus: GAME_CONFIG.scorePerComboBonus,
    perNearMiss: GAME_CONFIG.scorePerNearMiss,
    perCloneStun: GAME_CONFIG.scorePerCloneStun,
    perTimelineClear: GAME_CONFIG.scorePerTimelineClear,
    perVictoryHpBonus: GAME_CONFIG.scorePerVictoryHpBonus,
  },
  pools: {
    abilities: abilityRegistry.ids(),
    anomalies: anomalyRegistry.ids(),
  },
});

export const BASELINE_CHAPTER_CONFIG: ChapterConfig = Object.freeze({
  id: BASELINE_CHAPTER_ID,
  name: 'Power & Chaos',
  description: 'Standard six-timeline paradox arena.',
  order: 1,
  levelIds: [BASELINE_LEVEL_ID],
});

export const levelRegistry = createRegistry<string, LevelConfig>('levels', [BASELINE_LEVEL_CONFIG]);
export const chapterRegistry = createRegistry<string, ChapterConfig>('chapters', [BASELINE_CHAPTER_CONFIG]);
