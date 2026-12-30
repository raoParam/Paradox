import {
  getAbilityDefinition,
  isOffensiveAbility,
  pickRandomAbilityCards,
} from './abilities.ts';
import { getAnomalyDefinition, pickAnomalyForLevel, type AnomalyDefinition } from './anomalies.ts';
import {
  resolveArenaGeometry,
  type ArenaGeometry,
} from './arena.ts';
import { SoundEngine } from './audio.ts';
import {
  beamHitsCircle,
  circlesOverlap,
  clampToArena,
  createSeededRng,
  distance,
  generateReachableShardPositions,
  normalizeVector,
  resolveArenaMovement,
  ringHitsCircle,
  type ArenaBounds,
} from './collision.ts';
import { getChapterForLevel } from './content/campaign.ts';
import {
  BASELINE_LEVEL_CONFIG,
  formatCampaignArenaLabel,
  levelRegistry,
  validateLevelConfig,
  type LevelConfig,
} from './content/levels.ts';
import {
  resolveObstaclesAtTick,
  type ResolvedObstacle,
} from './obstacles.ts';
import { resolveSafeSpawn } from './spawn.ts';
import {
  cursedAbilityRegistry,
  type CursedAbilityDef,
  type CursedAbilityId,
} from './content/fracture.ts';
import { NOOP_PROGRESSION_HOOKS, type ProgressionHooks } from './progression/contracts.ts';
import { InputController } from './input.ts';
import { FractureRuntime } from './fractureRuntime.ts';
import { ReplayEngine } from './replay.ts';
import { ArenaRenderer, type RenderState } from './renderer.ts';
import { loadSettings, recordHighScore, saveLastLobbyRecording } from './state.ts';
import {
  GAME_CONFIG,
  type AbilityCardOption,
  type AbilityId,
  type AnomalyId,
  type CloneEntity,
  type EndReason,
  type EnergyShard,
  type EnergyWave,
  type FloatingText,
  type GameScreen,
  type GameSettings,
  type GameStats,
  type GlitchPortalPair,
  type HudSnapshot,
  type LaserBeamEntity,
  type MeteorStrike,
  type Particle,
  type PlayerEntity,
  type PlayerHistoryPoint,
  type PlayerInput,
  type RecordedAbilityEvent,
  type TimeBombEntity,
  type Vec2,
} from './types.ts';

export interface EngineCallbacks {
  onHudUpdate?: (snapshot: HudSnapshot) => void;
  onScreenChange?: (screen: GameScreen, snapshot: HudSnapshot) => void;
}

/**
 * Pure simulation core (runnable headless in Node/Vitest without Canvas or DOM).
 * Holds all Power & Chaos systems: roguelike abilities, timeline anomalies, historical replay,
 * near-miss bonuses, shard combos, and strict timer-pause semantics.
 */
export class ParadoxSimulation {
  public readonly replay = new ReplayEngine();

  public screen: GameScreen = 'menu';
  public timeline = 1;
  public tickInTimeline = 0;
  public cloneTickInTimeline = 0;
  public totalTicksElapsed = 0;
  public transitionTicksRemaining = 0;
  public countdownTicksRemaining = 0;
  public lastCountdownBeat = 0;
  public hitstopTicks = 0;
  public timeSec = 0;
  public runSeed = 1337;

  // Player & entities
  public player: PlayerEntity;
  public playerTrail: Vec2[] = [];
  public playerHistory: PlayerHistoryPoint[] = [];
  public clones: CloneEntity[] = [];
  public waves: EnergyWave[] = [];
  public beams: LaserBeamEntity[] = [];
  public bombs: TimeBombEntity[] = [];
  public meteors: MeteorStrike[] = [];
  public portalPair: GlitchPortalPair | null = null;
  public shards: EnergyShard[] = [];
  public particles: Particle[] = [];
  public floatingTexts: FloatingText[] = [];

  // Roguelike abilities
  public activeAbilityId: AbilityId | null = null;
  public passiveAbilities: AbilityId[] = [];
  public abilityChoices: AbilityCardOption[] = [];
  public timeFreezeTicks = 0;
  public timeFreezeMaxTicks = 144;
  public ghostMaxTicks = 120;

  // Timeline anomalies
  public activeAnomaly: AnomalyDefinition | null = null;
  public previousAnomalyId: AnomalyId | null = null;
  public currentArenaInset = 0;
  public resolvedObstacles: ResolvedObstacle[] = [];
  private meteorSpawnTimer = 0;

  // Stats & juice
  public score = 0;
  public shardsCollectedTotal = 0;
  public shardsCollectedInTimeline = 0;
  public clonesDisabled = 0;
  public nearMisses = 0;
  public combo = 0;
  public comboTimerTicks = 0;
  public maxCombo = 0;
  public abilitiesUsed = 0;
  public damageTaken = 0;
  public dashesUsed = 0;
  public attacksUsed = 0;
  public timelinesSurvived = 0;
  public endReason: EndReason = null;
  public newHighScore = false;

  public shakeMagnitude = 0;
  public shakeX = 0;
  public shakeY = 0;
  public flashAlpha = 0;
  public flashColor = '#ff2e55';

  private nextWaveId = 1;
  private nextCloneId = 1;
  private nextBeamId = 1;
  private nextBombId = 1;
  private nextMeteorId = 1;
  private rng: () => number = createSeededRng(1337);
  private audio?: SoundEngine;
  public readonly level: LevelConfig;
  public readonly fracture = new FractureRuntime();
  public secondaryAnomaly: AnomalyDefinition | null = null;
  public timeDebtBonusTicks = 0;
  public cursedCooldownTicks = 0;
  public cursedCooldownMaxTicks = 1;
  public cursedChoices: CursedAbilityDef[] = [];
  public bossOvertimeUsed = false;
  public lastChanceTicksRemaining = 0;
  private hooks: ProgressionHooks;

  constructor(
    audio?: SoundEngine,
    options?: { levelConfig?: LevelConfig; progressionHooks?: ProgressionHooks }
  ) {
    this.audio = audio;
    const candidate = options?.levelConfig ?? BASELINE_LEVEL_CONFIG;
    const validation = validateLevelConfig(candidate);
    if (!validation.ok) {
      throw new Error(`Invalid LevelConfig "${candidate.id}": ${validation.errors.join('; ')}`);
    }
    this.level = candidate;
    this.hooks = options?.progressionHooks ?? NOOP_PROGRESSION_HOOKS;
    this.player = this.createFreshPlayer();
  }

  public setProgressionHooks(hooks: ProgressionHooks): void {
    this.hooks = hooks;
  }

  public get fixedDt(): number {
    return 1 / this.level.timeline.ticksPerSecond;
  }

  public get ticksPerTimeline(): number {
    return Math.round(this.level.timeline.durationSec * this.level.timeline.ticksPerSecond) + this.timeDebtBonusTicks;
  }

  public hasAnomaly(id: AnomalyId): boolean {
    return this.activeAnomaly?.id === id || this.secondaryAnomaly?.id === id;
  }

  public get arenaBounds(): ArenaBounds {
    return {
      shape: this.level.arena.shape ?? 'rect',
      width: this.level.arena.width,
      height: this.level.arena.height,
      margin: this.level.arena.margin,
      radius: this.level.arena.radius,
      hexOrientation: this.level.arena.hexOrientation,
      spawnHint: this.level.arena.spawnHint,
      displayLabel: this.level.arena.displayLabel,
    };
  }

  public getArenaGeometry(extraInset = this.currentArenaInset): ArenaGeometry {
    return resolveArenaGeometry(this.arenaBounds, extraInset);
  }

  public getArenaLabel(): string {
    if (this.level.arena.displayLabel) return this.level.arena.displayLabel;
    if (this.level.isCampaign && typeof this.level.order === 'number') {
      const ch = getChapterForLevel(this.level.id);
      const chOrder = ch?.order ?? 1;
      return formatCampaignArenaLabel(chOrder, this.level.order);
    }
    return '';
  }

  private getSpawnPoint(): Vec2 {
    return resolveSafeSpawn({
      geom: this.getArenaGeometry(0),
      entityRadius: this.level.player.radius,
      preferred: this.level.arena.spawnHint,
      obstacles: this.level.fracture?.obstacles,
      seed: this.runSeed,
    });
  }

  private createFreshPlayer(): PlayerEntity {
    const spawn = this.getSpawnPoint();
    return {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: this.level.player.radius,
      hp: this.level.player.maxHp,
      maxHp: this.level.player.maxHp,
      dashTicks: 0,
      dashCooldownTicks: 0,
      dashDirX: 0,
      dashDirY: -1,
      attackCooldownTicks: 0,
      abilityCooldownTicks: 0,
      abilityCooldownMaxTicks: 1,
      invulnTicks: 0,
      spawnShieldTicks: this.level.player.spawnShieldTicks,
      hitFlashTicks: 0,
      ghostTicks: 0,
      reflectCooldownTicks: 0,
      reflectReady: false,
    };
  }

  private getPassiveCount(id: AbilityId): number {
    let n = 0;
    for (const p of this.passiveAbilities) {
      if (p === id) n++;
    }
    return n;
  }

  private getEffectiveAttackCooldownTicks(): number {
    const magnetStacks = this.getPassiveCount('magnetic_field');
    const mult = 1 + Math.min(0.3, magnetStacks * 0.1);
    return Math.round(this.level.player.attackCooldownTicks * mult);
  }

  private getEffectiveAttackRadius(): number {
    const hasReflect = this.getPassiveCount('reflect') > 0;
    return hasReflect ? Math.round(this.level.player.attackRadius * 0.88) : this.level.player.attackRadius;
  }

