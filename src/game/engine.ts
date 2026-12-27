import { SoundEngine } from './audio.ts';
import {
  circlesOverlap,
  clampToArena,
  generateReachableShardPositions,
  normalizeVector,
  ringHitsCircle,
} from './collision.ts';
import { InputController } from './input.ts';
import { ReplayEngine } from './replay.ts';
import { ArenaRenderer, type RenderState } from './renderer.ts';
import { loadSettings, recordHighScore } from './state.ts';
import {
  GAME_CONFIG,
  type CloneEntity,
  type EndReason,
  type EnergyShard,
  type EnergyWave,
  type FloatingText,
  type GameScreen,
  type GameSettings,
  type GameStats,
  type HudSnapshot,
  type Particle,
  type PlayerEntity,
  type PlayerInput,
  type Vec2,
} from './types.ts';

export interface EngineCallbacks {
  onHudUpdate?: (snapshot: HudSnapshot) => void;
  onScreenChange?: (screen: GameScreen, snapshot: HudSnapshot) => void;
}

/**
 * Pure simulation core (runnable headless in Node/Vitest without Canvas or DOM).
 */
export class ParadoxSimulation {
  public readonly replay = new ReplayEngine();

  public screen: GameScreen = 'menu';
  public timeline = 1;
  public tickInTimeline = 0;
  public totalTicksElapsed = 0;
  public transitionTicksRemaining = 0;
  public hitstopTicks = 0;
  public timeSec = 0;
  public runSeed = 1337;

  public player: PlayerEntity;
  public playerTrail: Vec2[] = [];
  public clones: CloneEntity[] = [];
  public waves: EnergyWave[] = [];
  public shards: EnergyShard[] = [];
  public particles: Particle[] = [];
  public floatingTexts: FloatingText[] = [];

  public score = 0;
  public shardsCollectedTotal = 0;
  public shardsCollectedInTimeline = 0;
  public clonesDisabled = 0;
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
  private audio?: SoundEngine;

  constructor(audio?: SoundEngine) {
    this.audio = audio;
    this.player = this.createFreshPlayer();
  }

  private getSpawnPoint(): Vec2 {
    return {
      x: GAME_CONFIG.arenaWidth / 2,
      y: GAME_CONFIG.arenaHeight / 2,
    };
  }

  private createFreshPlayer(): PlayerEntity {
    const spawn = this.getSpawnPoint();
    return {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: GAME_CONFIG.playerRadius,
      hp: GAME_CONFIG.playerMaxHp,
      maxHp: GAME_CONFIG.playerMaxHp,
      dashTicks: 0,
      dashCooldownTicks: 0,
      dashDirX: 0,
      dashDirY: -1,
      attackCooldownTicks: 0,
      invulnTicks: 0,
      spawnShieldTicks: GAME_CONFIG.spawnShieldTicks,
      hitFlashTicks: 0,
    };
  }

  public startNewRun(seed?: number): void {
    this.runSeed = seed ?? Math.floor(Math.random() * 1_000_000_000);
    this.replay.reset();
    this.screen = 'playing';
    this.timeline = 1;
    this.tickInTimeline = 0;
    this.totalTicksElapsed = 0;
    this.hitstopTicks = 0;
    this.score = 0;
    this.shardsCollectedTotal = 0;
    this.shardsCollectedInTimeline = 0;
    this.clonesDisabled = 0;
    this.damageTaken = 0;
    this.dashesUsed = 0;
    this.attacksUsed = 0;
    this.timelinesSurvived = 0;
    this.endReason = null;
    this.newHighScore = false;
    this.waves = [];
    this.clones = [];
    this.particles = [];
    this.floatingTexts = [];
    this.playerTrail = [];
    this.shakeMagnitude = 0;
    this.flashAlpha = 0;

    this.player = this.createFreshPlayer();
    this.beginTimeline(1, true);
  }

