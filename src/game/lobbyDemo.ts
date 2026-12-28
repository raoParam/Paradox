import { createSeededRng, distance, normalizeVector } from './collision.ts';
import type { ArenaRenderer } from './renderer.ts';
import { loadLastLobbyRecording, type CompactLobbyRecording } from './state.ts';
import {
  CLONE_PALETTE,
  GAME_CONFIG,
  type CloneEntity,
  type EnergyShard,
  type EnergyWave,
  type GameSettings,
  type Particle,
  type PlayerEntity,
  type RecordedFrame,
  type Vec2,
} from './types.ts';

export type LobbyDemoMode = 'auto' | 'replay';

interface TapRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface AmbientMote {
  x: number; // 0..1
  y: number; // 0..1
  z: number; // parallax depth 0.25..1.0
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
}

interface FractureSlash {
  x: number; // 0..1
  y: number; // 0..1
  angle: number;
  length: number;
  alpha: number;
  color: string;
}

const DEMO_TICKS_PER_TIMELINE = 15 * 60;
const DEMO_MAX_CLONES = 4;
const DEMO_RESET_TICKS = DEMO_TICKS_PER_TIMELINE * 4;
const WORLD_SIZE = GAME_CONFIG.arenaWidth;

/**
 * Borderless, isolated living temporal-void simulation for the PARADOX title screen.
 * Reuses real gameplay entity shapes & colors with zero box/frame and zero effect on real game state.
 */
export class LobbyDemoSimulation {
  public player: PlayerEntity;
  public playerTrail: Vec2[] = [];
  public clones: CloneEntity[] = [];
  public waves: EnergyWave[] = [];
  public shards: EnergyShard[] = [];
  public particles: Particle[] = [];
  public tapPulses: TapRipple[] = [];
  public motes: AmbientMote[] = [];
  public fractures: FractureSlash[] = [];

  public timeline = 1;
  public tickInTimeline = 0;
  public totalTicks = 0;
  public timeSec = 0;
  public fractureAlpha = 0;
  public fractureProgress = 1;
  public mode: LobbyDemoMode = 'auto';
  public hasSavedRecording = false;

  // Parallax offset smoothed from pointer/touch (-1..1)
  public pointerX = 0;
  public pointerY = 0;
  public targetPointerX = 0;
  public targetPointerY = 0;

  private recordedHistory: RecordedFrame[][] = [];
  private activeRecording: RecordedFrame[] = [];
  private savedRecording: CompactLobbyRecording | null = null;
  private rng = createSeededRng(2026);
  private nextWaveId = 1;
  private lowEffects = false;
  private reducedMotion = false;

  constructor(saved?: CompactLobbyRecording | null) {
    this.player = this.createPlayer();
    this.savedRecording = saved ?? null;
    this.hasSavedRecording = Boolean(this.savedRecording);
    this.mode = this.savedRecording ? 'replay' : 'auto';
    this.initMotes(34);
    this.reset(2026);
  }

  public refreshSavedRecording(saved: CompactLobbyRecording | null): void {
    this.savedRecording = saved;
    this.hasSavedRecording = Boolean(saved);
    if (!saved && this.mode === 'replay') {
      this.mode = 'auto';
    }
  }

  public setMode(next: LobbyDemoMode): void {
    if (next === 'replay' && !this.savedRecording) return;
    this.mode = next;
    this.reset(2026 + Math.floor(this.timeSec * 10));
  }

  public setQuality(lowEffects: boolean, reducedMotion: boolean): void {
    this.lowEffects = lowEffects;
    this.reducedMotion = reducedMotion;
    const targetMotes = reducedMotion ? 0 : lowEffects ? 12 : 34;
    if (this.motes.length > targetMotes) {
      this.motes.length = targetMotes;
    } else if (this.motes.length < targetMotes) {
      this.initMotes(targetMotes - this.motes.length);
    }
  }

  public setPointerNormalized(nx: number, ny: number): void {
    this.targetPointerX = Math.max(-1, Math.min(1, nx));
    this.targetPointerY = Math.max(-1, Math.min(1, ny));
  }

  private getMaxParticles(): number {
    if (this.reducedMotion) return 22;
    if (this.lowEffects) return 32;
    return 86;
  }

