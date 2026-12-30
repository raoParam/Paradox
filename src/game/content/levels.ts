import { abilityRegistry } from '../abilities.ts';
import { anomalyRegistry } from '../anomalies.ts';
import { cursedAbilityRegistry, type FractureConfig } from './fracture.ts';
import {
  containsPoint,
  getEffectivePlayArea,
  resolveArenaGeometry,
  type ArenaShape,
  type HexOrientation,
} from '../arena.ts';
import {
  checkNavigableReachability,
  sampleObstacleEnvelope,
} from '../obstacles.ts';
import {
  CLONE_PALETTE,
  GAME_CONFIG,
  type AbilityId,
  type AnomalyId,
  type Vec2,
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

export function formatCampaignArenaLabel(chapterOrder: number, episodeOrder: number): string {
  const ch = String(Math.max(1, Math.floor(chapterOrder))).padStart(2, '0');
  const ep = String(Math.max(1, Math.floor(episodeOrder))).padStart(2, '0');
  return `CH ${ch} · EP ${ep}`;
}

export interface LevelConfig {
  readonly id: string;
  readonly chapterId: string;
  readonly name: string;
  readonly subtitle: string;
  readonly order?: number;
  readonly difficulty?: 1 | 2 | 3 | 4 | 5;
  readonly isCampaign?: boolean;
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
    readonly shape?: ArenaShape;
    readonly width: number;
    readonly height: number;
    readonly margin: number;
    readonly radius?: number;
    readonly hexOrientation?: HexOrientation;
    readonly spawnHint?: Vec2;
    readonly displayLabel?: string;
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
  readonly fracture?: FractureConfig;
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
  const checkInt = (label: string, v: number, allowZero = false) => {
    checkPos(label, v, allowZero);
    if (Number.isFinite(v) && !Number.isInteger(v)) {
      errors.push(`${label} must be an integer (got ${v})`);
    }
  };
  const checkUniqueIds = (label: string, ids: readonly string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) {
        errors.push(`${label} contains duplicate id "${id}"`);
      }
      seen.add(id);
    }
  };

  if (!cfg.id || !/^[a-z0-9-]+$/.test(cfg.id)) {
    errors.push(`id must match /^[a-z0-9-]+$/ (got "${cfg.id}")`);
  }
  if (!cfg.chapterId) errors.push('chapterId is required');
  if (!cfg.name.trim()) errors.push('name is required');

  checkInt('player.maxHp', cfg.player.maxHp);
  checkPos('player.radius', cfg.player.radius);
  checkPos('player.speed', cfg.player.speed);
  checkPos('player.dashSpeed', cfg.player.dashSpeed);
  if (cfg.player.dashSpeed < cfg.player.speed) {
    errors.push('player.dashSpeed must be >= player.speed');
  }
  checkInt('player.dashDurationTicks', cfg.player.dashDurationTicks);
  checkInt('player.dashCooldownTicks', cfg.player.dashCooldownTicks, true);
  checkPos('player.attackRadius', cfg.player.attackRadius);
  if (cfg.player.attackRadius < cfg.player.radius) {
    errors.push('player.attackRadius must be >= player.radius');
  }
  checkInt('player.attackDurationTicks', cfg.player.attackDurationTicks);
  checkInt('player.attackCooldownTicks', cfg.player.attackCooldownTicks, true);
  checkInt('player.hitInvulnTicks', cfg.player.hitInvulnTicks, true);
  checkInt('player.spawnShieldTicks', cfg.player.spawnShieldTicks, true);

  checkInt('timeline.totalTimelines', cfg.timeline.totalTimelines);
  checkPos('timeline.durationSec', cfg.timeline.durationSec);
  checkInt('timeline.ticksPerSecond', cfg.timeline.ticksPerSecond);
  checkInt('timeline.shardsPerTimeline', cfg.timeline.shardsPerTimeline);
  checkPos('timeline.shardRadius', cfg.timeline.shardRadius);
  checkPos('timeline.shardPickupBonus', cfg.timeline.shardPickupBonus, true);
  checkInt('timeline.comboWindowTicks', cfg.timeline.comboWindowTicks, true);
  checkInt('timeline.transitionDurationTicks', cfg.timeline.transitionDurationTicks, true);
  checkInt('timeline.countdownTicksPerBeat', cfg.timeline.countdownTicksPerBeat, true);
  checkInt('timeline.anomaliesStartAtTimeline', cfg.timeline.anomaliesStartAtTimeline);
  if (cfg.timeline.anomaliesStartAtTimeline > cfg.timeline.totalTimelines + 1) {
    errors.push('timeline.anomaliesStartAtTimeline exceeds totalTimelines + 1');
  }
  const ticksPerTimeline = Math.round(cfg.timeline.durationSec * cfg.timeline.ticksPerSecond);
  if (ticksPerTimeline < cfg.timeline.ticksPerSecond) {
    errors.push('timeline duration must be at least 1 second');
  }

  checkPos('arena.width', cfg.arena.width);
  checkPos('arena.height', cfg.arena.height);
  checkPos('arena.margin', cfg.arena.margin, true);
  if (
    cfg.arena.shape !== undefined &&
    !['square', 'rect', 'circle', 'hex'].includes(cfg.arena.shape)
  ) {
    errors.push(`arena.shape is invalid (got "${String(cfg.arena.shape)}")`);
  }
  if (
    cfg.arena.hexOrientation !== undefined &&
    cfg.arena.hexOrientation !== 'pointy' &&
    cfg.arena.hexOrientation !== 'flat'
  ) {
    errors.push(`arena.hexOrientation must be "pointy" or "flat" (got "${String(cfg.arena.hexOrientation)}")`);
  }
  if (cfg.arena.radius !== undefined) {
    checkPos('arena.radius', cfg.arena.radius);
  }
  const arenaGeom = resolveArenaGeometry(cfg.arena, 0);
  const usableW = arenaGeom.halfW * 2;
  const usableH = arenaGeom.halfH * 2;
  if (usableW < cfg.player.radius * 8 || usableH < cfg.player.radius * 8) {
    errors.push('arena usable area is too small for player radius');
  }
  const minDim = Math.min(usableW, usableH);
  if (minDim < cfg.timeline.shardRadius * 8) {
    errors.push('arena usable area is too small for feasible shard placement');
  }
  if (cfg.timeline.shardsPerTimeline > 20) {
    errors.push('timeline.shardsPerTimeline exceeds feasible cap (20)');
  }
  const effArea = getEffectivePlayArea(arenaGeom);
  const approxSlots = Math.floor(effArea / Math.max(1, (cfg.timeline.shardRadius * 4) ** 2));
  if (cfg.timeline.shardsPerTimeline > approxSlots) {
    errors.push('arena cannot feasibly hold shardsPerTimeline with safe spacing');
  }
  if (cfg.arena.theme.clonePalette.length === 0) {
    errors.push('arena.theme.clonePalette must contain at least 1 color');
  }
  const t = cfg.arena.theme;
  if (!t.background.trim() || !t.floor.trim() || !t.wall.trim() || !t.player.trim() || !t.shard.trim()) {
    errors.push('arena.theme color fields must be non-empty strings');
  }

  checkPos('echo.radius', cfg.echo.radius);
  checkInt('echo.contactDamage', cfg.echo.contactDamage, true);
  checkInt('echo.attackDamage', cfg.echo.attackDamage, true);
  checkInt('echo.stunTicks', cfg.echo.stunTicks, true);
  checkInt('echo.trailLength', cfg.echo.trailLength, true);
  checkPos('echo.nearMissPadding', cfg.echo.nearMissPadding, true);
  checkInt('echo.nearMissCooldownTicks', cfg.echo.nearMissCooldownTicks, true);

  checkInt('scoring.perShard', cfg.scoring.perShard, true);
  checkInt('scoring.perComboBonus', cfg.scoring.perComboBonus, true);
  checkInt('scoring.perNearMiss', cfg.scoring.perNearMiss, true);
  checkInt('scoring.perCloneStun', cfg.scoring.perCloneStun, true);
  checkInt('scoring.perTimelineClear', cfg.scoring.perTimelineClear, true);
  checkInt('scoring.perVictoryHpBonus', cfg.scoring.perVictoryHpBonus, true);

  checkUniqueIds('pools.abilities', cfg.pools.abilities);
  for (const id of cfg.pools.abilities) {
    if (!abilityRegistry.has(id)) {
      errors.push(`pools.abilities references unknown ability "${id}"`);
    }
  }
  checkUniqueIds('pools.anomalies', cfg.pools.anomalies);
  for (const id of cfg.pools.anomalies) {
    if (!anomalyRegistry.has(id)) {
      errors.push(`pools.anomalies references unknown anomaly "${id}"`);
    }
  }

  if (cfg.fracture) {
    const f = cfg.fracture;
    if (f.abilityExhaustion?.enabled) {
      checkInt('fracture.abilityExhaustion.cycleLength', f.abilityExhaustion.cycleLength);
    }
    if (f.timeDebt?.enabled) {
      checkInt('fracture.timeDebt.hpCostPerBorrow', f.timeDebt.hpCostPerBorrow);
      checkPos('fracture.timeDebt.bonusSec', f.timeDebt.bonusSec);
      checkInt('fracture.timeDebt.maxUses', f.timeDebt.maxUses);
    }
    if (f.lastChance?.enabled) {
      checkPos('fracture.lastChance.survivalSec', f.lastChance.survivalSec);
      checkInt('fracture.lastChance.restoreHp', f.lastChance.restoreHp);
    }
    if (f.paradoxBoss?.enabled) {
      checkInt('fracture.paradoxBoss.baseHp', f.paradoxBoss.baseHp);
      checkInt('fracture.paradoxBoss.phases', f.paradoxBoss.phases);
    }
    if (f.cursedPool) {
      checkUniqueIds('fracture.cursedPool', f.cursedPool);
      for (const cid of f.cursedPool) {
        if (!cursedAbilityRegistry.has(cid)) {
          errors.push(`fracture.cursedPool references unknown cursed ability "${cid}"`);
        }
      }
    }
    if (f.obstacles) {
      const spawnX = cfg.arena.spawnHint?.x ?? arenaGeom.cx;
      const spawnY = cfg.arena.spawnHint?.y ?? arenaGeom.cy;
      const minGap = cfg.player.radius * 2 + 12;
      const staticObs: { x: number; y: number; radius: number }[] = [];

      for (let i = 0; i < f.obstacles.length; i++) {
        const obs = f.obstacles[i];
        checkPos(`fracture.obstacles[${i}].radius`, obs.radius);
        if (obs.motion) {
          checkInt(`fracture.obstacles[${i}].motion.periodTicks`, obs.motion.periodTicks);
          if (obs.motion.type === 'orbit') {
            checkPos(`fracture.obstacles[${i}].motion.orbitRadius`, obs.motion.orbitRadius);
          }
          const envelope = sampleObstacleEnvelope(obs, 12);
          for (const pt of envelope) {
            if (!containsPoint(arenaGeom, pt.x, pt.y, obs.radius)) {
              errors.push(`fracture.obstacles[${i}] moving path extends outside playable arena bounds`);
              break;
            }
          }
        } else {
          staticObs.push(obs);
          if (!containsPoint(arenaGeom, obs.x, obs.y, obs.radius)) {
            errors.push(`fracture.obstacles[${i}] extends outside playable arena bounds`);
          }
        }

        const spawnDist = Math.hypot(obs.x - spawnX, obs.y - spawnY);
        if (spawnDist < obs.radius + cfg.player.radius + 16) {
          errors.push(`fracture.obstacles[${i}] blocks player spawn point`);
        }

        for (let j = i + 1; j < f.obstacles.length; j++) {
          const other = f.obstacles[j];
          if (obs.motion || other.motion) continue; // Moving pairs may cross dynamically; validated by non-lethal slide
          const pairDist = Math.hypot(obs.x - other.x, obs.y - other.y);
          if (pairDist < obs.radius + other.radius) {
            errors.push(`fracture.obstacles[${i}] overlaps fracture.obstacles[${j}]`);
          } else if (pairDist - (obs.radius + other.radius) < minGap) {
            errors.push(`fracture.obstacles[${i}] and fracture.obstacles[${j}] leave a gap narrower than player passage (${minGap}px)`);
          }
        }
      }

      if (staticObs.length > 0 && errors.length === 0) {
        const reach = checkNavigableReachability(
          arenaGeom,
          staticObs,
          { x: spawnX, y: spawnY },
          cfg.player.radius
        );
        if (!reach.ok) {
          errors.push(`fracture.obstacles seal off playable arena area (reachable=${Math.round(reach.reachableRatio * 100)}%)`);
        }
      }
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
  name: 'Classic',
  subtitle: 'Six timelines. Fight your past.',
  difficulty: 4,
  isCampaign: false,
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
  name: 'Classic Mode',
  description: 'Original six-timeline paradox arena.',
  order: 0,
  levelIds: [BASELINE_LEVEL_ID],
});

export const levelRegistry = createRegistry<string, LevelConfig>('levels', [BASELINE_LEVEL_CONFIG]);
export const chapterRegistry = createRegistry<string, ChapterConfig>('chapters', [BASELINE_CHAPTER_CONFIG]);