  private beginTimeline(timelineNumber: number, isFirst: boolean): void {
    this.timeline = timelineNumber;
    this.tickInTimeline = 0;
    this.shardsCollectedInTimeline = 0;
    this.waves = [];
    this.playerTrail = [];
    this.transitionTicksRemaining = isFirst
      ? Math.floor(GAME_CONFIG.transitionDurationTicks * 0.75)
      : GAME_CONFIG.transitionDurationTicks;

    // Reset player to center with spawn shield while keeping persistent HP
    const spawn = this.getSpawnPoint();
    this.player.x = spawn.x;
    this.player.y = spawn.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.dashTicks = 0;
    this.player.dashCooldownTicks = 0;
    this.player.attackCooldownTicks = 0;
    this.player.spawnShieldTicks = GAME_CONFIG.spawnShieldTicks;
    this.player.invulnTicks = 0;

    // Spawn all recorded past timelines as synchronized replay clones
    this.clones = [];
    const count = this.replay.getRecordingCount();
    for (let i = 0; i < count; i++) {
      const firstFrame = this.replay.sample(i, 0);
      this.clones.push({
        id: this.nextCloneId++,
        sourceTimeline: i + 1,
        x: firstFrame?.x ?? spawn.x,
        y: firstFrame?.y ?? spawn.y,
        vx: 0,
        vy: 0,
        angle: firstFrame?.angle ?? -Math.PI / 2,
        radius: GAME_CONFIG.cloneRadius,
        isDashing: false,
        stunTicks: 0,
        hitFlashTicks: 0,
        active: Boolean(firstFrame),
        trail: [],
      });
    }

    // Spawn 3 guaranteed-reachable shards
    const shardPositions = generateReachableShardPositions(
      GAME_CONFIG.shardsPerTimeline,
      timelineNumber,
      spawn,
      this.runSeed
    );
    this.shards = shardPositions.map((pos, idx) => ({
      id: idx + 1,
      x: pos.x,
      y: pos.y,
      radius: GAME_CONFIG.shardRadius,
      collected: false,
      pulseOffset: idx * 2.1 + timelineNumber * 0.6,
    }));

    this.replay.startTimeline(timelineNumber);
    this.addShake(isFirst ? 3 : 8);
    this.spawnBurst(spawn.x, spawn.y, isFirst ? '#00f5a0' : '#ff2e55', isFirst ? 16 : 26, 220);
    this.audio?.playTimelineShift();
  }

  public step(input: PlayerInput): void {
    const dt = GAME_CONFIG.fixedDt;
    this.timeSec += dt;

    // Decay visual feedback even on transitions/end screens
    this.updateParticlesAndFeedback(dt);

    if (this.screen !== 'playing') return;

    // Hitstop micro-freeze for crunchy impact feel
    if (this.hitstopTicks > 0) {
      this.hitstopTicks--;
      return;
    }

    // Dramatic timeline shift pause (clock frozen so player never loses unfair time)
    if (this.transitionTicksRemaining > 0) {
      this.transitionTicksRemaining--;
      return;
    }

    // 1. Update player movement, dash, and attack
    const { dashTriggered, attackTriggered } = this.updatePlayer(input, dt);

    // 2. Record exact player frame for future clones (zero drift, fixed tick index)
    this.replay.recordFrame({
      tick: this.tickInTimeline,
      x: this.player.x,
      y: this.player.y,
      vx: this.player.vx,
      vy: this.player.vy,
      angle: this.player.angle,
      isDashing: this.player.dashTicks > 0,
      dashTriggered,
      attackTriggered,
    });

    // 3. Synchronously replay every past clone at exact timeline-relative tick
    this.updateClones();

    // 4. Advance expanding radial energy waves & check wave hits
    this.updateWaves(dt);

    // 5. Check clone contact damage
    this.checkCloneContactDamage();

    // 6. Check shard collection
    this.checkShardCollection();

    // Stop immediately if HP hit 0 this tick
    if (this.screen !== 'playing') return;

    // 7. Advance timeline clock
    this.tickInTimeline++;
    this.totalTicksElapsed++;

    if (this.tickInTimeline >= GAME_CONFIG.ticksPerTimeline) {
      this.completeTimeline();
    }
  }

