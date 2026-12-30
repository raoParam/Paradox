import { queryArenaBoundary, type ArenaGeometry } from './arena.ts';
import {
  areAnomaliesCompatible,
  type ArenaObstacle,
  type CursedAbilityId,
  type FractureConfig,
  cursedAbilityRegistry,
} from './content/fracture.ts';
import type { AbilityId, AnomalyId } from './types.ts';

export interface EchoFusionTelegraph {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  x: number;
  y: number;
  ticksRemaining: number;
  maxTicks: number;
}

export interface ParadoxBossEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  phase: 1 | 2 | 3;
  angle: number;
  active: boolean;
  attackCooldownTicks: number;
  hitFlashTicks: number;
}

/**
 * Pure runtime state & helpers for Phase 5 Reality Fracture mechanics.
 * Completely inactive when a LevelConfig omits `fracture`, guaranteeing
 * identical behaviour for Chapter 1 and Classic mode.
 */
export class FractureRuntime {
  public exhaustedAbilityIds: AbilityId[] = [];
  public timeDebtUses = 0;
  public lastChanceUsed = false;
  public lastChanceTicksRemaining = 0;
  public cursedVulnerabilityTicks = 0;
  public fusionCooldownTicks = 180;
  public fusionTelegraph: EchoFusionTelegraph | null = null;
  public secondaryAnomalyId: AnomalyId | null = null;
  public boss: ParadoxBossEntity | null = null;
  public equippedCursed: CursedAbilityId | null = null;
  public glassMirrorOriginalMaxHp: number | null = null;

  public reset(): void {
    this.exhaustedAbilityIds = [];
    this.timeDebtUses = 0;
    this.lastChanceUsed = false;
    this.lastChanceTicksRemaining = 0;
    this.cursedVulnerabilityTicks = 0;
    this.fusionCooldownTicks = 180;
    this.fusionTelegraph = null;
    this.secondaryAnomalyId = null;
    this.boss = null;
    this.equippedCursed = null;
    this.glassMirrorOriginalMaxHp = null;
  }

  /**
   * Ability Exhaustion: records an ability as spent for the current cycle.
   * Resets automatically once every candidate in the pool has been exhausted
   * or after `cycleLength` entries so progression never stalls.
   */
  public recordExhaustedAbility(
    id: AbilityId,
    fracture: FractureConfig | undefined,
    pool: readonly AbilityId[]
  ): void {
    if (!fracture?.abilityExhaustion?.enabled) return;
    if (!this.exhaustedAbilityIds.includes(id)) {
      this.exhaustedAbilityIds.push(id);
    }
    const cycleLen = Math.max(1, fracture.abilityExhaustion.cycleLength);
    const remaining = pool.filter((p) => !this.exhaustedAbilityIds.includes(p));
    if (remaining.length === 0 || this.exhaustedAbilityIds.length >= cycleLen) {
      this.exhaustedAbilityIds = [];
    }
  }

  public filterAvailableAbilities(
    pool: readonly AbilityId[],
    fracture: FractureConfig | undefined
  ): readonly AbilityId[] {
    if (!fracture?.abilityExhaustion?.enabled) return pool;
    const available = pool.filter((id) => !this.exhaustedAbilityIds.includes(id));
    return available.length > 0 ? available : pool;
  }

  /**
   * Deterministic reverse playback tick index when Reverse Timeline is active.
   */
  public resolvePlaybackTick(
    tick: number,
    frameCount: number,
    timeline: number,
    fracture: FractureConfig | undefined
  ): number {
    if (frameCount <= 0) return 0;
    const rev = fracture?.reverseTimeline;
    if (rev?.enabled && timeline >= rev.startAtTimeline) {
      return Math.max(0, Math.min(frameCount - 1, frameCount - 1 - tick));
    }
    return Math.max(0, Math.min(frameCount - 1, tick));
  }

  /**
   * Selects a compatible secondary anomaly for Anomaly Collision mode.
   */
  public pickSecondaryAnomaly(
    primaryId: AnomalyId | null,
    pool: readonly AnomalyId[],
    fracture: FractureConfig | undefined,
    rng: () => number
  ): AnomalyId | null {
    if (!primaryId || !fracture?.anomalyCollision?.enabled || fracture.anomalyCollision.maxSimultaneous < 2) {
      this.secondaryAnomalyId = null;
      return null;
    }
    const compatible = pool.filter((id) => areAnomaliesCompatible(primaryId, id));
    if (compatible.length === 0) {
      this.secondaryAnomalyId = null;
      return null;
    }
    const chosen = compatible[Math.floor(rng() * compatible.length) % compatible.length];
    this.secondaryAnomalyId = chosen;
    return chosen;
  }