  public startNewRun(seed?: number): void {
    this.runSeed = seed ?? Math.floor(Math.random() * 1_000_000_000);
    this.rng = createSeededRng(this.runSeed);
    this.replay.reset();
    this.fracture.reset();
    this.screen = 'playing';
    this.timeline = 1;
    this.tickInTimeline = 0;
    this.cloneTickInTimeline = 0;
    this.totalTicksElapsed = 0;
    this.hitstopTicks = 0;
    this.activeAbilityId = null;
    this.passiveAbilities = [];
    this.abilityChoices = [];
    this.cursedChoices = [];
    this.cursedCooldownTicks = 0;
    this.cursedCooldownMaxTicks = 1;
    this.bossOvertimeUsed = false;
    this.lastChanceTicksRemaining = 0;
    this.activeAnomaly = null;
    this.previousAnomalyId = null;
    this.currentArenaInset = 0;
    this.timeFreezeTicks = 0;
    this.score = 0;
    this.shardsCollectedTotal = 0;
    this.shardsCollectedInTimeline = 0;
    this.clonesDisabled = 0;
    this.nearMisses = 0;
    this.combo = 0;
    this.comboTimerTicks = 0;
    this.maxCombo = 0;
    this.abilitiesUsed = 0;
    this.damageTaken = 0;
    this.dashesUsed = 0;
    this.attacksUsed = 0;
    this.timelinesSurvived = 0;
    this.endReason = null;
    this.newHighScore = false;
    this.waves = [];
    this.beams = [];
    this.bombs = [];
    this.meteors = [];
    this.portalPair = null;
    this.clones = [];
    this.particles = [];
    this.floatingTexts = [];
    this.playerTrail = [];
    this.playerHistory = [];
    this.shakeMagnitude = 0;
    this.flashAlpha = 0;

    this.player = this.createFreshPlayer();
    this.beginTimeline(1, true);
    this.hooks.onRunStarted?.({ levelId: this.level.id, seed: this.runSeed });
  }

  public selectAbility(abilityId: AbilityId): boolean {
    if (this.screen !== 'ability_choice') return false;
    const valid = this.abilityChoices.some((c) => c.id === abilityId);
    if (!valid) return false;

    const def = getAbilityDefinition(abilityId);
    if (def.kind === 'active') {
      this.activeAbilityId = abilityId;
      this.player.abilityCooldownTicks = 0;
      this.player.abilityCooldownMaxTicks = Math.max(1, def.cooldownTicks);
    } else {
      this.passiveAbilities.push(abilityId);
      if (abilityId === 'reflect') {
        this.player.reflectReady = true;
        this.player.reflectCooldownTicks = 0;
      }
    }
    this.fracture.recordExhaustedAbility(
      abilityId,
      this.level.fracture,
      this.level.pools.abilities
    );

    this.abilityChoices = [];
    this.cursedChoices = [];
    this.screen = 'playing';
    this.audio?.playCardSelect();
    this.beginTimeline(this.timeline + 1, false);
    return true;
  }

  /** Helper used by deterministic tests to force an anomaly before a timeline starts. */
  public setForcedAnomaly(anomalyId: AnomalyId | null): void {
    this.activeAnomaly = anomalyId ? getAnomalyDefinition(anomalyId) : null;
    this.previousAnomalyId = anomalyId;
  }

  private beginTimeline(timelineNumber: number, isFirst: boolean, keepExistingAnomaly = false): void {
    this.timeline = timelineNumber;
    this.tickInTimeline = 0;
    this.cloneTickInTimeline = 0;
    this.shardsCollectedInTimeline = 0;
    this.waves = [];
    this.beams = [];
    this.bombs = [];
    this.meteors = [];
    this.portalPair = null;
    this.playerTrail = [];
    this.playerHistory = [];
    this.timeFreezeTicks = 0;
    this.currentArenaInset = 0;
    this.meteorSpawnTimer = 46;

    // Select a random anomaly from the level pool once anomaliesStartAtTimeline is reached
    if (timelineNumber >= this.level.timeline.anomaliesStartAtTimeline && !keepExistingAnomaly) {
      this.activeAnomaly = pickAnomalyForLevel(
        this.rng,
        this.previousAnomalyId,
        this.level.pools.anomalies
      );
      if (this.activeAnomaly) {
        this.previousAnomalyId = this.activeAnomaly.id;
      }
    } else if (isFirst) {
      this.activeAnomaly = null;
      this.previousAnomalyId = null;
    }

    this.transitionTicksRemaining = isFirst
      ? Math.floor(this.level.timeline.transitionDurationTicks * 0.65)
      : this.level.timeline.transitionDurationTicks;
    this.countdownTicksRemaining = this.level.timeline.countdownTicksPerBeat * 3;
    this.lastCountdownBeat = 4;

    // Reset player to center with spawn shield while keeping persistent HP
    const spawn = this.getSpawnPoint();
    this.player.x = spawn.x;
    this.player.y = spawn.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.dashTicks = 0;
    this.player.dashCooldownTicks = 0;
    this.player.attackCooldownTicks = 0;
    this.player.abilityCooldownTicks = 0;
    this.player.ghostTicks = 0;
    this.player.spawnShieldTicks = this.level.player.spawnShieldTicks;
    this.player.invulnTicks = 0;
    if (this.getPassiveCount('reflect') > 0) {
      this.player.reflectReady = true;
      this.player.reflectCooldownTicks = 0;
    }

    // Glitch portals setup
    if (this.activeAnomaly?.id === 'glitch_portals') {
      const angle = this.rng() * Math.PI * 2;
      const dist = 250;
      const a = clampToArena(
        spawn.x + Math.cos(angle) * dist,
        spawn.y + Math.sin(angle) * dist,
        36,
        0,
        this.arenaBounds
      );
      const b = clampToArena(
        spawn.x - Math.cos(angle) * dist,
        spawn.y - Math.sin(angle) * dist,
        36,
        0,
        this.arenaBounds
      );
      this.portalPair = {
        a,
        b,
        radius: this.activeAnomaly.portalRadius ?? 28,
        cooldownTicks: 0,
      };
    }

    // Spawn all recorded past timelines as synchronized, visually distinct clones
    this.clones = [];
    const totalRecorded = this.replay.getRecordingCount();
    const echoCap = this.level.fracture?.maxActiveEchoes ?? totalRecorded;
    const count = Math.min(totalRecorded, Math.max(0, echoCap));
    for (let i = 0; i < count; i++) {
      const startTick = this.fracture.resolvePlaybackTick(
        0,
        this.replay.getRecordings()[i]?.frames.length ?? 0,
        this.timeline,
        this.level.fracture
      );
      const firstFrame = this.replay.sample(i, startTick);
      this.clones.push({
        id: this.nextCloneId++,
        sourceTimeline: i + 1,
        x: firstFrame?.x ?? spawn.x,
        y: firstFrame?.y ?? spawn.y,
        vx: 0,
        vy: 0,
        angle: firstFrame?.angle ?? -Math.PI / 2,
        radius: this.level.echo.radius,
        isDashing: false,
        stunTicks: 0,
        hitFlashTicks: 0,
        active: Boolean(firstFrame),
        trail: [],
        nearMissCooldownTicks: 0,
        color: this.level.arena.theme.clonePalette[i % this.level.arena.theme.clonePalette.length],
      });
    }

    // Anomaly Collision secondary hazard & Paradox Boss on final timeline
    this.timeDebtBonusTicks = 0;
    const secId = this.fracture.pickSecondaryAnomaly(
      this.activeAnomaly?.id ?? null,
      this.level.pools.anomalies,
      this.level.fracture,
      this.rng
    );
    this.secondaryAnomaly = secId ? getAnomalyDefinition(secId) : null;
    if (this.timeline === this.level.timeline.totalTimelines) {
      this.fracture.spawnBossIfNeeded(this.level.fracture, spawn.x, spawn.y);
    } else {
      this.fracture.boss = null;
    }

    // Glitch portals setup (also supports Anomaly Collision secondary anomaly)
    if (!this.portalPair && this.hasAnomaly('glitch_portals')) {
      const angle = this.rng() * Math.PI * 2;
      const dist = 240;
      const a = clampToArena(spawn.x + Math.cos(angle) * dist, spawn.y + Math.sin(angle) * dist, 36, 0, this.arenaBounds);
      const b = clampToArena(spawn.x - Math.cos(angle) * dist, spawn.y - Math.sin(angle) * dist, 36, 0, this.arenaBounds);
      this.portalPair = { a, b, radius: 28, cooldownTicks: 0 };
    }

    // Guarantee reachable shard placement even under Shrinking Arena, Black Hole, or Obstacles!
    const maxShrinkInset = this.hasAnomaly('shrinking_arena')
      ? (this.activeAnomaly?.shrinkMaxInset ?? this.secondaryAnomaly?.shrinkMaxInset ?? 108)
      : 0;
    const shardOptions = {
      extraInset: maxShrinkInset,
      avoidCenterRadius: this.hasAnomaly('black_hole')
        ? (this.activeAnomaly?.blackHoleAvoidCenterRadius ?? this.secondaryAnomaly?.blackHoleAvoidCenterRadius ?? 145)
        : 0,
      bounds: this.arenaBounds,
      geometry: this.getArenaGeometry(maxShrinkInset),
      obstacles: this.level.fracture?.obstacles,
    };
    const shardPositions = generateReachableShardPositions(
      this.level.timeline.shardsPerTimeline,
      timelineNumber,
      spawn,
      this.runSeed,
      shardOptions
    );
    this.shards = shardPositions.map((pos, idx) => ({
      id: idx + 1,
      x: pos.x,
      y: pos.y,
      radius: this.level.timeline.shardRadius,
      collected: false,
      pulseOffset: idx * 2.1 + timelineNumber * 0.6,
    }));

    this.replay.startTimeline(timelineNumber);
    this.addShake(isFirst ? 3 : 8);
    this.spawnBurst(
      spawn.x,
      spawn.y,
      this.activeAnomaly?.accent ?? (isFirst ? '#00f5a0' : '#ff2e55'),
      isFirst ? 14 : 24,
      210
    );
    this.audio?.playTimelineShift();
  }

  public getCountdownValue(): number {
    if (this.transitionTicksRemaining > 0 || this.countdownTicksRemaining <= 0) return 0;
    return Math.ceil(this.countdownTicksRemaining / this.level.timeline.countdownTicksPerBeat);
  }

