import { clampToArena, createSeededRng, distance, generateReachableShardPositions, normalizeVector } from './collision.ts';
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

interface TapPulse {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface GlitchMote {
  x: number; // 0..1 normalized viewport
  y: number; // 0..1 normalized viewport
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
}

const DEMO_TICKS_PER_TIMELINE = 15 * 60; // 15s cycle matching real game
const DEMO_MAX_CLONES = 4;
const DEMO_RESET_TICKS = DEMO_TICKS_PER_TIMELINE * 4; // Reset cleanly after 60s showcase

/**
 * Completely isolated headless simulation for the living homepage hero scene.
 * Never mutates ParadoxSimulation, high scores, settings, or progression.
 */
export class LobbyDemoSimulation {
  public player: PlayerEntity;
  public playerTrail: Vec2[] = [];
  public clones: CloneEntity[] = [];
  public waves: EnergyWave[] = [];
  public shards: EnergyShard[] = [];
  public particles: Particle[] = [];
  public tapPulses: TapPulse[] = [];
  public motes: GlitchMote[] = [];

  public timeline = 1;
  public tickInTimeline = 0;
  public totalTicks = 0;
  public timeSec = 0;
  public fractureAlpha = 0;
  public fractureProgress = 1;
  public mode: LobbyDemoMode = 'auto';
  public hasSavedRecording = false;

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
    this.initMotes(26);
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
    const targetMotes = reducedMotion ? 0 : lowEffects ? 12 : 26;
    if (this.motes.length > targetMotes) {
      this.motes.length = targetMotes;
    } else if (this.motes.length < targetMotes) {
      this.initMotes(targetMotes - this.motes.length);
    }
  }

  private getMaxParticles(): number {
    if (this.reducedMotion) return 20;
    if (this.lowEffects) return 30;
    return 72;
  }

  private createPlayer(): PlayerEntity {
    const c = GAME_CONFIG.arenaWidth / 2;
    return {
      x: c,
      y: c,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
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
      spawnShieldTicks: 48,
      hitFlashTicks: 0,
      ghostTicks: 0,
      reflectCooldownTicks: 0,
      reflectReady: false,
    };
  }

  private initMotes(count: number): void {
    const palette = ['#00f5a0', '#ff2e55', '#fbbf24', '#64748b'];
    for (let i = 0; i < count; i++) {
      this.motes.push({
        x: this.rng(),
        y: this.rng(),
        vx: (this.rng() - 0.5) * 0.014,
        vy: -0.008 - this.rng() * 0.016,
        size: 1 + this.rng() * 2,
        color: palette[i % palette.length],
        alpha: 0.16 + this.rng() * 0.34,
      });
    }
  }

  public reset(seed = 2026): void {
    this.rng = createSeededRng(seed);
    this.timeline = 1;
    this.tickInTimeline = 0;
    this.totalTicks = 0;
    this.fractureAlpha = 0.7;
    this.fractureProgress = 0;
    this.recordedHistory = [];
    this.activeRecording = [];
    this.clones = [];
    this.waves = [];
    this.particles = [];
    this.playerTrail = [];
    this.player = this.createPlayer();
    this.spawnShards();
    // Seed 1 immediate sparring echo on the auto demo so the lobby feels alive on frame 1!
    if (this.mode === 'auto') {
      this.seedOpeningEcho();
    } else if (this.savedRecording) {
      this.spawnReplayClone(0, this.savedRecording);
    }
  }