  /**
   * Time Debt: exchanges HP for emergency bonus seconds with strict per-run limits.
   * Refuses self-KO (player HP must stay strictly > hpCostPerBorrow).
   */
  public canBorrowTime(currentHp: number, fracture: FractureConfig | undefined): boolean {
    const td = fracture?.timeDebt;
    if (!td?.enabled) return false;
    if (this.timeDebtUses >= td.maxUses) return false;
    return currentHp > td.hpCostPerBorrow;
  }

  public borrowTime(currentHp: number, fracture: FractureConfig | undefined): {
    ok: boolean;
    hpCost: number;
    bonusSec: number;
  } {
    if (!this.canBorrowTime(currentHp, fracture) || !fracture?.timeDebt) {
      return { ok: false, hpCost: 0, bonusSec: 0 };
    }
    this.timeDebtUses += 1;
    return {
      ok: true,
      hpCost: fracture.timeDebt.hpCostPerBorrow,
      bonusSec: fracture.timeDebt.bonusSec,
    };
  }

  /**
   * Last Chance: single emergency survival window per run.
   */
  public tryActivateLastChance(
    fracture: FractureConfig | undefined,
    ticksPerSecond: number
  ): { activated: boolean; restoreHp: number; durationTicks: number } {
    const lc = fracture?.lastChance;
    if (!lc?.enabled || this.lastChanceUsed) {
      return { activated: false, restoreHp: 0, durationTicks: 0 };
    }
    this.lastChanceUsed = true;
    const durationTicks = Math.max(60, Math.round(lc.survivalSec * ticksPerSecond));
    this.lastChanceTicksRemaining = durationTicks;
    return {
      activated: true,
      restoreHp: lc.restoreHp,
      durationTicks,
    };
  }

  /**
   * Activates a Cursed Ability from the registry, returning its drawback parameters.
   */
  public applyCursedAbility(
    id: CursedAbilityId,
    currentHp: number,
    maxHp: number
  ): { hpAfter: number; maxHpAfter: number; incomingDamageMult: number; scoreMultBonus: number } {
    const def = cursedAbilityRegistry.get(id);
    this.equippedCursed = id;
    let hpAfter = currentHp;
    let maxHpAfter = maxHp;

    if (def.hpCost) {
      hpAfter = Math.max(1, currentHp - def.hpCost);
    }
    if (def.maxHpPenaltyRatio) {
      maxHpAfter = Math.max(10, Math.round(maxHp * (1 - def.maxHpPenaltyRatio)));
      hpAfter = Math.min(hpAfter, maxHpAfter);
    }
    if (def.incomingDamageMult && def.incomingDamageMult > 1) {
      this.cursedVulnerabilityTicks = 360; // 6s @ 60Hz
    }
    return {
      hpAfter,
      maxHpAfter,
      incomingDamageMult: def.incomingDamageMult ?? 1,
      scoreMultBonus: def.scoreMultBonus ?? 0,
    };
  }

  /**
   * Spawns the 3-phase Paradox Boss when enabled on the final timeline.
   */
  public spawnBossIfNeeded(
    fracture: FractureConfig | undefined,
    spawnX: number,
    spawnY: number
  ): ParadoxBossEntity | null {
    const cfg = fracture?.paradoxBoss;
    if (!cfg?.enabled) {
      this.boss = null;
      return null;
    }
    this.boss = {
      x: spawnX,
      y: spawnY - 120,
      vx: 0,
      vy: 0,
      hp: cfg.baseHp,
      maxHp: cfg.baseHp,
      radius: 30,
      phase: 1,
      angle: Math.PI / 2,
      active: true,
      attackCooldownTicks: 90,
      hitFlashTicks: 0,
    };
    return this.boss;
  }

  public damageBoss(amount: number): { defeated: boolean; phaseChanged: boolean; phase: 1 | 2 | 3 } {
    if (!this.boss || !this.boss.active) {
      return { defeated: false, phaseChanged: false, phase: 1 };
    }
    const prevPhase = this.boss.phase;
    this.boss.hp = Math.max(0, this.boss.hp - Math.max(0, amount));
    this.boss.hitFlashTicks = 8;

    const ratio = this.boss.hp / Math.max(1, this.boss.maxHp);
    const nextPhase: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
    this.boss.phase = nextPhase;

    if (this.boss.hp <= 0) {
      this.boss.active = false;
      return { defeated: true, phaseChanged: nextPhase !== prevPhase, phase: nextPhase };
    }
    return { defeated: false, phaseChanged: nextPhase !== prevPhase, phase: nextPhase };
  }