  public step(input: PlayerInput): void {
    const dt = this.fixedDt;
    this.timeSec += dt;

    // Pause everything on menu, paused, or roguelike card choice screens
    if (this.screen === 'paused' || this.screen === 'ability_choice') {
      return;
    }

    this.updateParticlesAndFeedback(dt);

    if (this.screen !== 'playing') return;

    if (this.hitstopTicks > 0) {
      this.hitstopTicks--;
      return;
    }

    // 1. Timeline / Anomaly transition banner (clock frozen)
    if (this.transitionTicksRemaining > 0) {
      this.transitionTicksRemaining--;
      return;
    }

    // 2. Short ready countdown: 3 · 2 · 1 · GO (clock frozen)
    if (this.countdownTicksRemaining > 0) {
      const beat = Math.ceil(this.countdownTicksRemaining / this.level.timeline.countdownTicksPerBeat);
      if (beat !== this.lastCountdownBeat && beat >= 1 && beat <= 3) {
        this.lastCountdownBeat = beat;
        this.audio?.playCountdownBeat(false);
      }
      this.countdownTicksRemaining--;
      if (this.countdownTicksRemaining === 0) {
        this.audio?.playCountdownBeat(true);
      }
      return;
    }

    // Combo decay
    if (this.comboTimerTicks > 0) {
      this.comboTimerTicks--;
      if (this.comboTimerTicks === 0) this.combo = 0;
    }

    // Shrinking arena wall inset advances smoothly over the timeline
    if (this.hasAnomaly('shrinking_arena')) {
      const maxInset = this.activeAnomaly?.shrinkMaxInset ?? this.secondaryAnomaly?.shrinkMaxInset ?? 108;
      const progress = Math.min(1, this.tickInTimeline / (this.ticksPerTimeline * 0.92));
      this.currentArenaInset = maxInset * progress;
    } else {
      this.currentArenaInset = 0;
    }

    // Time freeze state
    const isFrozen = this.timeFreezeTicks > 0;
    if (this.timeFreezeTicks > 0) this.timeFreezeTicks--;

    // Resolve deterministic obstacle positions for the active tick before movement & recording
    resolveObstaclesAtTick(
      this.level.fracture?.obstacles,
      this.tickInTimeline,
      this.resolvedObstacles
    );

    // 3. Update player movement, dash, pulse, and active ability (collision resolves BEFORE replay recording)
    const { dashTriggered, attackTriggered, abilityEvent } = this.updatePlayer(input, dt);

    if (this.cursedCooldownTicks > 0) this.cursedCooldownTicks--;
    if (this.fracture.cursedVulnerabilityTicks > 0) this.fracture.cursedVulnerabilityTicks--;
    if (this.lastChanceTicksRemaining > 0) {
      if (this.shardsCollectedInTimeline >= this.level.timeline.shardsPerTimeline) {
        this.lastChanceTicksRemaining = 0;
        this.spawnFloatingText(this.player.x, this.player.y - 36, 'LAST CHANCE SURVIVED!', '#00f5a0');
      } else {
        this.lastChanceTicksRemaining--;
        if (this.lastChanceTicksRemaining === 0) {
          this.finishRun('missed_shards', false);
          return;
        }
      }
    }

    // 4. Record exact player frame (sequential index ensures zero drift even during Time Freeze)
    const recordTick = this.replay.getActiveFrameCount();
    this.replay.recordFrame({
      tick: recordTick,
      x: this.player.x,
      y: this.player.y,
      vx: this.player.vx,
      vy: this.player.vy,
      angle: this.player.angle,
      isDashing: this.player.dashTicks > 0,
      dashTriggered,
      attackTriggered,
      abilityEvent,
    });

    // Save short rewind history buffer
    this.playerHistory.push({
      x: this.player.x,
      y: this.player.y,
      angle: this.player.angle,
      hp: this.player.hp,
    });
    if (this.playerHistory.length > 180) {
      this.playerHistory.shift();
    }

    // 5. Update glitch portals & magnetic shard pull
    this.updatePortals();
    this.updateMagneticShards(dt);

    // 6. Clones, Echo Fusion, Paradox Boss, and meteors pause cleanly while Time Freeze is active
    if (!isFrozen) {
      this.updateClones();
      this.updateMeteors();
      const fusion = this.fracture.stepEchoFusion(this.level.fracture, this.clones);
      if (fusion.firedAt) {
        this.waves.push({
          id: this.nextWaveId++,
          owner: 'clone',
          x: fusion.firedAt.x,
          y: fusion.firedAt.y,
          radius: 18,
          maxRadius: 175,
          ageTicks: 0,
          durationTicks: 22,
          hitIds: new Set<number>(),
          suppressed: false,
        });
        this.spawnBurst(fusion.firedAt.x, fusion.firedAt.y, '#fb7185', 14, 210);
        this.spawnFloatingText(fusion.firedAt.x, fusion.firedAt.y - 20, 'FUSION!', '#fb7185');
      }
      this.stepParadoxBoss();
      this.cloneTickInTimeline++;
    }

    // 7. Update radial waves, laser beams, and time bombs
    this.updateWaves(isFrozen);
    this.updateBeams(isFrozen);
    this.updateBombs(isFrozen);

    // 8. Check clone contact & near-miss bonuses
    if (!isFrozen) {
      this.checkCloneContactAndNearMiss();
    }

    // 9. Shard collection
    this.checkShardCollection();

    if (this.screen !== 'playing') return;

    // 10. Advance timeline clock
    this.tickInTimeline++;
    this.totalTicksElapsed++;

    if (this.tickInTimeline >= this.ticksPerTimeline) {
      this.completeTimeline();
    }
  }

  private updatePlayer(
    input: PlayerInput,
    dt: number
  ): {
    dashTriggered: boolean;
    attackTriggered: boolean;
    abilityEvent?: RecordedAbilityEvent;
  } {
    const p = this.player;
    if (p.dashCooldownTicks > 0) p.dashCooldownTicks--;
    if (p.attackCooldownTicks > 0) p.attackCooldownTicks--;
    if (p.abilityCooldownTicks > 0) p.abilityCooldownTicks--;
    if (p.invulnTicks > 0) p.invulnTicks--;
    if (p.spawnShieldTicks > 0) p.spawnShieldTicks--;
    if (p.hitFlashTicks > 0) p.hitFlashTicks--;
    if (p.ghostTicks > 0) p.ghostTicks--;

    if (this.getPassiveCount('reflect') > 0 && !p.reflectReady) {
      if (p.reflectCooldownTicks > 0) p.reflectCooldownTicks--;
      if (p.reflectCooldownTicks === 0) {
        p.reflectReady = true;
        this.spawnFloatingText(p.x, p.y - 30, 'REFLECT ON', '#a7f3d0');
      }
    }

    const move = normalizeVector(input.moveX, input.moveY);
    const hasMove = Math.hypot(move.x, move.y) > 0.05;
    if (hasMove) {
      p.angle = Math.atan2(move.y, move.x);
    }

    let dashTriggered = false;
    if (input.dashPressed && p.dashCooldownTicks === 0 && p.dashTicks === 0) {
      dashTriggered = true;
      p.dashTicks = this.level.player.dashDurationTicks;
      p.dashCooldownTicks = this.level.player.dashCooldownTicks;
      p.dashDirX = hasMove ? move.x : Math.cos(p.angle);
      p.dashDirY = hasMove ? move.y : Math.sin(p.angle);
      this.dashesUsed++;
      this.audio?.playDash();
      this.spawnBurst(p.x, p.y, '#00f5a0', 10, 170);
    }

    const speedBoost = p.ghostTicks > 0 ? 1.12 : 1;
    const isFrozenGround = this.hasAnomaly('frozen_ground');

    if (p.dashTicks > 0) {
      p.vx = p.dashDirX * this.level.player.dashSpeed;
      p.vy = p.dashDirY * this.level.player.dashSpeed;
      p.dashTicks--;
    } else if (isFrozenGround) {
      const accel = this.activeAnomaly?.iceAccelFactor ?? 0.14;
      const drag = this.activeAnomaly?.iceDrag ?? 0.935;
      const targetVx = move.x * this.level.player.speed * speedBoost;
      const targetVy = move.y * this.level.player.speed * speedBoost;
      if (hasMove) {
        p.vx += (targetVx - p.vx) * accel;
        p.vy += (targetVy - p.vy) * accel;
      } else {
        p.vx *= drag;
        p.vy *= drag;
      }
    } else {
      p.vx = move.x * this.level.player.speed * speedBoost;
      p.vy = move.y * this.level.player.speed * speedBoost;
    }

    // Black Hole anomaly pulls player gently inward (dash breaks free cleanly)
    let pullVx = 0;
    let pullVy = 0;
    if (this.hasAnomaly('black_hole') && p.dashTicks === 0 && p.ghostTicks === 0) {
      const geom = this.getArenaGeometry(this.currentArenaInset);
      const dx = geom.cx - p.x;
      const dy = geom.cy - p.y;
      const d = Math.hypot(dx, dy);
      const pullRadius =
        this.activeAnomaly?.blackHolePullRadius ??
        this.secondaryAnomaly?.blackHolePullRadius ??
        290;
      if (d > 14 && d < pullRadius) {
        const strength = 1 - d / pullRadius;
        const speed =
          (this.activeAnomaly?.blackHolePullSpeed ??
            this.secondaryAnomaly?.blackHolePullSpeed ??
            118) *
          (0.45 + strength * 0.7);
        pullVx = (dx / d) * speed;
        pullVy = (dy / d) * speed;
      }
    }

    const resolved = resolveArenaMovement(
      p.x,
      p.y,
      (p.vx + pullVx) * dt,
      (p.vy + pullVy) * dt,
      p.vx,
      p.vy,
      p.radius,
      this.getArenaGeometry(this.currentArenaInset),
      this.resolvedObstacles
    );
    p.x = resolved.x;
    p.y = resolved.y;
    if (resolved.collided && (this.hasAnomaly('frozen_ground') || resolved.obstacleCollided)) {
      p.vx = resolved.vx;
      p.vy = resolved.vy;
    }

    this.playerTrail.push({ x: p.x, y: p.y });
    if (this.playerTrail.length > this.level.echo.trailLength) {
      this.playerTrail.shift();
    }

    // Radial energy pulse
    let attackTriggered = false;
    if (input.attackPressed && p.attackCooldownTicks === 0 && p.ghostTicks === 0) {
      attackTriggered = true;
      p.attackCooldownTicks = this.getEffectiveAttackCooldownTicks();
      this.attacksUsed++;
      this.waves.push({
        id: this.nextWaveId++,
        owner: 'player',
        x: p.x,
        y: p.y,
        radius: p.radius,
        maxRadius: this.getEffectiveAttackRadius(),
        ageTicks: 0,
        durationTicks: this.level.player.attackDurationTicks,
        hitIds: new Set<number>(),
        suppressed: false,
      });
      this.audio?.playAttack();
      this.addShake(2.5);
    }

    // Active roguelike ability
    let abilityEvent: RecordedAbilityEvent | undefined;
    if (input.abilityPressed && this.activeAbilityId && p.abilityCooldownTicks === 0) {
      abilityEvent = this.activateEquippedAbility(this.activeAbilityId);
    }

    return { dashTriggered, attackTriggered, abilityEvent };
  }