  private updatePlayer(
    input: PlayerInput,
    dt: number
  ): { dashTriggered: boolean; attackTriggered: boolean } {
    const p = this.player;
    if (p.dashCooldownTicks > 0) p.dashCooldownTicks--;
    if (p.attackCooldownTicks > 0) p.attackCooldownTicks--;
    if (p.invulnTicks > 0) p.invulnTicks--;
    if (p.spawnShieldTicks > 0) p.spawnShieldTicks--;
    if (p.hitFlashTicks > 0) p.hitFlashTicks--;

    const move = normalizeVector(input.moveX, input.moveY);
    const hasMove = Math.hypot(move.x, move.y) > 0.05;
    if (hasMove) {
      p.angle = Math.atan2(move.y, move.x);
    }

    let dashTriggered = false;
    if (input.dashPressed && p.dashCooldownTicks === 0 && p.dashTicks === 0) {
      dashTriggered = true;
      p.dashTicks = GAME_CONFIG.dashDurationTicks;
      p.dashCooldownTicks = GAME_CONFIG.dashCooldownTicks;
      p.dashDirX = hasMove ? move.x : Math.cos(p.angle);
      p.dashDirY = hasMove ? move.y : Math.sin(p.angle);
      this.dashesUsed++;
      this.audio?.playDash();
      this.spawnBurst(p.x, p.y, '#00f5a0', 10, 170);
    }

    if (p.dashTicks > 0) {
      p.vx = p.dashDirX * GAME_CONFIG.dashSpeed;
      p.vy = p.dashDirY * GAME_CONFIG.dashSpeed;
      p.dashTicks--;
    } else {
      p.vx = move.x * GAME_CONFIG.playerSpeed;
      p.vy = move.y * GAME_CONFIG.playerSpeed;
    }

    const clamped = clampToArena(p.x + p.vx * dt, p.y + p.vy * dt, p.radius);
    p.x = clamped.x;
    p.y = clamped.y;

    this.playerTrail.push({ x: p.x, y: p.y });
    if (this.playerTrail.length > GAME_CONFIG.cloneTrailLength) {
      this.playerTrail.shift();
    }

    let attackTriggered = false;
    if (input.attackPressed && p.attackCooldownTicks === 0) {
      attackTriggered = true;
      p.attackCooldownTicks = GAME_CONFIG.attackCooldownTicks;
      this.attacksUsed++;
      this.waves.push({
        id: this.nextWaveId++,
        owner: 'player',
        x: p.x,
        y: p.y,
        radius: p.radius,
        maxRadius: GAME_CONFIG.attackRadius,
        ageTicks: 0,
        durationTicks: GAME_CONFIG.attackDurationTicks,
        hitIds: new Set<number>(),
        suppressed: false,
      });
      this.audio?.playAttack();
      this.addShake(2.5);
    }

    return { dashTriggered, attackTriggered };
  }

  private updateClones(): void {
    for (let i = 0; i < this.clones.length; i++) {
      const clone = this.clones[i];
      if (clone.stunTicks > 0) clone.stunTicks--;
      if (clone.hitFlashTicks > 0) clone.hitFlashTicks--;

      const frame = this.replay.sample(i, this.tickInTimeline);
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
      if (clone.trail.length > GAME_CONFIG.cloneTrailLength) {
        clone.trail.shift();
      }

      if (frame.dashTriggered && clone.stunTicks === 0) {
        this.spawnBurst(clone.x, clone.y, '#ff2e55', 7, 130);
      }

      // Clones replay exact attack timing; suppressed if currently stunned
      if (frame.attackTriggered) {
        const suppressed = clone.stunTicks > 0;
        this.waves.push({
          id: this.nextWaveId++,
          owner: 'clone',
          sourceCloneId: clone.id,
          x: clone.x,
          y: clone.y,
          radius: clone.radius,
          maxRadius: GAME_CONFIG.attackRadius,
          ageTicks: 0,
          durationTicks: GAME_CONFIG.attackDurationTicks,
          hitIds: new Set<number>(),
          suppressed,
        });
        if (!suppressed) {
          this.audio?.playCloneAttack();
        }
      }
    }
  }

  private updateWaves(_dt: number): void {
    const alive: EnergyWave[] = [];
    for (const wave of this.waves) {
      wave.ageTicks++;
      const progress = wave.ageTicks / wave.durationTicks;
      wave.radius =
        GAME_CONFIG.playerRadius +
        (wave.maxRadius - GAME_CONFIG.playerRadius) * Math.min(1, progress);

      if (wave.owner === 'player') {
        for (const clone of this.clones) {
          if (!clone.active || wave.hitIds.has(clone.id)) continue;
          if (ringHitsCircle(wave.x, wave.y, wave.radius, clone.x, clone.y, clone.radius)) {
            wave.hitIds.add(clone.id);
            const wasStunned = clone.stunTicks > 0;
            clone.stunTicks = GAME_CONFIG.cloneStunTicks;
            clone.hitFlashTicks = 8;
            if (!wasStunned) {
              this.clonesDisabled++;
              this.score += GAME_CONFIG.scorePerCloneStun;
              this.spawnFloatingText(clone.x, clone.y - 26, `+${GAME_CONFIG.scorePerCloneStun}`, '#00f5a0');
            }
            this.spawnBurst(clone.x, clone.y, '#94a3b8', 12, 190);
            this.audio?.playCloneStun();
            this.hitstopTicks = Math.max(this.hitstopTicks, 2);
            this.addShake(3.5);
          }
        }
      } else if (!wave.suppressed && !wave.hitIds.has(-1)) {
        // Clone wave checks player damage
        if (
          ringHitsCircle(wave.x, wave.y, wave.radius, this.player.x, this.player.y, this.player.radius)
        ) {
          wave.hitIds.add(-1);
          this.applyDamageToPlayer(GAME_CONFIG.cloneAttackDamage, wave.x, wave.y);
        }
      }

      if (wave.ageTicks < wave.durationTicks) {
        alive.push(wave);
      }
    }
    this.waves = alive;
  }