  /**
   * Resolves circle collision between an entity and solid arena obstacles.
   * When `arenaGeom` is supplied, iteratively projects against obstacles and the
   * active arena boundary so corner/shrinking-wall interactions never push the
   * entity outside playable containment.
   */
  public resolveObstacles(
    x: number,
    y: number,
    radius: number,
    obstacles?: readonly ArenaObstacle[],
    arenaGeom?: ArenaGeometry
  ): { x: number; y: number } {
    if (!obstacles || obstacles.length === 0) {
      if (arenaGeom) {
        const contact = queryArenaBoundary(arenaGeom, x, y, radius);
        return { x: contact.closest.x, y: contact.closest.y };
      }
      return { x, y };
    }
    let nx = x;
    let ny = y;
    const maxIters = arenaGeom ? 4 : 1;

    for (let iter = 0; iter < maxIters; iter++) {
      const startX = nx;
      const startY = ny;

      for (const obs of obstacles) {
        const dx = nx - obs.x;
        const dy = ny - obs.y;
        const minDist = radius + obs.radius;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          if (dist <= 1e-6) {
            if (arenaGeom) {
              // Push away from obstacle toward arena center to avoid driving into walls
              const toCx = arenaGeom.cx - obs.x;
              const toCy = arenaGeom.cy - obs.y;
              const toCLen = Math.hypot(toCx, toCy);
              if (toCLen > 1e-6) {
                nx += (toCx / toCLen) * minDist;
                ny += (toCy / toCLen) * minDist;
              } else {
                nx += minDist;
              }
            } else {
              nx += minDist;
            }
          } else {
            const push = minDist - dist;
            nx += (dx / dist) * push;
            ny += (dy / dist) * push;
          }
        }
      }

      if (arenaGeom) {
        const contact = queryArenaBoundary(arenaGeom, nx, ny, radius);
        if (!contact.inside) {
          nx = contact.closest.x;
          ny = contact.closest.y;
        }
      }

      if (Math.hypot(nx - startX, ny - startY) < 1e-4) break;
    }

    // Final hard guarantee: never return a position outside arena containment
    if (arenaGeom) {
      const finalContact = queryArenaBoundary(arenaGeom, nx, ny, radius);
      if (!finalContact.inside) {
        nx = finalContact.closest.x;
        ny = finalContact.closest.y;
      }
    }

    return { x: nx, y: ny };
  }

  /**
   * Ensures a shard position is clear of all environmental obstacles.
   */
  public isPointClearOfObstacles(
    x: number,
    y: number,
    padding: number,
    obstacles?: readonly ArenaObstacle[]
  ): boolean {
    if (!obstacles || obstacles.length === 0) return true;
    for (const obs of obstacles) {
      if (Math.hypot(x - obs.x, y - obs.y) < obs.radius + padding) return false;
    }
    return true;
  }

  /**
   * Steps Echo Fusion telegraph & fires fused midpoint pulse when ready.
   */
  public stepEchoFusion(
    fracture: FractureConfig | undefined,
    activeClones: readonly { x: number; y: number; active: boolean }[]
  ): { firedAt: { x: number; y: number } | null } {
    const cfg = fracture?.echoFusion;
    if (!cfg?.enabled) {
      this.fusionTelegraph = null;
      return { firedAt: null };
    }
    const living = activeClones.filter((c) => c.active);
    if (living.length < cfg.minClones) {
      this.fusionTelegraph = null;
      return { firedAt: null };
    }
    if (this.fusionTelegraph) {
      this.fusionTelegraph.ticksRemaining -= 1;
      if (this.fusionTelegraph.ticksRemaining <= 0) {
        const pt = { x: this.fusionTelegraph.x, y: this.fusionTelegraph.y };
        this.fusionTelegraph = null;
        this.fusionCooldownTicks = cfg.intervalTicks;
        return { firedAt: pt };
      }
      return { firedAt: null };
    }
    this.fusionCooldownTicks -= 1;
    if (this.fusionCooldownTicks <= 0) {
      const a = living[0];
      const b = living[living.length - 1];
      this.fusionTelegraph = {
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        ticksRemaining: cfg.telegraphTicks,
        maxTicks: cfg.telegraphTicks,
      };
    }
    return { firedAt: null };
  }
}