  private activateEquippedAbility(id: AbilityId): RecordedAbilityEvent | undefined {
    const p = this.player;
    const def = getAbilityDefinition(id);
    if (def.kind !== 'active') return undefined;

    p.abilityCooldownMaxTicks = Math.max(1, def.cooldownTicks);
    p.abilityCooldownTicks = def.cooldownTicks;
    this.abilitiesUsed++;

    switch (id) {
      case 'rewind': {
        const back = def.rewindTicks ?? 108;
        const idx = Math.max(0, this.playerHistory.length - 1 - back);
        const snap = this.playerHistory[idx];
        if (snap) {
          this.spawnBurst(p.x, p.y, '#38bdf8', 14, 190);
          const safe = this.fracture.resolveObstacles(
            snap.x,
            snap.y,
            p.radius,
            this.resolvedObstacles,
            this.getArenaGeometry(this.currentArenaInset)
          );
          p.x = safe.x;
          p.y = safe.y;
          p.angle = snap.angle;
        }
        const heal = Math.min(def.rewindHeal ?? 12, p.maxHp - p.hp);
        if (heal > 0) {
          p.hp += heal;
          this.spawnFloatingText(p.x, p.y - 28, `+${heal} HP`, '#38bdf8');
        } else {
          this.spawnFloatingText(p.x, p.y - 28, 'REWIND', '#38bdf8');
        }
        p.invulnTicks = Math.max(p.invulnTicks, 30);
        this.spawnBurst(p.x, p.y, '#38bdf8', 14, 190);
        this.audio?.playRewind();
        this.addShake(4);
        return undefined;
      }

      case 'time_freeze': {
        this.timeFreezeMaxTicks = def.durationTicks;
        this.timeFreezeTicks = def.durationTicks;
        this.flashAlpha = 0.2;
        this.flashColor = '#67e8f9';
        this.spawnFloatingText(p.x, p.y - 30, 'TIME FROZEN', '#67e8f9');
        this.spawnBurst(p.x, p.y, '#67e8f9', 20, 240);
        this.audio?.playTimeFreeze();
        this.addShake(5);
        return undefined;
      }

      case 'ghost_mode': {
        this.ghostMaxTicks = def.durationTicks;
        p.ghostTicks = def.durationTicks;
        this.spawnFloatingText(p.x, p.y - 30, 'PHASED', '#c4b5fd');
        this.spawnBurst(p.x, p.y, '#c4b5fd', 14, 170);
        this.audio?.playGhost();
        return undefined;
      }

      case 'teleport': {
        const dist = def.teleportDistance ?? 215;
        this.spawnBurst(p.x, p.y, '#22d3ee', 14, 180);
        const dest = this.fracture.resolveObstacles(
          p.x + Math.cos(p.angle) * dist,
          p.y + Math.sin(p.angle) * dist,
          p.radius,
          this.resolvedObstacles,
          this.getArenaGeometry(this.currentArenaInset)
        );
        p.x = dest.x;
        p.y = dest.y;
        p.invulnTicks = Math.max(p.invulnTicks, 22);
        this.spawnBurst(p.x, p.y, '#22d3ee', 16, 200);
        this.spawnFloatingText(p.x, p.y - 26, 'BLINK', '#22d3ee');
        this.audio?.playTeleport();
        this.addShake(3);
        return undefined;
      }

      case 'laser_beam': {
        const event: RecordedAbilityEvent = {
          abilityId: 'laser_beam',
          x: p.x,
          y: p.y,
          angle: p.angle,
          range: def.range ?? 370,
          width: def.width ?? 24,
          durationTicks: def.beamDurationTicks ?? 18,
          damage: def.damage ?? 20,
          stunTicks: def.stunTicks ?? 168,
        };
        this.spawnLaserBeam(event, 'player', false);
        this.audio?.playLaser();
        this.addShake(4.5);
        return event;
      }

      case 'time_bomb': {
        const event: RecordedAbilityEvent = {
          abilityId: 'time_bomb',
          x: p.x,
          y: p.y,
          angle: p.angle,
          fuseTicks: def.fuseTicks ?? 72,
          blastRadius: def.blastRadius ?? 148,
          damage: def.damage ?? 24,
          stunTicks: def.stunTicks ?? 180,
        };
        this.spawnTimeBomb(event, 'player', false);
        this.audio?.playBombPlant();
        return event;
      }

      default:
        return undefined;
    }
  }

  private spawnLaserBeam(
    event: RecordedAbilityEvent,
    owner: 'player' | 'clone',
    suppressed: boolean,
    sourceCloneId?: number
  ): void {
    this.beams.push({
      id: this.nextBeamId++,
      owner,
      sourceCloneId,
      x: event.x,
      y: event.y,
      angle: event.angle,
      range: event.range ?? 370,
      width: event.width ?? 24,
      damage: event.damage,
      stunTicks: event.stunTicks,
      ageTicks: 0,
      durationTicks: event.durationTicks ?? 18,
      hitIds: new Set<number>(),
      suppressed,
    });
  }

  private spawnTimeBomb(
    event: RecordedAbilityEvent,
    owner: 'player' | 'clone',
    suppressed: boolean,
    sourceCloneId?: number
  ): void {
    const fuse = event.fuseTicks ?? 72;
    this.bombs.push({
      id: this.nextBombId++,
      owner,
      sourceCloneId,
      x: event.x,
      y: event.y,
      blastRadius: event.blastRadius ?? 148,
      fuseTicks: fuse,
      maxFuseTicks: fuse,
      detonated: false,
      blastAgeTicks: 0,
      blastDurationTicks: 18,
      damage: event.damage,
      stunTicks: event.stunTicks,
      hitIds: new Set<number>(),
      suppressed,
    });
  }

  private updateClones(): void {
    for (let i = 0; i < this.clones.length; i++) {
      const clone = this.clones[i];
      if (clone.stunTicks > 0) clone.stunTicks--;
      if (clone.hitFlashTicks > 0) clone.hitFlashTicks--;
      if (clone.nearMissCooldownTicks > 0) clone.nearMissCooldownTicks--;

      const recLen = this.replay.getRecordings()[i]?.frames.length ?? 0;
      const sampleTick = this.fracture.resolvePlaybackTick(
        this.cloneTickInTimeline,
        recLen,
        this.timeline,
        this.level.fracture
      );
      const frame = this.replay.sample(i, sampleTick);
      if (!frame) {
        clone.active = false;
        continue;
      }

      clone.active = true;
      clone.x = frame.x;
      clone.y = frame.y;
      clone.vx = frame.vx;
      clone.vy = frame.vy;
      clone.angle = frame.angle;
      clone.isDashing = frame.isDashing;

      clone.trail.push({ x: clone.x, y: clone.y });
      if (clone.trail.length > this.level.echo.trailLength) {
        clone.trail.shift();
      }

      if (frame.dashTriggered && clone.stunTicks === 0) {
        this.spawnBurst(clone.x, clone.y, clone.color, 7, 130);
      }

      if (frame.attackTriggered) {
        const suppressed = clone.stunTicks > 0;
        this.waves.push({
          id: this.nextWaveId++,
          owner: 'clone',
          sourceCloneId: clone.id,
          x: clone.x,
          y: clone.y,
          radius: clone.radius,
          maxRadius: this.level.player.attackRadius,
          ageTicks: 0,
          durationTicks: this.level.player.attackDurationTicks,
          hitIds: new Set<number>(),
          suppressed,
        });
        if (!suppressed) {
          this.audio?.playCloneAttack();
        }
      }

      // Replay exact historical offensive ability event with its ORIGINAL recorded parameters!
      if (frame.abilityEvent && isOffensiveAbility(frame.abilityEvent.abilityId)) {
        const suppressed = clone.stunTicks > 0;
        if (frame.abilityEvent.abilityId === 'laser_beam') {
          this.spawnLaserBeam(frame.abilityEvent, 'clone', suppressed, clone.id);
          if (!suppressed) this.audio?.playLaser();
        } else if (frame.abilityEvent.abilityId === 'time_bomb') {
          this.spawnTimeBomb(frame.abilityEvent, 'clone', suppressed, clone.id);
          if (!suppressed) this.audio?.playBombPlant();
        }
      }
    }
  }

  private stunClone(clone: CloneEntity, stunTicks: number, label?: string): void {
    const wasStunned = clone.stunTicks > 0;
    clone.stunTicks = Math.max(clone.stunTicks, stunTicks);
    clone.hitFlashTicks = 8;
    if (!wasStunned) {
      this.clonesDisabled++;
      this.score += this.level.scoring.perCloneStun;
      this.spawnFloatingText(
        clone.x,
        clone.y - 28,
        label ?? `+${this.level.scoring.perCloneStun}`,
        '#00f5a0'
      );
    }
    this.spawnBurst(clone.x, clone.y, '#94a3b8', 11, 180);
    this.audio?.playCloneStun();
    this.hitstopTicks = Math.max(this.hitstopTicks, 2);
    this.addShake(3.5);
  }