  private createPlayer(): PlayerEntity {
    const c = WORLD_SIZE / 2;
    return {
      x: c - 140,
      y: c + 80,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 4,
      radius: GAME_CONFIG.playerRadius,
      hp: 100,
      maxHp: 100,
      dashTicks: 0,
      dashCooldownTicks: 0,
      dashDirX: 1,
      dashDirY: 0,
      attackCooldownTicks: 0,
      abilityCooldownTicks: 0,
      abilityCooldownMaxTicks: 1,
      invulnTicks: 0,
      spawnShieldTicks: 30,
      hitFlashTicks: 0,
      ghostTicks: 0,
      reflectCooldownTicks: 0,
      reflectReady: false,
    };
  }

  private initMotes(count: number): void {
    const palette = ['#00f5a0', '#ff2e55', '#fbbf24', '#94a3b8'];
    for (let i = 0; i < count; i++) {
      const z = 0.25 + this.rng() * 0.75;
      this.motes.push({
        x: this.rng(),
        y: this.rng(),
        z,
        vx: (this.rng() - 0.5) * 0.012 * z,
        vy: (-0.006 - this.rng() * 0.018) * z,
        size: 1 + z * 2.2,
        color: palette[i % palette.length],
        alpha: 0.14 + z * 0.34,
      });
    }
  }

  public reset(seed = 2026): void {
    this.rng = createSeededRng(seed);
    this.timeline = 1;
    this.tickInTimeline = 0;
    this.totalTicks = 0;
    this.fractureAlpha = 0.6;
    this.fractureProgress = 0;
    this.recordedHistory = [];
    this.activeRecording = [];
    this.clones = [];
    this.waves = [];
    this.particles = [];
    this.fractures = [];
    this.playerTrail = [];
    this.player = this.createPlayer();
    this.spawnShards();
    this.spawnFractureSlashes(3);

    if (this.mode === 'auto') {
      this.seedOpeningEchoes();
    } else if (this.savedRecording) {
      this.spawnReplayClone(0, this.savedRecording);
    }
  }