  private checkCloneContactDamage(): void {
    const p = this.player;
    for (const clone of this.clones) {
      if (!clone.active || clone.stunTicks > 0) continue;
      if (circlesOverlap(p.x, p.y, p.radius, clone.x, clone.y, clone.radius)) {
        this.applyDamageToPlayer(GAME_CONFIG.cloneContactDamage, clone.x, clone.y);
        break;
      }
    }
  }

  private applyDamageToPlayer(amount: number, _srcX: number, _srcY: number): void {
    const p = this.player;
    if (p.invulnTicks > 0 || p.spawnShieldTicks > 0 || p.dashTicks > 0) return;

    p.hp = Math.max(0, p.hp - amount);
    p.invulnTicks = GAME_CONFIG.hitInvulnTicks;
    p.hitFlashTicks = 10;
    this.damageTaken += amount;
    this.flashAlpha = 0.28;
    this.flashColor = '#ff2e55';
    this.hitstopTicks = 3;
    this.addShake(11);
    this.spawnBurst(p.x, p.y, '#ff2e55', 18, 260);
    this.spawnFloatingText(p.x, p.y - 26, `-${amount}`, '#ff2e55');
    this.audio?.playPlayerHit();

    if (p.hp <= 0) {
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
          p.radius + GAME_CONFIG.shardPickupBonus,
          shard.x,
          shard.y,
          shard.radius
        )
      ) {
        shard.collected = true;
        this.shardsCollectedInTimeline++;
        this.shardsCollectedTotal++;
        this.score += GAME_CONFIG.scorePerShard;
        this.spawnBurst(shard.x, shard.y, '#fbbf24', 18, 220);
        this.spawnFloatingText(
          shard.x,
          shard.y - 22,
          this.shardsCollectedInTimeline >= GAME_CONFIG.shardsPerTimeline
            ? 'LOCKED!'
            : `+${GAME_CONFIG.scorePerShard}`,
          '#fbbf24'
        );
        this.addShake(2.5);
        this.audio?.playShard(this.shardsCollectedInTimeline);
      }
    }
  }

  private completeTimeline(): void {
    // Missing the 3-shard objective ends the game immediately
    if (this.shardsCollectedInTimeline < GAME_CONFIG.shardsPerTimeline) {
      this.finishRun('missed_shards', false);
      return;
    }

    this.replay.commitTimeline();
    this.timelinesSurvived = this.timeline;
    this.score += GAME_CONFIG.scorePerTimelineClear;

    if (this.timeline >= GAME_CONFIG.totalTimelines) {
      this.score += this.player.hp * GAME_CONFIG.scorePerVictoryHpBonus;
      this.finishRun('survived', true);
      return;
    }

    this.beginTimeline(this.timeline + 1, false);
  }

  private finishRun(reason: EndReason, victory: boolean): void {
    this.endReason = reason;
    this.screen = victory ? 'victory' : 'gameover';
    this.flashAlpha = victory ? 0.25 : 0.36;
    this.flashColor = victory ? '#00f5a0' : '#ff2e55';
    this.addShake(victory ? 6 : 14);
    if (victory) {
      this.audio?.playVictory();
    } else {
      this.audio?.playGameOver();
    }

    const res = recordHighScore(this.getStats(), victory);
    this.newHighScore = res.isNewBest;
  }

  public addShake(amount: number): void {
    this.shakeMagnitude = Math.min(18, Math.max(this.shakeMagnitude, amount));
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    // Cap particle count for rock-solid mobile performance
    if (this.particles.length > 180) return;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const sp = speed * (0.45 + Math.random() * 0.75);
      const life = 0.22 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.8 + Math.random() * 2.8,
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
      life: 0.72,
      maxLife: 0.72,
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
      totalTimeSec: this.totalTicksElapsed * GAME_CONFIG.fixedDt,
      shardsCollectedTotal: this.shardsCollectedTotal,
      shardsCollectedInTimeline: this.shardsCollectedInTimeline,
      clonesDisabled: this.clonesDisabled,
      damageTaken: this.damageTaken,
      dashesUsed: this.dashesUsed,
      attacksUsed: this.attacksUsed,
      hpRemaining: this.player.hp,
      endReason: this.endReason,
      newHighScore: this.newHighScore,
    };
  }

  public getHudSnapshot(): HudSnapshot {
    const remainingTicks = Math.max(0, GAME_CONFIG.ticksPerTimeline - this.tickInTimeline);
    return {
      screen: this.screen,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      timeline: this.timeline,
      totalTimelines: GAME_CONFIG.totalTimelines,
      timeRemainingSec: remainingTicks * GAME_CONFIG.fixedDt,
      timelineDurationSec: GAME_CONFIG.timelineDurationSec,
      totalElapsedSec: this.totalTicksElapsed * GAME_CONFIG.fixedDt,
      shardsCollected: this.shardsCollectedInTimeline,
      shardsRequired: GAME_CONFIG.shardsPerTimeline,
      attackCooldownRatio: this.player.attackCooldownTicks / GAME_CONFIG.attackCooldownTicks,
      dashCooldownRatio: this.player.dashCooldownTicks / GAME_CONFIG.dashCooldownTicks,
      activeClones: this.clones.filter((c) => c.active && c.stunTicks === 0).length,
      disabledClones: this.clones.filter((c) => c.active && c.stunTicks > 0).length,
      spawnShieldActive: this.player.spawnShieldTicks > 0,
      inTransition: this.transitionTicksRemaining > 0,
      score: this.score,
      stats: this.getStats(),
    };
  }
}