  private updateWaves(isFrozen: boolean): void {
    const alive: EnergyWave[] = [];
    for (const wave of this.waves) {
      if (isFrozen && wave.owner === 'clone') {
        alive.push(wave);
        continue;
      }

      wave.ageTicks++;
      const progress = wave.ageTicks / wave.durationTicks;
      wave.radius =
        this.level.player.radius +
        (wave.maxRadius - this.level.player.radius) * Math.min(1, progress);

      if (wave.owner === 'player') {
        for (const clone of this.clones) {
          if (!clone.active || wave.hitIds.has(clone.id)) continue;
          if (ringHitsCircle(wave.x, wave.y, wave.radius, clone.x, clone.y, clone.radius)) {
            wave.hitIds.add(clone.id);
            this.stunClone(clone, this.level.echo.stunTicks);
          }
        }
        const boss = this.fracture.boss;
        if (boss && boss.active && !wave.hitIds.has(-999)) {
          if (ringHitsCircle(wave.x, wave.y, wave.radius, boss.x, boss.y, boss.radius)) {
            wave.hitIds.add(-999);
            this.applyBossDamage(30);
          }
        }
      } else if (!wave.suppressed && !wave.hitIds.has(-1)) {
        if (
          ringHitsCircle(wave.x, wave.y, wave.radius, this.player.x, this.player.y, this.player.radius)
        ) {
          wave.hitIds.add(-1);
          this.handleIncomingHostileHit(this.level.echo.attackDamage, wave.sourceCloneId);
        }
      }

      if (wave.ageTicks < wave.durationTicks) alive.push(wave);
    }
    this.waves = alive;
  }

  private updateBeams(isFrozen: boolean): void {
    const alive: LaserBeamEntity[] = [];
    for (const beam of this.beams) {
      if (isFrozen && beam.owner === 'clone') {
        alive.push(beam);
        continue;
      }

      beam.ageTicks++;
      if (beam.owner === 'player' && !beam.suppressed) {
        for (const clone of this.clones) {
          if (!clone.active || beam.hitIds.has(clone.id)) continue;
          if (
            beamHitsCircle(
              beam.x,
              beam.y,
              beam.angle,
              beam.range,
              beam.width,
              clone.x,
              clone.y,
              clone.radius
            )
          ) {
            beam.hitIds.add(clone.id);
            this.stunClone(clone, beam.stunTicks, 'BEAM STUN');
          }
        }
      } else if (beam.owner === 'clone' && !beam.suppressed && !beam.hitIds.has(-1)) {
        if (
          beamHitsCircle(
            beam.x,
            beam.y,
            beam.angle,
            beam.range,
            beam.width,
            this.player.x,
            this.player.y,
            this.player.radius
          )
        ) {
          beam.hitIds.add(-1);
          this.handleIncomingHostileHit(beam.damage, beam.sourceCloneId);
        }
      }

      if (beam.ageTicks < beam.durationTicks) alive.push(beam);
    }
    this.beams = alive;
  }

  private updateBombs(isFrozen: boolean): void {
    const alive: TimeBombEntity[] = [];
    for (const bomb of this.bombs) {
      if (isFrozen && bomb.owner === 'clone') {
        alive.push(bomb);
        continue;
      }

      if (!bomb.detonated) {
        bomb.fuseTicks--;
        if (bomb.fuseTicks <= 0) {
          bomb.detonated = true;
          this.spawnBurst(
            bomb.x,
            bomb.y,
            bomb.owner === 'player' ? '#00f5a0' : '#fb7185',
            bomb.suppressed ? 6 : 20,
            250
          );
          if (!bomb.suppressed) {
            this.audio?.playBombExplode();
            this.addShake(7);
          }
        }
        alive.push(bomb);
        continue;
      }

      bomb.blastAgeTicks++;
      if (!bomb.suppressed) {
        if (bomb.owner === 'player') {
          for (const clone of this.clones) {
            if (!clone.active || bomb.hitIds.has(clone.id)) continue;
            if (circlesOverlap(bomb.x, bomb.y, bomb.blastRadius, clone.x, clone.y, clone.radius)) {
              bomb.hitIds.add(clone.id);
              this.stunClone(clone, bomb.stunTicks, 'BLAST STUN');
            }
          }
        } else if (!bomb.hitIds.has(-1)) {
          if (
            circlesOverlap(
              bomb.x,
              bomb.y,
              bomb.blastRadius,
              this.player.x,
              this.player.y,
              this.player.radius
            )
          ) {
            bomb.hitIds.add(-1);
            this.handleIncomingHostileHit(bomb.damage, bomb.sourceCloneId);
          }
        }
      }

      if (bomb.blastAgeTicks < bomb.blastDurationTicks) alive.push(bomb);
    }
    this.bombs = alive;
  }

  private updateMeteors(): void {
    const meteorDef =
      this.activeAnomaly?.id === 'meteor_shower'
        ? this.activeAnomaly
        : this.secondaryAnomaly?.id === 'meteor_shower'
          ? this.secondaryAnomaly
          : null;
    if (!meteorDef) return;
    const interval = meteorDef.meteorIntervalTicks ?? 82;
    const warnTicks = meteorDef.meteorWarnTicks ?? 68;
    const radius = meteorDef.meteorRadius ?? 56;
    const damage = meteorDef.meteorDamage ?? 18;

    this.meteorSpawnTimer--;
    if (this.meteorSpawnTimer <= 0) {
      this.meteorSpawnTimer = interval;
      // Place meteor inside safe arena bounds near or ahead of player
      const offsetAngle = this.rng() * Math.PI * 2;
      const offsetDist = 40 + this.rng() * 165;
      const target = clampToArena(
        this.player.x + Math.cos(offsetAngle) * offsetDist,
        this.player.y + Math.sin(offsetAngle) * offsetDist,
        radius + 10,
        this.currentArenaInset,
        this.arenaBounds
      );
      this.meteors.push({
        id: this.nextMeteorId++,
        x: target.x,
        y: target.y,
        radius,
        warnTicks,
        maxWarnTicks: warnTicks,
        impacted: false,
        impactAgeTicks: 0,
        impactDurationTicks: 18,
        hitPlayer: false,
      });
    }

    const alive: MeteorStrike[] = [];
    for (const m of this.meteors) {
      if (!m.impacted) {
        m.warnTicks--;
        if (m.warnTicks <= 0) {
          m.impacted = true;
          this.spawnBurst(m.x, m.y, '#fb7185', 16, 220);
          this.audio?.playMeteorImpact();
          this.addShake(6);
          if (circlesOverlap(m.x, m.y, m.radius, this.player.x, this.player.y, this.player.radius)) {
            m.hitPlayer = true;
            this.handleIncomingHostileHit(damage, undefined, false);
          }
        }
        alive.push(m);
        continue;
      }

      m.impactAgeTicks++;
      if (m.impactAgeTicks < m.impactDurationTicks) alive.push(m);
    }
    this.meteors = alive;
  }

  private updatePortals(): void {
    const pair = this.portalPair;
    if (!pair) return;
    if (pair.cooldownTicks > 0) {
      pair.cooldownTicks--;
      return;
    }

    const p = this.player;
    if (circlesOverlap(p.x, p.y, p.radius, pair.a.x, pair.a.y, pair.radius)) {
      const dest = clampToArena(pair.b.x, pair.b.y, p.radius, this.currentArenaInset, this.arenaBounds);
      p.x = dest.x;
      p.y = dest.y;
      pair.cooldownTicks = this.activeAnomaly?.portalCooldownTicks ?? 54;
      this.spawnBurst(pair.a.x, pair.a.y, '#22d3ee', 12, 160);
      this.spawnBurst(dest.x, dest.y, '#e879f9', 12, 160);
      this.audio?.playPortalWarp();
    } else if (circlesOverlap(p.x, p.y, p.radius, pair.b.x, pair.b.y, pair.radius)) {
      const dest = clampToArena(pair.a.x, pair.a.y, p.radius, this.currentArenaInset, this.arenaBounds);
      p.x = dest.x;
      p.y = dest.y;
      pair.cooldownTicks = this.activeAnomaly?.portalCooldownTicks ?? 54;
      this.spawnBurst(pair.b.x, pair.b.y, '#e879f9', 12, 160);
      this.spawnBurst(dest.x, dest.y, '#22d3ee', 12, 160);
      this.audio?.playPortalWarp();
    }
  }

  private updateMagneticShards(dt: number): void {
    const stacks = this.getPassiveCount('magnetic_field');
    if (stacks <= 0) return;
    const def = getAbilityDefinition('magnetic_field');
    const range = (def.magnetRange ?? 220) + (stacks - 1) * 50;
    const pullSpeed = (def.magnetPull ?? 210) + (stacks - 1) * 35;

    for (const shard of this.shards) {
      if (shard.collected) continue;
      const dx = this.player.x - shard.x;
      const dy = this.player.y - shard.y;
      const d = Math.hypot(dx, dy);
      if (d > 6 && d < range) {
        const next = clampToArena(
          shard.x + (dx / d) * pullSpeed * dt,
          shard.y + (dy / d) * pullSpeed * dt,
          shard.radius,
          this.currentArenaInset,
          this.arenaBounds
        );
        shard.x = next.x;
        shard.y = next.y;
      }
    }
  }

  private checkCloneContactAndNearMiss(): void {
    const p = this.player;
    for (const clone of this.clones) {
      if (!clone.active || clone.stunTicks > 0) continue;

      if (circlesOverlap(p.x, p.y, p.radius, clone.x, clone.y, clone.radius)) {
        this.handleIncomingHostileHit(this.level.echo.contactDamage, clone.id);
        break;
      }

      // Near-miss bonus when brushing dangerously close without getting hit
      if (
        clone.nearMissCooldownTicks === 0 &&
        p.spawnShieldTicks === 0 &&
        p.invulnTicks === 0 &&
        distance(p.x, p.y, clone.x, clone.y) <
          p.radius + clone.radius + this.level.echo.nearMissPadding
      ) {
        clone.nearMissCooldownTicks = this.level.echo.nearMissCooldownTicks;
        this.nearMisses++;
        this.score += this.level.scoring.perNearMiss;
        this.spawnFloatingText(p.x, p.y - 30, `NEAR MISS +${this.level.scoring.perNearMiss}`, '#e2e8f0');
        this.spawnBurst(
          (p.x + clone.x) * 0.5,
          (p.y + clone.y) * 0.5,
          '#e2e8f0',
          6,
          120
        );
        this.audio?.playNearMiss();
      }
    }
  }