  private spawnFractureSlashes(count: number): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      this.fractures.push({
        x: 0.15 + this.rng() * 0.7,
        y: 0.12 + this.rng() * 0.76,
        angle: (this.rng() > 0.5 ? 1 : -1) * (0.28 + this.rng() * 0.45),
        length: 140 + this.rng() * 260,
        alpha: 0.42 + this.rng() * 0.38,
        color: i % 2 === 0 ? '#00f5a0' : '#ff2e55',
      });
    }
  }

  private seedOpeningEchoes(): void {
    const c = WORLD_SIZE / 2;
    // Two kinetic orbital choreography paths sweeping across the open void
    for (let e = 0; e < 2; e++) {
      const frames: RecordedFrame[] = [];
      const phase = e * Math.PI * 0.92;
      for (let t = 0; t < DEMO_TICKS_PER_TIMELINE; t++) {
        const a = t * (0.017 + e * 0.004) + phase;
        const rx = 260 + Math.sin(t * 0.03 + e) * 115;
        const ry = 210 + Math.cos(t * 0.025 + e * 2) * 95;
        const x = c + Math.cos(a) * rx;
        const y = c + Math.sin(a * 1.15) * ry;
        frames.push({
          tick: t,
          x,
          y,
          vx: 0,
          vy: 0,
          angle: a + Math.PI * 0.5,
          isDashing: t % (180 + e * 45) < 12,
          dashTriggered: t > 0 && t % (180 + e * 45) === 0,
          attackTriggered: t > 60 && t % (230 + e * 50) === 0,
        });
      }
      this.recordedHistory.push(frames);
      this.clones.push({
        id: e + 1,
        sourceTimeline: e + 1,
        x: frames[0].x,
        y: frames[0].y,
        vx: 0,
        vy: 0,
        angle: frames[0].angle,
        radius: GAME_CONFIG.cloneRadius,
        isDashing: false,
        stunTicks: 0,
        hitFlashTicks: 0,
        active: true,
        trail: [],
        nearMissCooldownTicks: 0,
        color: CLONE_PALETTE[e % CLONE_PALETTE.length],
      });
    }
  }

  private spawnReplayClone(idx: number, rec: CompactLobbyRecording): void {
    const first = rec.frames[0];
    this.clones.push({
      id: idx + 1,
      sourceTimeline: idx + 1,
      x: first.x,
      y: first.y,
      vx: 0,
      vy: 0,
      angle: first.angle,
      radius: GAME_CONFIG.cloneRadius,
      isDashing: false,
      stunTicks: 0,
      hitFlashTicks: 0,
      active: true,
      trail: [],
      nearMissCooldownTicks: 0,
      color: CLONE_PALETTE[idx % CLONE_PALETTE.length],
    });
  }

  private spawnShards(): void {
    const c = WORLD_SIZE / 2;
    const count = 4;
    const baseAngle = this.rng() * Math.PI * 2;
    this.shards = Array.from({ length: count }, (_, i) => {
      const a = baseAngle + (i * Math.PI * 2) / count + (this.rng() - 0.5) * 0.45;
      const r = 175 + this.rng() * 195;
      return {
        id: i + 1,
        x: c + Math.cos(a) * r,
        y: c + Math.sin(a) * r * 0.85,
        radius: GAME_CONFIG.shardRadius,
        collected: false,
        pulseOffset: i * 1.7 + this.timeline,
      };
    });
  }

  public addTapPulse(screenX: number, screenY: number): void {
    const color = this.tapPulses.length % 2 === 0 ? '#00f5a0' : '#fbbf24';
    this.tapPulses.push({
      x: screenX,
      y: screenY,
      radius: 10,
      maxRadius: this.lowEffects ? 86 : 148,
      alpha: 0.92,
      color,
    });
    if (!this.reducedMotion) {
      this.fractures.push({
        x: screenX / Math.max(1, typeof window === 'undefined' ? 1280 : window.innerWidth),
        y: screenY / Math.max(1, typeof window === 'undefined' ? 720 : window.innerHeight),
        angle: (this.rng() - 0.5) * 1.2,
        length: 84 + this.rng() * 72,
        alpha: 0.45,
        color,
      });
    }
  }

  public step(): void {
    const dt = GAME_CONFIG.fixedDt;
    this.timeSec += dt;

    // Smooth parallax easing
    this.pointerX += (this.targetPointerX - this.pointerX) * 0.06;
    this.pointerY += (this.targetPointerY - this.pointerY) * 0.06;

    // Ambient motes drift smoothly
    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -0.02) {
        m.y = 1.02;
        m.x = this.rng();
      }
      if (m.x < -0.02) m.x = 1.02;
      if (m.x > 1.02) m.x = -0.02;
    }

    // Decay reality fractures
    if (this.fractureAlpha > 0.004) {
      this.fractureAlpha *= 0.935;
      this.fractureProgress = Math.min(1, this.fractureProgress + dt * 1.35);
    } else {
      this.fractureAlpha = 0;
    }

    for (let i = this.fractures.length - 1; i >= 0; i--) {
      this.fractures[i].alpha *= 0.945;
      if (this.fractures[i].alpha < 0.015) this.fractures.splice(i, 1);
    }

    // Interactive viewport ripples
    for (let i = this.tapPulses.length - 1; i >= 0; i--) {
      const tp = this.tapPulses[i];
      tp.radius += (tp.maxRadius - tp.radius) * 0.12 + 2.4;
      tp.alpha *= 0.92;
      if (tp.alpha <= 0.02 || tp.radius >= tp.maxRadius) {
        this.tapPulses.splice(i, 1);
      }
    }

    if (this.mode === 'replay' && this.savedRecording) {
      this.stepSavedReplayPlayer(this.savedRecording);
    } else {
      this.stepAutonomousPlayer(dt);
    }

    this.stepClones();

    // Update waves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.ageTicks++;
      w.radius =
        GAME_CONFIG.playerRadius +
        (w.maxRadius - GAME_CONFIG.playerRadius) * Math.min(1, w.ageTicks / w.durationTicks);
      if (w.owner === 'player') {
        for (const cl of this.clones) {
          if (cl.active && !w.hitIds.has(cl.id) && distance(w.x, w.y, cl.x, cl.y) <= w.radius + cl.radius) {
            w.hitIds.add(cl.id);
            cl.stunTicks = 100;
            cl.hitFlashTicks = 8;
            this.spawnBurst(cl.x, cl.y, '#94a3b8', 8, 160);
          }
        }
      }
      if (w.ageTicks >= w.durationTicks) this.waves.splice(i, 1);
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= pt.drag;
      pt.vy *= pt.drag;
    }

    this.tickInTimeline++;
    this.totalTicks++;

    if (this.totalTicks >= DEMO_RESET_TICKS) {
      this.reset(2026 + (this.totalTicks % 997));
      return;
    }
    if (this.tickInTimeline >= DEMO_TICKS_PER_TIMELINE) {
      this.advanceDemoTimeline();
    }
  }

  private stepSavedReplayPlayer(rec: CompactLobbyRecording): void {
    const idx = Math.floor(this.tickInTimeline / rec.stride) % rec.frames.length;
    const f = rec.frames[idx];
    const p = this.player;
    p.x = f.x;
    p.y = f.y;
    p.angle = f.angle;
    p.dashTicks = f.isDashing ? 4 : 0;
    this.playerTrail.push({ x: p.x, y: p.y });
    if (this.playerTrail.length > 16) this.playerTrail.shift();

    if (f.dashTriggered) this.spawnBurst(p.x, p.y, '#00f5a0', 7, 140);
    if (f.attackTriggered) {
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
    }
    this.checkShardPickups();
  }

  private stepAutonomousPlayer(dt: number): void {
    const p = this.player;
    if (p.dashCooldownTicks > 0) p.dashCooldownTicks--;
    if (p.attackCooldownTicks > 0) p.attackCooldownTicks--;
    if (p.spawnShieldTicks > 0) p.spawnShieldTicks--;

    const c = WORLD_SIZE / 2;
    let goal: Vec2 = { x: c, y: c };
    let bestD = Infinity;
    for (const s of this.shards) {
      if (s.collected) continue;
      const d = distance(p.x, p.y, s.x, s.y);
      if (d < bestD) {
        bestD = d;
        goal = s;
      }
    }

    let dirX = goal.x - p.x;
    let dirY = goal.y - p.y;
    let nearestCloneDist = Infinity;
    for (const cl of this.clones) {
      if (!cl.active) continue;
      const d = distance(p.x, p.y, cl.x, cl.y);
      if (d < nearestCloneDist) nearestCloneDist = d;
      if (d < 130 && d > 1) {
        dirX += ((p.x - cl.x) / d) * (130 - d) * 1.35;
        dirY += ((p.y - cl.y) / d) * (130 - d) * 1.35;
      }
    }

    const move = normalizeVector(dirX, dirY);
    if (Math.hypot(move.x, move.y) > 0.05) {
      p.angle = Math.atan2(move.y, move.x);
    }

    let dashTriggered = false;
    if (p.dashCooldownTicks === 0 && (nearestCloneDist < 100 || bestD > 290)) {
      dashTriggered = true;
      p.dashTicks = GAME_CONFIG.dashDurationTicks;
      p.dashCooldownTicks = 135;
      p.dashDirX = move.x || Math.cos(p.angle);
      p.dashDirY = move.y || Math.sin(p.angle);
      this.spawnBurst(p.x, p.y, '#00f5a0', 8, 165);
    }

    if (p.dashTicks > 0) {
      p.vx = p.dashDirX * GAME_CONFIG.dashSpeed * 0.85;
      p.vy = p.dashDirY * GAME_CONFIG.dashSpeed * 0.85;
      p.dashTicks--;
    } else {
      p.vx = move.x * GAME_CONFIG.playerSpeed * 0.86;
      p.vy = move.y * GAME_CONFIG.playerSpeed * 0.86;
    }

    // Soft circular boundary keeps entities gracefully inside the open viewport
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const fromCenter = distance(p.x, p.y, c, c);
    if (fromCenter > 390) {
      p.x = c + ((p.x - c) / fromCenter) * 390;
      p.y = c + ((p.y - c) / fromCenter) * 390;
    }

    this.playerTrail.push({ x: p.x, y: p.y });
    if (this.playerTrail.length > 16) this.playerTrail.shift();

    let attackTriggered = false;
    if (p.attackCooldownTicks === 0 && nearestCloneDist < 135) {
      attackTriggered = true;
      p.attackCooldownTicks = 104;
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
    }

    this.activeRecording.push({
      tick: this.tickInTimeline,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      angle: p.angle,
      isDashing: p.dashTicks > 0,
      dashTriggered,
      attackTriggered,
    });

    this.checkShardPickups();
  }

  private checkShardPickups(): void {
    let remaining = 0;
    for (const s of this.shards) {
      if (s.collected) continue;
      if (distance(this.player.x, this.player.y, s.x, s.y) <= this.player.radius + s.radius + 14) {
        s.collected = true;
        this.spawnBurst(s.x, s.y, '#fbbf24', 12, 185);
      } else {
        remaining++;
      }
    }
    if (remaining === 0) this.spawnShards();
  }

  private stepClones(): void {
    for (let i = 0; i < this.clones.length; i++) {
      const cl = this.clones[i];
      if (cl.stunTicks > 0) cl.stunTicks--;
      if (cl.hitFlashTicks > 0) cl.hitFlashTicks--;

      let f: RecordedFrame | null = null;
      if (this.mode === 'replay' && this.savedRecording) {
        const offsetTicks = i * 165;
        const idx =
          Math.floor((this.tickInTimeline + offsetTicks) / this.savedRecording.stride) %
          this.savedRecording.frames.length;
        f = this.savedRecording.frames[idx];
      } else {
        const rec = this.recordedHistory[i];
        if (rec && rec.length > 0) f = rec[this.tickInTimeline % rec.length];
      }

      if (!f) continue;
      cl.active = true;
      cl.x = f.x;
      cl.y = f.y;
      cl.angle = f.angle;
      cl.isDashing = f.isDashing;
      cl.trail.push({ x: cl.x, y: cl.y });
      if (cl.trail.length > 14) cl.trail.shift();

      if (f.attackTriggered && cl.stunTicks === 0 && !this.lowEffects) {
        this.waves.push({
          id: this.nextWaveId++,
          owner: 'clone',
          sourceCloneId: cl.id,
          x: cl.x,
          y: cl.y,
          radius: cl.radius,
          maxRadius: GAME_CONFIG.attackRadius * 0.92,
          ageTicks: 0,
          durationTicks: GAME_CONFIG.attackDurationTicks,
          hitIds: new Set<number>(),
          suppressed: false,
        });
      }
    }
  }

  private advanceDemoTimeline(): void {
    this.timeline++;
    this.tickInTimeline = 0;
    this.fractureAlpha = 0.85;
    this.fractureProgress = 0;
    this.player.spawnShieldTicks = 48;
    this.spawnFractureSlashes(4);

    if (this.mode === 'replay' && this.savedRecording) {
      if (this.clones.length < DEMO_MAX_CLONES) {
        this.spawnReplayClone(this.clones.length, this.savedRecording);
      }
    } else if (this.activeRecording.length > 100 && this.recordedHistory.length < DEMO_MAX_CLONES) {
      this.recordedHistory.push(this.activeRecording);
      const idx = this.recordedHistory.length - 1;
      const first = this.activeRecording[0];
      this.clones.push({
        id: idx + 1,
        sourceTimeline: idx + 1,
        x: first.x,
        y: first.y,
        vx: 0,
        vy: 0,
        angle: first.angle,
        radius: GAME_CONFIG.cloneRadius,
        isDashing: false,
        stunTicks: 0,
        hitFlashTicks: 0,
        active: true,
        trail: [],
        nearMissCooldownTicks: 0,
        color: CLONE_PALETTE[idx % CLONE_PALETTE.length],
      });
      this.activeRecording = [];
    }
    this.spawnShards();
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    const cap = this.getMaxParticles();
    if (this.particles.length >= cap) return;
    const allowed = Math.min(count, cap - this.particles.length);
    for (let i = 0; i < allowed; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, allowed) + (this.rng() - 0.5) * 0.4;
      const sp = speed * (0.4 + this.rng() * 0.7);
      const life = 0.28 + this.rng() * 0.34;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.5 + this.rng() * 2.5,
        color,
        alpha: 0.92,
        life,
        maxLife: life,
        drag: 0.91,
      });
    }
  }
}