  private seedOpeningEcho(): void {
    const c = GAME_CONFIG.arenaWidth / 2;
    const frames: RecordedFrame[] = [];
    for (let t = 0; t < DEMO_TICKS_PER_TIMELINE; t++) {
      const a = t * 0.025 + Math.PI;
      const r = 185 + Math.sin(t * 0.04) * 58;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a * 1.15) * r;
      frames.push({
        tick: t,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: a + Math.PI / 2,
        isDashing: t % 170 >= 0 && t % 170 < 11,
        dashTriggered: t > 0 && t % 170 === 0,
        attackTriggered: t > 40 && t % 210 === 0,
      });
    }
    this.recordedHistory.push(frames);
    this.clones.push({
      id: 1,
      sourceTimeline: 1,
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
      color: CLONE_PALETTE[0],
    });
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
    const c = GAME_CONFIG.arenaWidth / 2;
    const pts = generateReachableShardPositions(3, this.timeline, { x: c, y: c }, Math.floor(this.rng() * 100000));
    this.shards = pts.map((pt, i) => ({
      id: i + 1,
      x: pt.x,
      y: pt.y,
      radius: GAME_CONFIG.shardRadius,
      collected: false,
      pulseOffset: i * 1.9 + this.timeline,
    }));
  }

  public addTapPulse(screenX: number, screenY: number): void {
    const color = this.tapPulses.length % 2 === 0 ? '#00f5a0' : '#fbbf24';
    this.tapPulses.push({
      x: screenX,
      y: screenY,
      radius: 8,
      maxRadius: this.lowEffects ? 72 : 112,
      alpha: 0.9,
      color,
    });
  }

  public step(): void {
    const dt = GAME_CONFIG.fixedDt;
    this.timeSec += dt;

    // Update ambient motes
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

    // Update reality-fracture visual
    if (this.fractureAlpha > 0.005) {
      this.fractureAlpha *= 0.93;
      this.fractureProgress = Math.min(1, this.fractureProgress + dt * 1.45);
    } else {
      this.fractureAlpha = 0;
    }

    // Update viewport tap pulses
    for (let i = this.tapPulses.length - 1; i >= 0; i--) {
      const tp = this.tapPulses[i];
      tp.radius += (tp.maxRadius - tp.radius) * 0.14 + 2.2;
      tp.alpha *= 0.92;
      if (tp.alpha <= 0.02 || tp.radius >= tp.maxRadius) {
        this.tapPulses.splice(i, 1);
      }
    }

    // Autonomous player update
    if (this.mode === 'replay' && this.savedRecording) {
      this.stepSavedReplayPlayer(this.savedRecording);
    } else {
      this.stepAutonomousPlayer(dt);
    }

    // Update clones
    this.stepClones();

    // Update waves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.ageTicks++;
      w.radius = GAME_CONFIG.playerRadius + (w.maxRadius - GAME_CONFIG.playerRadius) * Math.min(1, w.ageTicks / w.durationTicks);
      if (w.owner === 'player') {
        for (const cl of this.clones) {
          if (cl.active && !w.hitIds.has(cl.id) && distance(w.x, w.y, cl.x, cl.y) <= w.radius + cl.radius) {
            w.hitIds.add(cl.id);
            cl.stunTicks = 110;
            cl.hitFlashTicks = 8;
            this.spawnBurst(cl.x, cl.y, '#94a3b8', 8, 150);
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
    if (this.playerTrail.length > GAME_CONFIG.cloneTrailLength) this.playerTrail.shift();

    if (f.dashTriggered) this.spawnBurst(p.x, p.y, '#00f5a0', 6, 130);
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

    // Pick nearest uncollected shard as steering goal
    let goal: Vec2 = { x: GAME_CONFIG.arenaWidth / 2, y: GAME_CONFIG.arenaHeight / 2 };
    let bestD = Infinity;
    for (const s of this.shards) {
      if (s.collected) continue;
      const d = distance(p.x, p.y, s.x, s.y);
      if (d < bestD) {
        bestD = d;
        goal = s;
      }
    }

    // Gentle clone avoidance so choreography stays kinetic and dramatic
    let dirX = goal.x - p.x;
    let dirY = goal.y - p.y;
    let nearestCloneDist = Infinity;
    for (const cl of this.clones) {
      if (!cl.active) continue;
      const d = distance(p.x, p.y, cl.x, cl.y);
      if (d < nearestCloneDist) nearestCloneDist = d;
      if (d < 120 && d > 1) {
        dirX += ((p.x - cl.x) / d) * (120 - d) * 1.3;
        dirY += ((p.y - cl.y) / d) * (120 - d) * 1.3;
      }
    }

    const move = normalizeVector(dirX, dirY);
    if (Math.hypot(move.x, move.y) > 0.05) {
      p.angle = Math.atan2(move.y, move.x);
    }

    let dashTriggered = false;
    if (p.dashCooldownTicks === 0 && (nearestCloneDist < 95 || bestD > 260)) {
      dashTriggered = true;
      p.dashTicks = GAME_CONFIG.dashDurationTicks;
      p.dashCooldownTicks = 135;
      p.dashDirX = move.x || Math.cos(p.angle);
      p.dashDirY = move.y || Math.sin(p.angle);
      this.spawnBurst(p.x, p.y, '#00f5a0', 7, 145);
    }

    if (p.dashTicks > 0) {
      p.vx = p.dashDirX * GAME_CONFIG.dashSpeed * 0.85;
      p.vy = p.dashDirY * GAME_CONFIG.dashSpeed * 0.85;
      p.dashTicks--;
    } else {
      p.vx = move.x * GAME_CONFIG.playerSpeed * 0.88;
      p.vy = move.y * GAME_CONFIG.playerSpeed * 0.88;
    }

    const clamped = clampToArena(p.x + p.vx * dt, p.y + p.vy * dt, p.radius + 16);
    p.x = clamped.x;
    p.y = clamped.y;

    this.playerTrail.push({ x: p.x, y: p.y });
    if (this.playerTrail.length > GAME_CONFIG.cloneTrailLength) this.playerTrail.shift();

    let attackTriggered = false;
    if (p.attackCooldownTicks === 0 && nearestCloneDist < 125) {
      attackTriggered = true;
      p.attackCooldownTicks = 96;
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
      if (distance(this.player.x, this.player.y, s.x, s.y) <= this.player.radius + s.radius + 12) {
        s.collected = true;
        this.spawnBurst(s.x, s.y, '#fbbf24', 12, 180);
      } else {
        remaining++;
      }
    }
    if (remaining === 0) {
      this.spawnShards();
    }
  }

  private stepClones(): void {
    for (let i = 0; i < this.clones.length; i++) {
      const cl = this.clones[i];
      if (cl.stunTicks > 0) cl.stunTicks--;
      if (cl.hitFlashTicks > 0) cl.hitFlashTicks--;

      let f: RecordedFrame | null = null;
      if (this.mode === 'replay' && this.savedRecording) {
        const offsetTicks = i * 165;
        const idx = Math.floor((this.tickInTimeline + offsetTicks) / this.savedRecording.stride) % this.savedRecording.frames.length;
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
      if (cl.trail.length > GAME_CONFIG.cloneTrailLength) cl.trail.shift();

      if (f.attackTriggered && cl.stunTicks === 0 && !this.lowEffects) {
        this.waves.push({
          id: this.nextWaveId++,
          owner: 'clone',
          sourceCloneId: cl.id,
          x: cl.x,
          y: cl.y,
          radius: cl.radius,
          maxRadius: GAME_CONFIG.attackRadius * 0.9,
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
    this.player.spawnShieldTicks = 54;

    if (this.mode === 'replay' && this.savedRecording) {
      if (this.clones.length < DEMO_MAX_CLONES) {
        this.spawnReplayClone(this.clones.length, this.savedRecording);
      }
    } else {
      if (this.activeRecording.length > 100 && this.recordedHistory.length < DEMO_MAX_CLONES) {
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
      }
      this.activeRecording = [];
    }
    this.spawnShards();
    this.spawnBurst(GAME_CONFIG.arenaWidth / 2, GAME_CONFIG.arenaHeight / 2, '#ff2e55', 16, 200);
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    const cap = this.getMaxParticles();
    if (this.particles.length >= cap) return;
    const allowed = Math.min(count, cap - this.particles.length);
    for (let i = 0; i < allowed; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, allowed) + (this.rng() - 0.5) * 0.4;
      const sp = speed * (0.4 + this.rng() * 0.7);
      const life = 0.25 + this.rng() * 0.3;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.6 + this.rng() * 2.4,
        color,
        alpha: 0.9,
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
 * Browser loop hosting the isolated living homepage demo on the shared Canvas.
 * Stops completely when hidden or during real gameplay.
 */
export class LobbyDemoController {
  public readonly sim: LobbyDemoSimulation;
  private rafId: number | null = null;
  private lastTs = 0;
  private accumulator = 0;
  private running = false;
  private zoomProgress = 0; // 0 idle, 0..1 on seamless Play launch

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
      this.zoomProgress = Math.min(1, this.zoomProgress + dt * 2.8);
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
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, width, height);

    // 1. Subtle drifting ambient perspective grid spanning full viewport
    const gridSpacing = width < 520 ? 44 : 56;
    const driftX = reduced ? 0 : (this.sim.timeSec * 12) % gridSpacing;
    const driftY = reduced ? 0 : (this.sim.timeSec * 18) % gridSpacing;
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

    // 2. Compute responsive hero arena placement (split on desktop/landscape, top hero on portrait)
    const isLandscapeSplit = width >= 880 || (width > height && width >= 620);
    let heroCx: number;
    let heroCy: number;
    let heroSize: number;

    if (isLandscapeSplit) {
      const leftMenuWidth = Math.min(440, Math.max(320, width * 0.36));
      const rightW = Math.max(240, width - leftMenuWidth);
      heroCx = leftMenuWidth + rightW * 0.5;
      heroCy = height * 0.5;
      heroSize = Math.min(rightW * 0.88, height * 0.86);
    } else {
      const topChipReserve = height < 620 ? 38 : 34;
      const menuReserve = height < 620 ? 236 : height < 720 ? 268 : height < 800 ? 286 : 312;
      const heroAvailH = Math.max(150, height - menuReserve - topChipReserve);
      heroCx = width * 0.5;
      heroCy = topChipReserve + heroAvailH * 0.5;
      heroSize = Math.min(width * 0.9, heroAvailH * 0.92);
    }

    const zoomBoost = this.zoomProgress > 0 ? 1 + this.zoomProgress * this.zoomProgress * 0.55 : 1;
    const scale = (heroSize / GAME_CONFIG.arenaWidth) * zoomBoost;

    // 3. Ambient floating glitch motes across full viewport
    for (const m of this.sim.motes) {
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.fillRect(m.x * width, m.y * height, m.size, m.size);
    }
    ctx.globalAlpha = 1;

    // 4. Orbiting temporal rings centered behind the hero arena
    const ringBase = heroSize * 0.49 * zoomBoost;
    ctx.save();
    ctx.translate(heroCx, heroCy);

    const spin1 = reduced ? 0 : this.sim.timeSec * 0.14;
    ctx.rotate(spin1);
    ctx.beginPath();
    ctx.arc(0, 0, ringBase * 1.07, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 245, 160, 0.14)';
    ctx.setLineDash([18, 12]);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    if (!settings.lowEffects) {
      ctx.rotate(-spin1 * 2.1);
      ctx.beginPath();
      ctx.arc(0, 0, ringBase * 1.15, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 46, 85, 0.11)';
      ctx.setLineDash([6, 18]);
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // 5. Render the actual PARADOX hero arena using shared entity drawing routines
    ctx.save();
    ctx.translate(heroCx - (GAME_CONFIG.arenaWidth * scale) / 2, heroCy - (GAME_CONFIG.arenaHeight * scale) / 2);
    ctx.scale(scale, scale);

    const m = GAME_CONFIG.arenaMargin;
    const w = GAME_CONFIG.arenaWidth - m * 2;
    const h = GAME_CONFIG.arenaHeight - m * 2;

    // Deep obsidian floor + soft subtle radial depth (zero generic purple gradients)
    ctx.fillStyle = 'rgba(8, 11, 16, 0.92)';
    ctx.fillRect(m, m, w, h);

    // Subtle crisp internal grid
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    for (let x = m + 100; x < m + w; x += 100) {
      ctx.moveTo(x, m);
      ctx.lineTo(x, m + h);
    }
    for (let y = m + 100; y < m + h; y += 100) {
      ctx.moveTo(m, y);
      ctx.lineTo(m + w, y);
    }
    ctx.stroke();

    // Corner framing brackets
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(m, m, w, h);
    const bLen = 44;
    ctx.strokeStyle = this.sim.fractureAlpha > 0.25 ? '#ff2e55' : '#00f5a0';
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(m, m + bLen); ctx.lineTo(m, m); ctx.lineTo(m + bLen, m);
    ctx.moveTo(m + w - bLen, m); ctx.lineTo(m + w, m); ctx.lineTo(m + w, m + bLen);
    ctx.moveTo(m + w, m + h - bLen); ctx.lineTo(m + w, m + h); ctx.lineTo(m + w - bLen, m + h);
    ctx.moveTo(m + bLen, m + h); ctx.lineTo(m, m + h); ctx.lineTo(m, m + h - bLen);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Shared real-game entities!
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

    // Subtle timeline-fracture ring & horizontal slice every 15s
    if (this.sim.fractureAlpha > 0.02 && !reduced) {
      const c = GAME_CONFIG.arenaWidth / 2;
      ctx.beginPath();
      ctx.arc(c, c, this.sim.fractureProgress * 460, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff2e55';
      ctx.globalAlpha = this.sim.fractureAlpha * 0.55;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 46, 85, 0.06)';
      ctx.globalAlpha = this.sim.fractureAlpha;
      const bandY = m + ((this.sim.timeSec * 310) % (h - 28));
      ctx.fillRect(m, bandY, w, 14);
      ctx.globalAlpha = 1;
    }

    // Subtle corner timeline badge inside the hero arena
    ctx.fillStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`T0${Math.min(4, this.sim.timeline)} // ${this.sim.clones.length} ECHO${this.sim.clones.length === 1 ? '' : 'ES'}`, m + 20, m + 36);

    ctx.restore();

    // 6. Viewport-space interactive tap pulses
    for (const tp of this.sim.tapPulses) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, tp.radius, 0, Math.PI * 2);
      ctx.strokeStyle = tp.color;
      ctx.globalAlpha = tp.alpha;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, tp.radius * 0.55, 0, Math.PI * 2);
      ctx.globalAlpha = tp.alpha * 0.45;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // Subtle dark gradient scrim behind the left menu column (desktop) or bottom dock (mobile)
    if (isLandscapeSplit) {
      const scrim = ctx.createLinearGradient(0, 0, width * 0.46, 0);
      scrim.addColorStop(0, 'rgba(5, 7, 10, 0.92)');
      scrim.addColorStop(0.7, 'rgba(5, 7, 10, 0.65)');
      scrim.addColorStop(1, 'rgba(5, 7, 10, 0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width * 0.46, height);
    } else {
      const scrim = ctx.createLinearGradient(0, height * 0.48, 0, height);
      scrim.addColorStop(0, 'rgba(5, 7, 10, 0)');
      scrim.addColorStop(0.45, 'rgba(5, 7, 10, 0.72)');
      scrim.addColorStop(1, 'rgba(5, 7, 10, 0.94)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, height * 0.48, width, height * 0.52);
    }

    // Brief temporal flash on Play launch zoom
    if (this.zoomProgress > 0.05 && !reduced) {
      ctx.fillStyle = '#00f5a0';
      ctx.globalAlpha = Math.sin(this.zoomProgress * Math.PI) * 0.16;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  }
}