  private handleIncomingHostileHit(
    amount: number,
    sourceCloneId?: number,
    allowReflect = true
  ): void {
    const p = this.player;
    if (p.invulnTicks > 0 || p.spawnShieldTicks > 0 || p.dashTicks > 0 || p.ghostTicks > 0) {
      return;
    }

    // Reflect passive negates incoming clone damage and sends a counter stun pulse!
    if (allowReflect && p.reflectReady && sourceCloneId !== undefined) {
      const def = getAbilityDefinition('reflect');
      p.reflectReady = false;
      p.reflectCooldownTicks = def.reflectCooldownTicks ?? 270;
      p.invulnTicks = 24;
      this.flashAlpha = 0.22;
      this.flashColor = '#a7f3d0';
      this.audio?.playReflect();
      this.spawnFloatingText(p.x, p.y - 30, 'REFLECT!', '#a7f3d0');
      this.waves.push({
        id: this.nextWaveId++,
        owner: 'player',
        x: p.x,
        y: p.y,
        radius: p.radius,
        maxRadius: this.level.player.attackRadius * 1.1,
        ageTicks: 0,
        durationTicks: 14,
        hitIds: new Set<number>(),
        suppressed: false,
        reflected: true,
      });
      const caster = this.clones.find((c) => c.id === sourceCloneId);
      if (caster && caster.active) {
        this.stunClone(caster, this.level.echo.stunTicks, 'REFLECTED');
      }
      return;
    }

    const finalAmount =
      this.fracture.cursedVulnerabilityTicks > 0
        ? Math.round(amount * 1.5)
        : amount;
    p.hp = Math.max(0, p.hp - finalAmount);
    p.invulnTicks = this.level.player.hitInvulnTicks;
    p.hitFlashTicks = 10;
    this.damageTaken += finalAmount;
    this.flashAlpha = 0.28;
    this.flashColor = '#ff2e55';
    this.hitstopTicks = 3;
    this.addShake(11);
    this.spawnBurst(p.x, p.y, '#ff2e55', 18, 250);
    this.spawnFloatingText(p.x, p.y - 26, `-${finalAmount}`, '#ff2e55');
    this.audio?.playPlayerHit();

    if (p.hp <= 0) {
      const lc = this.fracture.tryActivateLastChance(
        this.level.fracture,
        this.level.timeline.ticksPerSecond
      );
      if (lc.activated) {
        p.hp = Math.max(1, Math.min(p.maxHp, lc.restoreHp));
        p.invulnTicks = 90;
        this.lastChanceTicksRemaining = lc.durationTicks;
        this.timeDebtBonusTicks += lc.durationTicks;
        this.flashColor = '#22d3ee';
        this.flashAlpha = 0.35;
        this.spawnFloatingText(p.x, p.y - 44, 'LAST CHANCE!', '#22d3ee');
        return;
      }
      this.finishRun('hp_depleted', false);
    }
  }

  private checkShardCollection(): void {
    const p = this.player;
    for (const shard of this.shards) {
      if (shard.collected) continue;
      if (
        circlesOverlap(
          p.x,
          p.y,
          p.radius + this.level.timeline.shardPickupBonus,
          shard.x,
          shard.y,
          shard.radius
        )
      ) {
        shard.collected = true;
        this.shardsCollectedInTimeline++;
        this.shardsCollectedTotal++;

        // Shard combo system
        if (this.comboTimerTicks > 0) {
          this.combo++;
        } else {
          this.combo = 1;
        }
        this.comboTimerTicks = this.level.timeline.comboWindowTicks;
        this.maxCombo = Math.max(this.maxCombo, this.combo);

        this.hooks.onShardCollected?.({
          levelId: this.level.id,
          timeline: this.timeline,
          combo: this.combo,
          totalShards: this.shardsCollectedTotal,
        });

        const comboBonus = (this.combo - 1) * this.level.scoring.perComboBonus;
        const scoreMult = this.fracture.equippedCursed === 'glass_mirror' ? 1.25 : 1;
        const gain = Math.round((this.level.scoring.perShard + comboBonus) * scoreMult);
        this.score += gain;

        const locked = this.shardsCollectedInTimeline >= this.level.timeline.shardsPerTimeline;
        const label = locked
          ? this.combo >= 2
            ? `LOCKED x${this.combo}!`
            : 'LOCKED!'
          : this.combo >= 2
            ? `COMBO x${this.combo} +${gain}`
            : `+${gain}`;

        this.spawnBurst(shard.x, shard.y, '#fbbf24', 18, 220);
        this.spawnFloatingText(shard.x, shard.y - 22, label, '#fbbf24');
        this.addShake(2.5);
        this.audio?.playShard(this.combo, locked);
      }
    }
  }

  public triggerTimeDebt(): boolean {
    if (this.screen !== 'playing') return false;
    const res = this.fracture.borrowTime(this.player.hp, this.level.fracture);
    if (!res.ok) return false;
    this.player.hp = Math.max(1, this.player.hp - res.hpCost);
    this.damageTaken += res.hpCost;
    this.timeDebtBonusTicks += Math.round(res.bonusSec * this.level.timeline.ticksPerSecond);
    this.spawnFloatingText(this.player.x, this.player.y - 34, `+${res.bonusSec}S / -${res.hpCost} HP`, '#f59e0b');
    this.audio?.playCardSelect();
    return true;
  }

  public equipCursedAbility(id: CursedAbilityId): boolean {
    const pool = this.level.fracture?.cursedPool;
    if (!pool || !pool.includes(id)) return false;
    // Restore previous Glass Mirror max HP penalty before switching
    if (this.fracture.glassMirrorOriginalMaxHp !== null) {
      this.player.maxHp = this.fracture.glassMirrorOriginalMaxHp;
      this.fracture.glassMirrorOriginalMaxHp = null;
    }
    const def = cursedAbilityRegistry.get(id);
    this.fracture.equippedCursed = id;
    if (id === 'glass_mirror' && def.maxHpPenaltyRatio) {
      this.fracture.glassMirrorOriginalMaxHp = this.player.maxHp;
      this.player.maxHp = Math.max(10, Math.round(this.player.maxHp * (1 - def.maxHpPenaltyRatio)));
      this.player.hp = Math.min(this.player.hp, this.player.maxHp);
    }
    // Blood Surge HP cost applies strictly on cast inside triggerCursedAbility()
    this.cursedCooldownTicks = 0;
    this.cursedCooldownMaxTicks = Math.max(1, def.cooldownTicks ?? 1);
    return true;
  }

  public selectCursedAbilityChoice(id: CursedAbilityId): boolean {
    if (this.screen !== 'ability_choice') return false;
    if (!this.cursedChoices.some((c) => c.id === id)) return false;
    if (!this.equipCursedAbility(id)) return false;
    this.abilityChoices = [];
    this.cursedChoices = [];
    this.screen = 'playing';
    this.beginTimeline(this.timeline + 1, false);
    this.audio?.playCardSelect();
    return true;
  }

  public triggerCursedAbility(): boolean {
    if (this.screen !== 'playing' || !this.fracture.equippedCursed || this.cursedCooldownTicks > 0) {
      return false;
    }
    const id = this.fracture.equippedCursed;
    if (id === 'glass_mirror') return false; // passive
    const def = cursedAbilityRegistry.get(id);
    const applied = this.fracture.applyCursedAbility(id, this.player.hp, this.player.maxHp);
    this.player.hp = applied.hpAfter;
    this.player.maxHp = applied.maxHpAfter;
    if (id === 'blood_surge') {
      const cd = def?.cooldownTicks ?? 300;
      this.cursedCooldownTicks = cd;
      this.cursedCooldownMaxTicks = cd;
      this.waves.push({
        id: this.nextWaveId++,
        owner: 'player',
        x: this.player.x,
        y: this.player.y,
        radius: 20,
        maxRadius: 260,
        ageTicks: 0,
        durationTicks: 18,
        hitIds: new Set<number>(),
        suppressed: false,
      });
      this.spawnFloatingText(this.player.x, this.player.y - 32, 'BLOOD SURGE!', '#ef4444');
      return true;
    }
    if (id === 'fragile_chronos') {
      const cd = def?.cooldownTicks ?? 420;
      this.cursedCooldownTicks = cd;
      this.cursedCooldownMaxTicks = cd;
      this.timeFreezeTicks = Math.max(this.timeFreezeTicks, 240);
      this.spawnFloatingText(this.player.x, this.player.y - 32, 'FRAGILE CHRONOS!', '#a855f7');
      return true;
    }
    return false;
  }

  public applyBossDamage(amount: number): void {
    const boss = this.fracture.boss;
    if (!boss || !boss.active) return;
    const res = this.fracture.damageBoss(amount);
    this.score += 75;
    this.spawnBurst(boss.x, boss.y, '#fb7185', 14, 240);
    if (res.phaseChanged && !res.defeated) {
      this.spawnFloatingText(boss.x, boss.y - 48, `PHASE ${res.phase}!`, '#e879f9');
    }
    if (res.defeated) {
      if (this.shardsCollectedInTimeline >= this.level.timeline.shardsPerTimeline) {
        this.score += 1000 + this.player.hp * this.level.scoring.perVictoryHpBonus;
        this.timelinesSurvived = this.timeline;
        this.finishRun('survived', true);
      } else {
        this.score += 500;
        this.spawnFloatingText(boss.x, boss.y - 48, 'BOSS DEFEATED — COLLECT SHARDS!', '#fbbf24');
      }
    }
  }

  private stepParadoxBoss(): void {
    const boss = this.fracture.boss;
    if (!boss || !boss.active) return;
    if (boss.hitFlashTicks > 0) boss.hitFlashTicks--;

    const spawn = this.getSpawnPoint();
    const orbitSpeed = 0.015 + boss.phase * 0.008;
    const angle = this.totalTicksElapsed * orbitSpeed;
    const radius = 190 - (boss.phase - 1) * 28;
    boss.x = spawn.x + Math.cos(angle) * radius;
    boss.y = spawn.y + Math.sin(angle * (boss.phase === 3 ? 2 : 1)) * (radius * 0.72);
    boss.angle = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);