export interface LobbyDemoCallbacks {
  onModeChange?: (mode: LobbyDemoMode, hasSaved: boolean) => void;
}

/**
 * Borderless multi-layer parallax cinematic background controller.
 * Shares the main GPU canvas; pauses immediately when hidden or when real gameplay starts.
 */
export class LobbyDemoController {
  public readonly sim: LobbyDemoSimulation;
  private rafId: number | null = null;
  private lastTs = 0;
  private accumulator = 0;
  private running = false;
  private zoomProgress = 0;

  constructor(
    private readonly renderer: ArenaRenderer,
    private getSettings: () => GameSettings,
    private callbacks: LobbyDemoCallbacks = {}
  ) {
    this.sim = new LobbyDemoSimulation(loadLastLobbyRecording());
    const s = getSettings();
    this.sim.setQuality(s.lowEffects, s.reducedMotion || this.prefersReducedMotion());
  }

  private prefersReducedMotion(): boolean {
    try {
      return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  public syncSettings(): void {
    const s = this.getSettings();
    this.sim.setQuality(s.lowEffects, s.reducedMotion || this.prefersReducedMotion());
    this.renderer.resize(s.lowEffects);
  }

  public refreshRecording(): void {
    const rec = loadLastLobbyRecording();
    this.sim.refreshSavedRecording(rec);
    this.callbacks.onModeChange?.(this.sim.mode, this.sim.hasSavedRecording);
  }

  public toggleMode(): void {
    const next: LobbyDemoMode = this.sim.mode === 'replay' ? 'auto' : 'replay';
    this.sim.setMode(next);
    this.callbacks.onModeChange?.(this.sim.mode, this.sim.hasSavedRecording);
  }

  public setPointer(clientX: number, clientY: number): void {
    const { width, height } = this.renderer.getViewport();
    const nx = ((clientX / Math.max(1, width)) - 0.5) * 2;
    const ny = ((clientY / Math.max(1, height)) - 0.5) * 2;
    this.sim.setPointerNormalized(nx, ny);
  }

  public triggerTapPulse(clientX: number, clientY: number): void {
    this.sim.addTapPulse(clientX, clientY);
  }

  public startLaunchZoom(): void {
    this.zoomProgress = 0.001;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.zoomProgress = 0;
    this.refreshRecording();
    this.syncSettings();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.running = false;
    this.zoomProgress = 0;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly loop = (ts: number): void => {
    if (!this.running) return;
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.max(0, Math.min(0.08, rawDt));

    this.accumulator += dt;
    while (this.accumulator >= GAME_CONFIG.fixedDt) {
      this.sim.step();
      this.accumulator -= GAME_CONFIG.fixedDt;
    }

    if (this.zoomProgress > 0) {
      this.zoomProgress = Math.min(1, this.zoomProgress + dt * 2.9);
    }

    this.draw();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private draw(): void {
    const ctx = this.renderer.getContext();
    const { width, height, dpr } = this.renderer.getViewport();
    const settings = this.getSettings();
    const reduced = settings.reducedMotion || this.prefersReducedMotion();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#04060a';
    ctx.fillRect(0, 0, width, height);

    const isLandscape = width >= 880 || (width > height && width >= 620);
    // Focal astrolabe point — open right stage on landscape, atmospheric upper-center on portrait
    const focusX = isLandscape ? width * (width < 1180 ? 0.68 : 0.64) : width * 0.5;
    const focusY = isLandscape ? height * 0.5 : height * 0.34;
    const pxOff = reduced ? 0 : this.sim.pointerX;
    const pyOff = reduced ? 0 : this.sim.pointerY;

    // Layer 0: Subtle directional energy ambience (deep emerald + faint crimson echo)
    const ambEm = ctx.createRadialGradient(focusX, focusY, 10, focusX, focusY, Math.max(width, height) * 0.58);
    ambEm.addColorStop(0, 'rgba(0, 245, 160, 0.09)');
    ambEm.addColorStop(0.45, 'rgba(255, 46, 85, 0.04)');
    ambEm.addColorStop(1, 'rgba(4, 6, 10, 0)');
    ctx.fillStyle = ambEm;
    ctx.fillRect(0, 0, width, height);

    // Layer 1: Far parallax drifting grid (zero borders!)
    const gridSpacing = width < 520 ? 48 : 64;
    const driftX = (reduced ? 0 : this.sim.timeSec * 10 - pxOff * 16) % gridSpacing;
    const driftY = (reduced ? 0 : this.sim.timeSec * 14 - pyOff * 12) % gridSpacing;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    for (let x = -gridSpacing + driftX; x < width + gridSpacing; x += gridSpacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = -gridSpacing + driftY; y < height + gridSpacing; y += gridSpacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Layer 2: Ambient depth motes with parallax speed
    for (const m of this.sim.motes) {
      const mx = (m.x * width - pxOff * 28 * m.z + width) % width;
      const my = (m.y * height - pyOff * 20 * m.z + height) % height;
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.fillRect(mx, my, m.size, m.size);
    }
    ctx.globalAlpha = 1;

    // Layer 3: Fragmented counter-rotating temporal astrolabe rings
    const zoom = this.zoomProgress > 0 ? 1 + this.zoomProgress * this.zoomProgress * 0.85 : 1;
    const baseR = Math.min(width, height) * (isLandscape ? 0.36 : 0.42) * zoom;
    const rx = focusX + pxOff * 10;
    const ry = focusY + pyOff * 8;

    ctx.save();
    ctx.translate(rx, ry);

    // Inner razor hairline ring
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 0.56, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Primary emerald fragmented arcs
    const spinA = reduced ? 0.2 : this.sim.timeSec * 0.16;
    ctx.save();
    ctx.rotate(spinA);
    ctx.strokeStyle = 'rgba(0, 245, 160, 0.24)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.82, i * (Math.PI / 2) + 0.15, i * (Math.PI / 2) + 1.05);
      ctx.stroke();
    }
    ctx.restore();

    // Outer crimson echo counter-rotating arcs
    if (!settings.lowEffects) {
      ctx.save();
      ctx.rotate(-spinA * 0.72);
      ctx.strokeStyle = 'rgba(255, 46, 85, 0.2)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 1.08, i * ((Math.PI * 2) / 3) + 0.2, i * ((Math.PI * 2) / 3) + 1.55);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle amber degree ticks
      ctx.save();
      ctx.rotate(spinA * 0.35);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const ang = (i * Math.PI * 2) / 12;
        const r1 = baseR * 0.92;
        const r2 = baseR * (i % 3 === 0 ? 0.99 : 0.955);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Center crosshair glow
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 245, 160, 0.5)';
    ctx.fill();
    ctx.restore();

    // Layer 4: Diagonal razor temporal fractures
    for (const f of this.sim.fractures) {
      ctx.save();
      ctx.translate(f.x * width, f.y * height);
      ctx.rotate(f.angle);
      ctx.strokeStyle = f.color;
      ctx.globalAlpha = f.alpha * 0.55;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-f.length * 0.5, 0);
      ctx.lineTo(f.length * 0.5, 0);
      ctx.stroke();
      ctx.globalAlpha = f.alpha * 0.16;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.restore();
    }

    // Layer 5: BORDERLESS roaming real game entities (ships, ghost trails, shards, shockwaves, particles)
    const entityScale = (Math.min(width, height) / WORLD_SIZE) * (isLandscape ? 1.12 : 1.04) * zoom;
    ctx.save();
    ctx.translate(
      focusX + pxOff * 22 - (WORLD_SIZE * entityScale) / 2,
      focusY + pyOff * 16 - (WORLD_SIZE * entityScale) / 2
    );
    ctx.scale(entityScale, entityScale);
    this.renderer.renderSharedEntities(
      this.sim.player,
      this.sim.playerTrail,
      this.sim.clones,
      this.sim.waves,
      this.sim.shards,
      this.sim.particles,
      this.sim.timeSec,
      reduced
    );
    ctx.restore();

    // Layer 6: Expanding reality-fracture ring every 15s
    if (this.sim.fractureAlpha > 0.02 && !reduced) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rx, ry, this.sim.fractureProgress * Math.max(width, height) * 0.65, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff2e55';
      ctx.globalAlpha = this.sim.fractureAlpha * 0.45;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Layer 7: Interactive background ripples
    for (const tp of this.sim.tapPulses) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, tp.radius, 0, Math.PI * 2);
      ctx.strokeStyle = tp.color;
      ctx.globalAlpha = tp.alpha;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, tp.radius * 0.52, 0, Math.PI * 2);
      ctx.globalAlpha = tp.alpha * 0.4;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Seamless soft atmospheric readability vignette behind typography (NO hard edges!)
    if (isLandscape) {
      const vg = ctx.createLinearGradient(0, 0, width * 0.52, 0);
      vg.addColorStop(0, 'rgba(4, 6, 10, 0.88)');
      vg.addColorStop(0.62, 'rgba(4, 6, 10, 0.45)');
      vg.addColorStop(1, 'rgba(4, 6, 10, 0)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, width * 0.52, height);
    } else {
      const vg = ctx.createLinearGradient(0, height * 0.42, 0, height);
      vg.addColorStop(0, 'rgba(4, 6, 10, 0)');
      vg.addColorStop(0.5, 'rgba(4, 6, 10, 0.66)');
      vg.addColorStop(1, 'rgba(4, 6, 10, 0.92)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, height * 0.42, width, height * 0.58);
    }

    // Reality-fracture launch transition flash
    if (this.zoomProgress > 0.04 && !reduced) {
      const peak = Math.sin(this.zoomProgress * Math.PI);
      ctx.fillStyle = '#00f5a0';
      ctx.globalAlpha = peak * 0.24;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  }
}