/**
 * Browser game loop host wiring fixed-timestep simulation, Canvas renderer, input, and audio.
 */
export class ParadoxEngine {
  public readonly sim: ParadoxSimulation;
  public readonly input = new InputController();
  public readonly audio = new SoundEngine();
  private readonly renderer: ArenaRenderer;
  private settings: GameSettings;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private lastReportedScreen: GameScreen = 'menu';
  private hudEmitCounter = 0;
  private detachWindowInput?: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.settings = loadSettings();
    this.audio.configure(this.settings);
    this.sim = new ParadoxSimulation(this.audio);
    this.renderer = new ArenaRenderer(canvas);

    this.input.setPauseCallback(() => {
      if (this.sim.screen === 'playing') this.pause();
      else if (this.sim.screen === 'paused') this.resume();
    });
  }

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    this.audio.configure(this.settings);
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
    this.renderer.resize();
  }

  public startGame(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.input.clearAll();
    this.accumulator = 0;
    this.sim.startNewRun();
    this.syncScreenAndHud(true);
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
      while (this.accumulator >= GAME_CONFIG.fixedDt) {
        const input = this.input.consumeInput();
        this.sim.step(input);
        this.accumulator -= GAME_CONFIG.fixedDt;
        if (this.sim.screen !== 'playing') {
          this.accumulator = 0;
          break;
        }
      }
    } else {
      // Gentle alive backdrop animation on menu/paused/end
      this.sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    }

    const renderState: RenderState = {
      player: this.sim.player,
      playerTrail: this.sim.playerTrail,
      clones: this.sim.clones,
      waves: this.sim.waves,
      shards: this.sim.shards,
      particles: this.sim.particles,
      floatingTexts: this.sim.floatingTexts,
      timeline: this.sim.timeline,
      timeSec: this.sim.timeSec,
      timeRemainingSec:
        Math.max(0, GAME_CONFIG.ticksPerTimeline - this.sim.tickInTimeline) *
        GAME_CONFIG.fixedDt,
      transitionTicksRemaining: this.sim.transitionTicksRemaining,
      transitionTotalTicks: GAME_CONFIG.transitionDurationTicks,
      shakeX: this.sim.shakeX,
      shakeY: this.sim.shakeY,
      flashAlpha: this.sim.flashAlpha,
      flashColor: this.sim.flashColor,
      isMenuBackdrop: this.sim.screen === 'menu',
      settings: this.settings,
    };
    this.renderer.render(renderState);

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