    if (circlesOverlap(boss.x, boss.y, boss.radius, this.player.x, this.player.y, this.player.radius)) {
      this.handleIncomingHostileHit(this.level.echo.contactDamage);
    }

    boss.attackCooldownTicks--;
    if (boss.attackCooldownTicks <= 0) {
      boss.attackCooldownTicks = Math.max(55, 130 - boss.phase * 24);
      const waveCount = boss.phase === 3 ? 2 : 1;
      for (let i = 0; i < waveCount; i++) {
        this.waves.push({
          id: this.nextWaveId++,
          owner: 'clone',
          x: boss.x,
          y: boss.y,
          radius: 22,
          maxRadius: 180 + boss.phase * 30,
          ageTicks: 0,
          durationTicks: 24,
          hitIds: new Set<number>(),
          suppressed: false,
        });
      }
    }
  }

  private completeTimeline(): void {
    if (this.shardsCollectedInTimeline < this.level.timeline.shardsPerTimeline) {
      const lc = this.fracture.tryActivateLastChance(
        this.level.fracture,
        this.level.timeline.ticksPerSecond
      );
      if (lc.activated) {
        this.player.hp = Math.max(this.player.hp, Math.min(this.player.maxHp, lc.restoreHp));
        this.lastChanceTicksRemaining = lc.durationTicks;
        this.timeDebtBonusTicks += lc.durationTicks;
        this.spawnFloatingText(this.player.x, this.player.y - 44, 'LAST CHANCE!', '#22d3ee');
        return;
      }
      this.finishRun('missed_shards', false);
      return;
    }

    // Mandatory Paradox Boss defeat before claiming victory on boss levels, with single bounded overtime
    if (this.timeline >= this.level.timeline.totalTimelines && this.fracture.boss && this.fracture.boss.active) {
      if (!this.bossOvertimeUsed) {
        this.bossOvertimeUsed = true;
        this.timeDebtBonusTicks += this.level.timeline.ticksPerSecond * 10;
        this.spawnFloatingText(this.fracture.boss.x, this.fracture.boss.y - 52, 'OVERTIME +10S — DEFEAT BOSS!', '#ef4444');
        return;
      }
      this.finishRun('missed_shards', false);
      return;
    }

    const committed = this.replay.commitTimeline();
    if (this.level.chapterId !== 'dev-arena-preview') {
      saveLastLobbyRecording(committed);
    }
    this.timelinesSurvived = this.timeline;
    this.score += this.level.scoring.perTimelineClear;
    this.hooks.onTimelineCleared?.({
      levelId: this.level.id,
      timeline: this.timeline,
      activeAbilityId: this.activeAbilityId,
      anomalyId: this.activeAnomaly?.id ?? null,
    });

    if (this.level.fracture?.abilityExhaustion?.enabled) {
      this.activeAbilityId = null;
      this.passiveAbilities = [];
      this.player.reflectReady = false;
      if (this.fracture.glassMirrorOriginalMaxHp !== null) {
        this.player.maxHp = this.fracture.glassMirrorOriginalMaxHp;
        this.fracture.glassMirrorOriginalMaxHp = null;
      }
      this.fracture.equippedCursed = null;
      this.fracture.cursedVulnerabilityTicks = 0;
      this.cursedCooldownTicks = 0;
    }

    if (this.timeline >= this.level.timeline.totalTimelines) {
      this.score += this.player.hp * this.level.scoring.perVictoryHpBonus;
      this.finishRun('survived', true);
      return;
    }

    // Pause gameplay and present 3 random roguelike ability cards from the level pool!
    const availablePool = this.fracture.filterAvailableAbilities(
      this.level.pools.abilities,
      this.level.fracture
    );
    this.abilityChoices = pickRandomAbilityCards(
      3,
      this.rng,
      this.activeAbilityId !== null,
      availablePool
    );
    const cursedPool = this.level.fracture?.cursedPool ?? [];
    this.cursedChoices = cursedPool
      .filter((cid) => cid !== this.fracture.equippedCursed)
      .map((cid) => cursedAbilityRegistry.get(cid))
      .filter((d): d is CursedAbilityDef => Boolean(d));

    if (this.abilityChoices.length === 0 && this.cursedChoices.length === 0) {
      // Empty or exhausted ability pool: advance cleanly instead of blocking progression
      this.beginTimeline(this.timeline + 1, false);
      return;
    }
    this.screen = 'ability_choice';
    this.audio?.playTimelineShift();
  }

  private finishRun(reason: EndReason, victory: boolean): void {
    this.endReason = reason;
    this.screen = victory ? 'victory' : 'gameover';
    this.flashAlpha = victory ? 0.25 : 0.36;
    this.flashColor = victory ? '#00f5a0' : '#ff2e55';
    this.addShake(victory ? 6 : 14);
    if (victory) this.audio?.playVictory();
    else this.audio?.playGameOver();

    const stats = this.getStats();
    if (this.level.chapterId === 'dev-arena-preview') {
      this.newHighScore = false;
    } else {
      const res = recordHighScore(stats, victory, {
        levelId: this.level.id,
        levelName: this.level.name,
        totalTimelines: this.level.timeline.totalTimelines,
      });
      this.newHighScore = res.isNewBest;
    }
    this.hooks.onRunEnded?.({
      levelId: this.level.id,
      victory,
      reason,
      stats,
    });
  }

  public addShake(amount: number): void {
    this.shakeMagnitude = Math.min(18, Math.max(this.shakeMagnitude, amount));
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    if (this.particles.length >= GAME_CONFIG.maxParticles) return;
    const allowed = Math.min(count, GAME_CONFIG.maxParticles - this.particles.length);
    for (let i = 0; i < allowed; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, allowed) + (Math.random() - 0.5) * 0.4;
      const sp = speed * (0.45 + Math.random() * 0.75);
      const life = 0.2 + Math.random() * 0.26;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.8 + Math.random() * 2.6,
        color,
        alpha: 0.95,
        life,
        maxLife: life,
        drag: 0.91,
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  private updateParticlesAndFeedback(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= p.drag;
      p.vy *= p.drag;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
    }

    if (this.shakeMagnitude > 0.1) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      this.shakeMagnitude *= 0.86;
    } else {
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.flashAlpha > 0.005) {
      this.flashAlpha *= 0.88;
    } else {
      this.flashAlpha = 0;
    }
  }

  public getStats(): GameStats {
    return {
      score: this.score,
      timelinesSurvived: this.timelinesSurvived,
      currentTimeline: this.timeline,
      totalTimeSec: this.totalTicksElapsed * this.fixedDt,
      shardsCollectedTotal: this.shardsCollectedTotal,
      shardsCollectedInTimeline: this.shardsCollectedInTimeline,
      clonesDisabled: this.clonesDisabled,
      nearMisses: this.nearMisses,
      maxCombo: this.maxCombo,
      abilitiesUsed: this.abilitiesUsed,
      damageTaken: this.damageTaken,
      dashesUsed: this.dashesUsed,
      attacksUsed: this.attacksUsed,
      hpRemaining: this.player.hp,
      endReason: this.endReason,
      newHighScore: this.newHighScore,
    };
  }

  public getHudSnapshot(): HudSnapshot {
    const remainingTicks = Math.max(0, this.ticksPerTimeline - this.tickInTimeline);
    const activeDef = this.activeAbilityId ? getAbilityDefinition(this.activeAbilityId) : null;
    const durationRatio =
      this.activeAbilityId === 'time_freeze' && this.timeFreezeTicks > 0
        ? this.timeFreezeTicks / Math.max(1, this.timeFreezeMaxTicks)
        : this.activeAbilityId === 'ghost_mode' && this.player.ghostTicks > 0
          ? this.player.ghostTicks / Math.max(1, this.ghostMaxTicks)
          : 0;

    return {
      screen: this.screen,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      timeline: this.timeline,
      totalTimelines: this.level.timeline.totalTimelines,
      timeRemainingSec: remainingTicks * this.fixedDt,
      timelineDurationSec: this.level.timeline.durationSec,
      totalElapsedSec: this.totalTicksElapsed * this.fixedDt,
      shardsCollected: this.shardsCollectedInTimeline,
      shardsRequired: this.level.timeline.shardsPerTimeline,
      attackCooldownRatio:
        this.player.attackCooldownTicks === 0
          ? 0
          : this.player.attackCooldownTicks / Math.max(1, this.getEffectiveAttackCooldownTicks()),
      dashCooldownRatio:
        this.player.dashCooldownTicks === 0
          ? 0
          : this.player.dashCooldownTicks / Math.max(1, this.level.player.dashCooldownTicks),
      activeAbilityId: this.activeAbilityId,
      activeAbilityName: activeDef?.name ?? '',
      activeAbilityIcon: activeDef?.icon ?? '',
      activeAbilityAccent: activeDef?.accent ?? '#38bdf8',
      activeAbilityCooldownRatio:
        this.player.abilityCooldownTicks / Math.max(1, this.player.abilityCooldownMaxTicks),
      activeAbilityDurationRatio: durationRatio,
      passiveAbilities: [...this.passiveAbilities],
      reflectReady: this.player.reflectReady,
      activeAnomaly: this.activeAnomaly
        ? {
            id: this.activeAnomaly.id,
            name: this.activeAnomaly.name,
            description: this.activeAnomaly.description,
            accent: this.activeAnomaly.accent,
            icon: this.activeAnomaly.icon,
          }
        : null,
      abilityChoices: this.abilityChoices,
      cursedChoices: this.cursedChoices.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
        accent: c.accent,
        effectText: c.effectText,
        drawbackText: c.drawbackText,
      })),
      cursedAbilityId: this.fracture.equippedCursed,
      cursedAbilityName: this.fracture.equippedCursed
        ? (cursedAbilityRegistry.get(this.fracture.equippedCursed)?.name ?? '')
        : '',
      cursedAbilityAccent: this.fracture.equippedCursed
        ? (cursedAbilityRegistry.get(this.fracture.equippedCursed)?.accent ?? '#ef4444')
        : '#ef4444',
      cursedCooldownRatio:
        this.cursedCooldownTicks === 0
          ? 0
          : this.cursedCooldownTicks / Math.max(1, this.cursedCooldownMaxTicks),
      cursedVulnerable: this.fracture.cursedVulnerabilityTicks > 0,
      timeDebtAvailable: Boolean(
        this.level.fracture?.timeDebt?.enabled &&
          this.fracture.timeDebtUses < this.level.fracture.timeDebt.maxUses &&
          this.player.hp > this.level.fracture.timeDebt.hpCostPerBorrow
      ),
      timeDebtUsesLeft: this.level.fracture?.timeDebt?.enabled
        ? Math.max(0, this.level.fracture.timeDebt.maxUses - this.fracture.timeDebtUses)
        : 0,
      timeDebtHpCost: this.level.fracture?.timeDebt?.hpCostPerBorrow ?? 0,
      timeDebtBonusSec: this.level.fracture?.timeDebt?.bonusSec ?? 0,
      lastChanceSecRemaining:
        this.lastChanceTicksRemaining > 0
          ? this.lastChanceTicksRemaining * this.fixedDt
          : 0,
      bossActive: Boolean(this.fracture.boss?.active),
      bossHp: this.fracture.boss?.hp ?? 0,
      bossMaxHp: this.fracture.boss?.maxHp ?? 0,
      bossPhase: this.fracture.boss?.phase ?? 0,
      combo: this.combo,
      activeClones: this.clones.filter((c) => c.active && c.stunTicks === 0).length,
      disabledClones: this.clones.filter((c) => c.active && c.stunTicks > 0).length,
      spawnShieldActive: this.player.spawnShieldTicks > 0,
      timeFrozen: this.timeFreezeTicks > 0,
      ghostActive: this.player.ghostTicks > 0,
      inTransition: this.transitionTicksRemaining > 0,
      countdownValue: this.getCountdownValue(),
      score: this.score,
      levelId: this.level.id,
      levelName: this.level.name,
      isCampaign: Boolean(this.level.isCampaign),
      stats: this.getStats(),
    };
  }
}

/**
 * Browser game loop host wiring fixed-timestep simulation, Canvas renderer, input, and audio.
 */
export class ParadoxEngine {
  public sim: ParadoxSimulation;
  public readonly input = new InputController();
  public readonly audio = new SoundEngine();
  private readonly renderer: ArenaRenderer;
  private settings: GameSettings;
  private callbacks: EngineCallbacks;
  private progressionHooks: ProgressionHooks = NOOP_PROGRESSION_HOOKS;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private lastReportedScreen: GameScreen = 'menu';
  private hudEmitCounter = 0;
  private detachWindowInput?: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: EngineCallbacks = {},
    levelConfig: LevelConfig = BASELINE_LEVEL_CONFIG,
    progressionHooks: ProgressionHooks = NOOP_PROGRESSION_HOOKS
  ) {
    this.callbacks = callbacks;
    this.progressionHooks = progressionHooks;
    this.settings = loadSettings();
    this.audio.configure(this.settings);
    this.sim = new ParadoxSimulation(this.audio, { levelConfig, progressionHooks });
    this.renderer = new ArenaRenderer(canvas);

    this.input.setPauseCallback(() => {
      if (this.sim.screen === 'playing') this.pause();
      else if (this.sim.screen === 'paused') this.resume();
    });

    this.input.setCardShortcutCallback((index) => {
      if (this.sim.screen === 'ability_choice' && this.sim.abilityChoices[index]) {
        this.chooseAbility(this.sim.abilityChoices[index].id);
      }
    });
  }

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public getLevel(): LevelConfig {
    return this.sim.level;
  }

  public setProgressionHooks(hooks: ProgressionHooks): void {
    this.progressionHooks = hooks;
    this.sim.setProgressionHooks(hooks);
  }

  public setLevel(levelOrId: string | LevelConfig): void {
    const resolved = typeof levelOrId === "string" ? levelRegistry.get(levelOrId) : levelOrId;
    const validation = validateLevelConfig(resolved);
    if (!validation.ok) {
      throw new Error(`Invalid LevelConfig "${resolved.id}": ${validation.errors.join("; ")}`);
    }
    this.input.clearAll();
    this.accumulator = 0;
    this.sim = new ParadoxSimulation(this.audio, {
      levelConfig: resolved,
      progressionHooks: this.progressionHooks,
    });
    this.renderer.setLevel(resolved);
    this.syncScreenAndHud(true);
  }

  public getRenderer(): ArenaRenderer {
    return this.renderer;
  }

  public updateSettings(next: GameSettings): void {
    const prevLow = this.settings.lowEffects;
    this.settings = { ...next };
    this.audio.configure(this.settings);
    if (prevLow !== this.settings.lowEffects) {
      this.renderer.resize(this.settings.lowEffects);
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.detachWindowInput = this.input.attachWindowListeners();
    this.lastTimestamp = performance.now();
    this.callbacks.onHudUpdate?.(this.sim.getHudSnapshot());
    this.callbacks.onScreenChange?.(this.sim.screen, this.sim.getHudSnapshot());
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachWindowInput?.();
    this.detachWindowInput = undefined;
  }

  public resize(): void {
    this.renderer.resize(this.settings.lowEffects);
  }

  public startGame(seed?: number): void {
    this.audio.unlock();
    this.audio.playGameEnter();
    this.input.clearAll();
    this.accumulator = 0;
    this.sim.startNewRun(seed);
    this.syncScreenAndHud(true);
  }

  public triggerTimeDebt(): boolean {
    const ok = this.sim.triggerTimeDebt();
    if (ok) this.syncScreenAndHud(true);
    return ok;
  }

  public triggerCursedAbility(): boolean {
    const ok = this.sim.triggerCursedAbility();
    if (ok) this.syncScreenAndHud(true);
    return ok;
  }

  public chooseCursedAbility(id: CursedAbilityId): void {
    this.audio.unlock();
    this.input.clearAll();
    this.accumulator = 0;
    if (this.sim.selectCursedAbilityChoice(id)) {
      this.lastTimestamp = performance.now();
      this.syncScreenAndHud(true);
    }
  }

  public chooseAbility(abilityId: AbilityId): void {
    this.audio.unlock();
    this.input.clearAll();
    this.accumulator = 0;
    if (this.sim.selectAbility(abilityId)) {
      this.lastTimestamp = performance.now();
      this.syncScreenAndHud(true);
    }
  }

  public pause(): void {
    if (this.sim.screen !== 'playing') return;
    this.sim.screen = 'paused';
    this.audio.playUiClick();
    this.input.clearAll();
    this.syncScreenAndHud(true);
  }

  public resume(): void {
    if (this.sim.screen !== 'paused') return;
    this.audio.unlock();
    this.audio.playUiClick();
    this.sim.screen = 'playing';
    this.lastTimestamp = performance.now();
    this.accumulator = 0;
    this.syncScreenAndHud(true);
  }

  public returnToMenu(): void {
    this.audio.playUiClick();
    this.input.clearAll();
    this.sim.screen = 'menu';
    this.syncScreenAndHud(true);
  }

  private readonly loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.max(0, Math.min(GAME_CONFIG.maxFrameDt, rawDt));

    if (this.sim.screen === 'playing') {
      this.accumulator += dt;
      while (this.accumulator >= this.sim.fixedDt) {
        const input = this.input.consumeInput();
        this.sim.step(input);
        this.accumulator -= this.sim.fixedDt;
        if (this.sim.screen !== 'playing') {
          this.accumulator = 0;
          break;
        }
      }
    } else if (this.sim.screen === 'victory' || this.sim.screen === 'gameover') {
      this.sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    }

    if (this.sim.screen !== 'menu') {
      const renderState: RenderState = {
        player: this.sim.player,
        playerTrail: this.sim.playerTrail,
        clones: this.sim.clones,
        waves: this.sim.waves,
        beams: this.sim.beams,
        bombs: this.sim.bombs,
        meteors: this.sim.meteors,
        portalPair: this.sim.portalPair,
        shards: this.sim.shards,
        particles: this.sim.particles,
        floatingTexts: this.sim.floatingTexts,
        timeline: this.sim.timeline,
        timeSec: this.sim.timeSec,
        timeRemainingSec:
          Math.max(0, this.sim.ticksPerTimeline - this.sim.tickInTimeline) *
          this.sim.fixedDt,
        transitionTicksRemaining: this.sim.transitionTicksRemaining,
        transitionTotalTicks: this.sim.level.timeline.transitionDurationTicks,
        countdownValue: this.sim.getCountdownValue(),
        activeAnomaly: this.sim.activeAnomaly,
        arenaInset: this.sim.currentArenaInset,
        arenaLabel: this.sim.getArenaLabel(),
        obstacles: this.sim.resolvedObstacles,
        timeFrozen: this.sim.timeFreezeTicks > 0,
        shakeX: this.sim.shakeX,
        shakeY: this.sim.shakeY,
        flashAlpha: this.sim.flashAlpha,
        flashColor: this.sim.flashColor,
        isMenuBackdrop: false,
        level: this.sim.level,
        secondaryAnomaly: this.sim.secondaryAnomaly,
        fusionTelegraph: this.sim.fracture.fusionTelegraph,
        boss: this.sim.fracture.boss,
        settings: this.settings,
      };
      this.renderer.render(renderState);
    }

    this.hudEmitCounter++;
    if (this.sim.screen !== this.lastReportedScreen || this.hudEmitCounter >= 2) {
      this.syncScreenAndHud(this.sim.screen !== this.lastReportedScreen);
      this.hudEmitCounter = 0;
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private syncScreenAndHud(screenChanged: boolean): void {
    const snap = this.sim.getHudSnapshot();
    if (screenChanged) {
      this.lastReportedScreen = snap.screen;
      this.callbacks.onScreenChange?.(snap.screen, snap);
    }
    this.callbacks.onHudUpdate?.(snap);
  }
}
