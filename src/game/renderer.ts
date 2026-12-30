import type { AnomalyDefinition } from './anomalies.ts';
import { getArenaVertices, resolveArenaGeometry, type ArenaGeometry } from './arena.ts';
import type { ResolvedObstacle } from './obstacles.ts';
import type { CosmeticItemDef, ShipShapeMeta } from './content/cosmetics.ts';
import { BASELINE_LEVEL_CONFIG, type ArenaThemeConfig, type LevelConfig } from './content/levels.ts';
import type { EchoFusionTelegraph, ParadoxBossEntity } from './fractureRuntime.ts';
import { getEquippedCosmeticDef } from './progression/cosmetics.ts';
import {
  type CloneEntity,
  type EnergyShard,
  type EnergyWave,
  type FloatingText,
  type GameSettings,
  type GlitchPortalPair,
  type LaserBeamEntity,
  type MeteorStrike,
  type Particle,
  type PlayerEntity,
  type TimeBombEntity,
  type Vec2,
} from './types.ts';

export function drawShipGeometry(
  ctx: CanvasRenderingContext2D,
  kind: ShipShapeMeta['kind'],
  r: number,
  fill: string,
  stroke: string,
  core: string
): void {
  ctx.beginPath();
  switch (kind) {
    case 'delta_wing':
      ctx.moveTo(r * 1.18, 0);
      ctx.lineTo(-r * 0.72, -r * 1.08);
      ctx.lineTo(-r * 0.42, -r * 0.25);
      ctx.lineTo(-r * 0.85, 0);
      ctx.lineTo(-r * 0.42, r * 0.25);
      ctx.lineTo(-r * 0.72, r * 1.08);
      break;
    case 'interceptor':
      ctx.moveTo(r * 1.28, -r * 0.24);
      ctx.lineTo(r * 0.52, -r * 0.28);
      ctx.lineTo(-r * 0.78, -r * 0.92);
      ctx.lineTo(-r * 0.38, 0);
      ctx.lineTo(-r * 0.78, r * 0.92);
      ctx.lineTo(r * 0.52, r * 0.28);
      ctx.lineTo(r * 1.28, r * 0.24);
      ctx.lineTo(r * 0.86, 0);
      break;
    case 'crane':
      ctx.moveTo(r * 1.3, 0);
      ctx.lineTo(r * 0.15, -r * 0.38);
      ctx.lineTo(-r * 0.32, -r * 1.12);
      ctx.lineTo(-r * 0.46, -r * 0.28);
      ctx.lineTo(-r * 0.96, 0);
      ctx.lineTo(-r * 0.46, r * 0.28);
      ctx.lineTo(-r * 0.32, r * 1.12);
      ctx.lineTo(r * 0.15, r * 0.38);
      break;
    case 'void_dart':
      ctx.moveTo(r * 1.38, 0);
      ctx.lineTo(-r * 0.2, -r * 0.42);
      ctx.lineTo(-r * 0.94, -r * 0.62);
      ctx.lineTo(-r * 0.52, 0);
      ctx.lineTo(-r * 0.94, r * 0.62);
      ctx.lineTo(-r * 0.2, r * 0.42);
      break;
    case 'chrono_prism':
      ctx.moveTo(r * 1.2, 0);
      ctx.lineTo(0, -r * 0.86);
      ctx.lineTo(-r * 0.92, 0);
      ctx.lineTo(0, r * 0.86);
      break;
    case 'solar_kite':
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(r * 0.12, -r * 0.98);
      ctx.lineTo(-r * 0.85, -r * 0.38);
      ctx.lineTo(-r * 0.6, 0);
      ctx.lineTo(-r * 0.85, r * 0.38);
      ctx.lineTo(r * 0.12, r * 0.98);
      break;
    case 'sovereign':
      ctx.moveTo(r * 1.32, 0);
      ctx.lineTo(r * 0.45, -r * 0.46);
      ctx.lineTo(r * 0.08, -r * 1.05);
      ctx.lineTo(-r * 0.52, -r * 0.52);
      ctx.lineTo(-r * 0.95, -r * 0.72);
      ctx.lineTo(-r * 0.56, 0);
      ctx.lineTo(-r * 0.95, r * 0.72);
      ctx.lineTo(-r * 0.52, r * 0.52);
      ctx.lineTo(r * 0.08, r * 1.05);
      ctx.lineTo(r * 0.45, r * 0.46);
      break;
    case 'paper_plane':
    default:
      ctx.moveTo(r * 1.24, 0);
      ctx.lineTo(-r * 0.76, -r * 0.86);
      ctx.lineTo(-r * 0.36, 0);
      ctx.lineTo(-r * 0.76, r * 0.86);
      break;
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(r * 0.14, 0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = core;
  ctx.fill();
}

export interface ArenaFrame {
  originX: number;
  originY: number;
  drawSize: number;
  drawW: number;
  drawH: number;
  scale: number;
}

export function worldToScreen(wx: number, wy: number, frame: ArenaFrame): Vec2 {
  return {
    x: frame.originX + wx * frame.scale,
    y: frame.originY + wy * frame.scale,
  };
}

export function screenToWorld(sx: number, sy: number, frame: ArenaFrame): Vec2 {
  const inv = frame.scale > 1e-6 ? 1 / frame.scale : 1;
  return {
    x: (sx - frame.originX) * inv,
    y: (sy - frame.originY) * inv,
  };
}

/** Traces a single closed subpath for square, rect, circle, or hex arena geometry. */
export function traceArenaSubpath(ctx: CanvasRenderingContext2D, geom: ArenaGeometry): void {
  if (geom.shape === 'circle') {
    ctx.moveTo(geom.cx + geom.radius, geom.cy);
    ctx.arc(geom.cx, geom.cy, geom.radius, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  const verts = getArenaVertices(geom);
  if (verts.length === 0) return;
  ctx.moveTo(verts[0].x, verts[0].y);
  for (let i = 1; i < verts.length; i++) {
    ctx.lineTo(verts[i].x, verts[i].y);
  }
  ctx.closePath();
}

export interface RenderState {
  player: PlayerEntity;
  playerTrail: readonly Vec2[];
  clones: readonly CloneEntity[];
  waves: readonly EnergyWave[];
  beams: readonly LaserBeamEntity[];
  bombs: readonly TimeBombEntity[];
  meteors: readonly MeteorStrike[];
  portalPair: GlitchPortalPair | null;
  shards: readonly EnergyShard[];
  particles: readonly Particle[];
  floatingTexts: readonly FloatingText[];
  timeline: number;
  timeSec: number;
  timeRemainingSec: number;
  transitionTicksRemaining: number;
  transitionTotalTicks: number;
  countdownValue: number;
  activeAnomaly: AnomalyDefinition | null;
  arenaInset: number;
  arenaLabel?: string;
  obstacles?: readonly ResolvedObstacle[];
  timeFrozen: boolean;
  shakeX: number;
  shakeY: number;
  flashAlpha: number;
  flashColor: string;
  isMenuBackdrop: boolean;
  level?: LevelConfig;
  secondaryAnomaly?: AnomalyDefinition | null;
  fusionTelegraph?: EchoFusionTelegraph | null;
  boss?: ParadoxBossEntity | null;
  settings: GameSettings;
}

const COLORS = {
  bg: '#05070a',
  arenaFloor: '#080b10',
  gridMinor: 'rgba(148, 163, 184, 0.055)',
  gridMajor: 'rgba(148, 163, 184, 0.11)',
  wall: '#1e293b',
  player: '#00f5a0',
  playerGlow: 'rgba(0, 245, 160, 0.28)',
  playerCore: '#e6fff5',
  cloneStunned: '#64748b',
  shard: '#fbbf24',
  shardGlow: 'rgba(251, 191, 36, 0.26)',
  shardCore: '#fef3c7',
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return hex;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class ArenaRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private level: LevelConfig = BASELINE_LEVEL_CONFIG;
  private equippedShip: CosmeticItemDef;
  private equippedTheme: CosmeticItemDef;
  private equippedTrail: CosmeticItemDef;
  private equippedPulse: CosmeticItemDef;
  private equippedDash: CosmeticItemDef;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;
    this.equippedShip = getEquippedCosmeticDef('ship');
    this.equippedTheme = getEquippedCosmeticDef('arena_theme');
    this.equippedTrail = getEquippedCosmeticDef('trail');
    this.equippedPulse = getEquippedCosmeticDef('pulse');
    this.equippedDash = getEquippedCosmeticDef('dash');
    this.resize();
  }

  public refreshCosmetics(): void {
    this.equippedShip = getEquippedCosmeticDef('ship');
    this.equippedTheme = getEquippedCosmeticDef('arena_theme');
    this.equippedTrail = getEquippedCosmeticDef('trail');
    this.equippedPulse = getEquippedCosmeticDef('pulse');
    this.equippedDash = getEquippedCosmeticDef('dash');
  }

  private getEffectiveTheme(): ArenaThemeConfig & { gridColor?: string } {
    const base = this.level.arena.theme;
    if (this.equippedTheme && !this.equippedTheme.isDefault && this.equippedTheme.arenaTheme) {
      return {
        ...base,
        ...this.equippedTheme.arenaTheme,
        clonePalette: base.clonePalette,
      };
    }
    return base;
  }

  public resize(lowEffects = false): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(1, rect?.width ?? window.innerWidth);
    const cssH = Math.max(1, rect?.height ?? window.innerHeight);
    const dprCap = lowEffects ? 1.5 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
  }

  public setLevel(level: LevelConfig): void {
    this.level = level;
  }

  public computeArenaFrame(isMenuBackdrop = false): ArenaFrame {
    const isPortrait = this.height > this.width * 1.08;
    const topReserve = isMenuBackdrop ? 12 : isPortrait ? (this.height < 620 ? 74 : 84) : this.height < 480 ? 58 : 68;
    const bottomReserve = isMenuBackdrop ? 12 : isPortrait ? (this.height < 620 ? 128 : 152) : this.height < 480 ? 10 : 16;
    const sideReserve = isMenuBackdrop
      ? 8
      : isPortrait
        ? 6
        : Math.max(132, Math.min(220, this.width * 0.2));

    const availW = Math.max(180, this.width - sideReserve * 2);
    const availH = Math.max(180, this.height - topReserve - bottomReserve);
    const scale = Math.min(availW / this.level.arena.width, availH / this.level.arena.height);
    const drawW = this.level.arena.width * scale;
    const drawH = this.level.arena.height * scale;
    const drawSize = Math.max(drawW, drawH);
    const originX = (this.width - drawW) / 2;
    const originY = topReserve + (availH - drawH) / 2;
    return { originX, originY, drawSize, drawW, drawH, scale };
  }

  public render(state: RenderState): void {
    if (state.level && state.level !== this.level) {
      this.level = state.level;
    }
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = this.getEffectiveTheme().background;
    ctx.fillRect(0, 0, this.width, this.height);
    // Responsive arena framing driven by LevelConfig dimensions
    const { originX, originY, scale } = this.computeArenaFrame(state.isMenuBackdrop);

    ctx.save();
    ctx.translate(
      originX + (state.settings.screenShake ? state.shakeX * scale : 0),
      originY + (state.settings.screenShake ? state.shakeY * scale : 0)
    );
    ctx.scale(scale, scale);

    this.drawArena(ctx, state);
    this.drawAnomalyUnderlay(ctx, state);
    this.drawObstacles(ctx, state);
    this.drawPortals(ctx, state.portalPair, state.timeSec, state.settings.reducedMotion);
    this.drawMeteors(ctx, state.meteors, state.settings.reducedMotion);
    this.drawShards(ctx, state.shards, state.timeSec, state.settings.reducedMotion);
    this.drawBombs(ctx, state.bombs, state.timeSec);
    this.drawWaves(ctx, state.waves);
    this.drawBeams(ctx, state.beams);
    this.drawFusionTelegraph(ctx, state.fusionTelegraph);
    this.drawClones(ctx, state.clones, state.timeSec, state.settings.reducedMotion);
    this.drawBoss(ctx, state.boss, state.timeSec);
    if (!state.isMenuBackdrop) {
      this.drawPlayer(ctx, state.player, state.playerTrail, state.timeSec);
    }
    this.drawParticles(ctx, state.particles);

    // Darkness spotlight mask (primary or secondary under Anomaly Collision)
    if (
      (state.activeAnomaly?.id === 'darkness' || state.secondaryAnomaly?.id === 'darkness') &&
      !state.isMenuBackdrop
    ) {
      this.drawDarknessMask(ctx, state);
      this.drawObstacleDarknessRim(ctx, state);
    }

    // Subtle icy blue Time Freeze overlay clipped to active arena shape
    if (state.timeFrozen && !state.isMenuBackdrop) {
      const geom = resolveArenaGeometry(this.level.arena, 0);
      ctx.beginPath();
      traceArenaSubpath(ctx, geom);
      ctx.fillStyle = 'rgba(103, 232, 249, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.65)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    this.drawFloatingTexts(ctx, state.floatingTexts);
    this.drawTransitionOverlay(ctx, state);
    this.drawCountdownOverlay(ctx, state);

    ctx.restore();

    if (state.flashAlpha > 0.01 && !state.settings.reducedMotion) {
      ctx.fillStyle = state.flashColor;
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalAlpha = 1;
    }
  }

  public getContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  public getViewport(): { width: number; height: number; dpr: number } {
    return { width: this.width, height: this.height, dpr: this.dpr };
  }

  /** Reuses real gameplay visuals inside the isolated living lobby hero canvas. */
  public renderSharedEntities(
    player: PlayerEntity,
    playerTrail: readonly Vec2[],
    clones: readonly CloneEntity[],
    waves: readonly EnergyWave[],
    shards: readonly EnergyShard[],
    particles: readonly Particle[],
    timeSec: number,
    reducedMotion: boolean
  ): void {
    const ctx = this.ctx;
    this.drawShards(ctx, shards, timeSec, reducedMotion);
    this.drawWaves(ctx, waves);
    this.drawClones(ctx, clones, timeSec, reducedMotion);
    this.drawPlayer(ctx, player, playerTrail, timeSec);
    this.drawParticles(ctx, particles);
  }

  private drawArena(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const theme = this.getEffectiveTheme();
    const geom = resolveArenaGeometry(this.level.arena, 0);
    const m = this.level.arena.margin;
    const w = this.level.arena.width - m * 2;
    const h = this.level.arena.height - m * 2;
    const cx = geom.cx;
    const cy = geom.cy;

    // Clipped interior floor, vignette, and grid
    ctx.save();
    ctx.beginPath();
    traceArenaSubpath(ctx, geom);
    ctx.clip();

    ctx.fillStyle =
      state.activeAnomaly?.id === 'frozen_ground' ? '#071019' : theme.floor;
    ctx.fillRect(0, 0, this.level.arena.width, this.level.arena.height);

    const vig = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(w, h) * 0.62);
    vig.addColorStop(
      0,
      state.activeAnomaly?.id === 'frozen_ground'
        ? 'rgba(56, 189, 248, 0.08)'
        : 'rgba(15, 23, 34, 0.42)'
    );
    vig.addColorStop(1, 'rgba(5, 7, 10, 0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.level.arena.width, this.level.arena.height);

    // Subtle crisp grid clipped to arena contour
    ctx.beginPath();
    ctx.strokeStyle =
      state.activeAnomaly?.id === 'frozen_ground'
        ? 'rgba(56, 189, 248, 0.08)'
        : theme.gridColor ?? COLORS.gridMinor;
    ctx.lineWidth = 1;
    for (let x = m + 50; x < m + w; x += 50) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.level.arena.height);
    }
    for (let y = m + 50; y < m + h; y += 50) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.level.arena.width, y);
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.lineWidth = 1;
    for (let x = m + 100; x < m + w; x += 100) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.level.arena.height);
    }
    for (let y = m + 100; y < m + h; y += 100) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.level.arena.width, y);
    }
    ctx.stroke();

    // Center timeline clock ring & data-driven CH 01 · EP 01 campaign floor label
    const progress = Math.max(
      0,
      Math.min(1, state.timeRemainingSec / this.level.timeline.durationSec)
    );
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (!state.isMenuBackdrop) {
      const urgent = state.timeRemainingSec <= 4;
      ctx.beginPath();
      ctx.arc(0, 0, 86, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.strokeStyle = urgent
        ? 'rgba(255, 46, 85, 0.45)'
        : state.activeAnomaly
          ? state.activeAnomaly.accent
          : hexToRgba(theme.player, 0.24);
      ctx.globalAlpha = urgent ? 1 : 0.42;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = urgent ? 'rgba(255, 46, 85, 0.11)' : 'rgba(148, 163, 184, 0.065)';
      ctx.font = '700 68px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(state.timeline).padStart(2, '0'), 0, state.arenaLabel ? -4 : 4);

      if (state.arenaLabel) {
        ctx.fillStyle = hexToRgba(theme.player, 0.34);
        ctx.font = '700 13px "Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(state.arenaLabel, 0, 44);
      }
    }
    ctx.restore();
    ctx.restore(); // end arena clip

    // Outer boundary following active arena shape
    ctx.beginPath();
    traceArenaSubpath(ctx, geom);
    ctx.strokeStyle = theme.wall;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Shape-specific accent markers
    const bLen = 30;
    const isLate = state.timeline >= Math.max(2, this.level.timeline.totalTimelines - 1);
    const accent = state.activeAnomaly?.accent ?? (isLate && this.level.timeline.totalTimelines >= 5 ? '#ff2e55' : theme.player);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (geom.shape === 'circle') {
      for (let i = 0; i < 4; i++) {
        const mid = (Math.PI / 2) * i + Math.PI / 4;
        ctx.moveTo(
          cx + Math.cos(mid - 0.12) * geom.radius,
          cy + Math.sin(mid - 0.12) * geom.radius
        );
        ctx.arc(cx, cy, geom.radius, mid - 0.12, mid + 0.12);
      }
    } else if (geom.shape === 'hex') {
      const verts = getArenaVertices(geom);
      for (let i = 0; i < verts.length; i++) {
        const prev = verts[(i + verts.length - 1) % verts.length];
        const curr = verts[i];
        const next = verts[(i + 1) % verts.length];
        const d1 = Math.hypot(prev.x - curr.x, prev.y - curr.y) || 1;
        const d2 = Math.hypot(next.x - curr.x, next.y - curr.y) || 1;
        const len = Math.min(24, d1 * 0.25, d2 * 0.25);
        ctx.moveTo(curr.x + ((prev.x - curr.x) / d1) * len, curr.y + ((prev.y - curr.y) / d1) * len);
        ctx.lineTo(curr.x, curr.y);
        ctx.lineTo(curr.x + ((next.x - curr.x) / d2) * len, curr.y + ((next.y - curr.y) / d2) * len);
      }
    } else {
      const minX = cx - geom.halfW;
      const maxX = cx + geom.halfW;
      const minY = cy - geom.halfH;
      const maxY = cy + geom.halfH;
      ctx.moveTo(minX, minY + bLen); ctx.lineTo(minX, minY); ctx.lineTo(minX + bLen, minY);
      ctx.moveTo(maxX - bLen, minY); ctx.lineTo(maxX, minY); ctx.lineTo(maxX, minY + bLen);
      ctx.moveTo(maxX, maxY - bLen); ctx.lineTo(maxX, maxY); ctx.lineTo(maxX - bLen, maxY);
      ctx.moveTo(minX + bLen, maxY); ctx.lineTo(minX, maxY); ctx.lineTo(minX, maxY - bLen);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawAnomalyUnderlay(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const anomaly = state.activeAnomaly;
    if (!anomaly || state.isMenuBackdrop) return;
    const cx = this.level.arena.width / 2;
    const cy = this.level.arena.height / 2;

    if (anomaly.id === 'black_hole') {
      const pullR = anomaly.blackHolePullRadius ?? 290;
      ctx.save();
      ctx.translate(cx, cy);

      ctx.beginPath();
      ctx.arc(0, 0, pullR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      const swirl = state.settings.reducedMotion ? 0 : state.timeSec * 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, 56 + i * 28, swirl + i * 2.1, swirl + i * 2.1 + 1.45);
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fillStyle = '#020206';
      ctx.fill();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    if (anomaly.id === 'shrinking_arena') {
      const maxInset = anomaly.shrinkMaxInset ?? 108;
      const inset = state.arenaInset;
      const outerGeom = resolveArenaGeometry(this.level.arena, 0);
      const innerGeom = resolveArenaGeometry(this.level.arena, inset);
      const finalGeom = resolveArenaGeometry(this.level.arena, maxInset);

      // Danger zone shade outside current shrinking wall (works for every convex shape)
      ctx.beginPath();
      traceArenaSubpath(ctx, outerGeom);
      traceArenaSubpath(ctx, innerGeom);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.14)';
      ctx.fill('evenodd');

      // Final safe zone dashed guide
      ctx.beginPath();
      traceArenaSubpath(ctx, finalGeom);
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.32)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Active closing wall
      ctx.beginPath();
      traceArenaSubpath(ctx, innerGeom);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  private drawPortals(
    ctx: CanvasRenderingContext2D,
    pair: GlitchPortalPair | null,
    timeSec: number,
    reducedMotion: boolean
  ): void {
    if (!pair) return;
    const drawGate = (pos: Vec2, color: string, spinDir: number) => {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(reducedMotion ? 0 : timeSec * 2.2 * spinDir);
      ctx.beginPath();
      ctx.arc(0, 0, pair.radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = pair.cooldownTicks > 0 ? 0.12 : 0.2;
      ctx.fill();
      ctx.globalAlpha = pair.cooldownTicks > 0 ? 0.35 : 0.92;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([9, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, pair.radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#05070a';
      ctx.fill();
      ctx.restore();
    };
    drawGate(pair.a, '#22d3ee', 1);
    drawGate(pair.b, '#e879f9', -1);
  }

  private drawMeteors(
    ctx: CanvasRenderingContext2D,
    meteors: readonly MeteorStrike[],
    reducedMotion: boolean
  ): void {
    for (const m of meteors) {
      ctx.save();
      ctx.translate(m.x, m.y);
      if (!m.impacted) {
        const progress = 1 - m.warnTicks / m.maxWarnTicks;
        ctx.beginPath();
        ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 113, 133, 0.1)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Filling inner ring indicates exact impact moment
        ctx.beginPath();
        ctx.arc(0, 0, m.radius * progress, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 113, 133, 0.26)';
        ctx.fill();
      } else {
        const t = m.impactAgeTicks / m.impactDurationTicks;
        const alpha = Math.max(0, 1 - t);
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(0, 0, m.radius * (reducedMotion ? 1 : 0.95 + t * 0.35), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 113, 133, 0.42)';
        ctx.fill();
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawShards(
    ctx: CanvasRenderingContext2D,
    shards: readonly EnergyShard[],
    timeSec: number,
    reducedMotion: boolean
  ): void {
    for (const shard of shards) {
      if (shard.collected) continue;
      const bob = reducedMotion ? 0 : Math.sin(timeSec * 4.2 + shard.pulseOffset) * 2.5;
      const spin = reducedMotion ? Math.PI / 4 : timeSec * 1.4 + shard.pulseOffset;
      const pulse = reducedMotion ? 1 : 1 + Math.sin(timeSec * 5 + shard.pulseOffset) * 0.14;

      ctx.save();
      ctx.translate(shard.x, shard.y + bob);

      ctx.beginPath();
      ctx.arc(0, 0, shard.radius * 1.7 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.shardGlow;
      ctx.globalAlpha = 0.38;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.beginPath();
      ctx.arc(0, 0, shard.radius * 1.45 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.rotate(spin);
      const r = shard.radius * 0.92;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.2);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r * 1.2);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.fillStyle = COLORS.shard;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -r * 0.6);
      ctx.lineTo(r * 0.42, 0);
      ctx.lineTo(0, r * 0.6);
      ctx.lineTo(-r * 0.42, 0);
      ctx.closePath();
      ctx.fillStyle = COLORS.shardCore;
      ctx.fill();

      ctx.restore();
    }
  }

  private drawBombs(ctx: CanvasRenderingContext2D, bombs: readonly TimeBombEntity[], timeSec: number): void {
    for (const bomb of bombs) {
      const color = bomb.suppressed
        ? COLORS.cloneStunned
        : bomb.owner === 'player'
          ? '#00f5a0'
          : '#fb7185';

      ctx.save();
      ctx.translate(bomb.x, bomb.y);
      if (!bomb.detonated) {
        const prog = 1 - bomb.fuseTicks / bomb.maxFuseTicks;
        const blink = Math.floor(timeSec * (8 + prog * 18)) % 2 === 0;
        ctx.beginPath();
        ctx.arc(0, 0, bomb.blastRadius, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.25 + prog * 0.3;
        ctx.setLineDash([7, 7]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 12 + prog * 4, 0, Math.PI * 2);
        ctx.fillStyle = blink ? color : '#0f172a';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        const t = bomb.blastAgeTicks / bomb.blastDurationTicks;
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.beginPath();
        ctx.arc(0, 0, bomb.blastRadius * (0.45 + t * 0.6), 0, Math.PI * 2);
        ctx.fillStyle = bomb.suppressed ? 'rgba(100,116,139,0.2)' : bomb.owner === 'player' ? 'rgba(0,245,160,0.25)' : 'rgba(251,113,133,0.28)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, 6 * (1 - t));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawBeams(ctx: CanvasRenderingContext2D, beams: readonly LaserBeamEntity[]): void {
    for (const beam of beams) {
      const t = beam.ageTicks / beam.durationTicks;
      const alpha = Math.max(0, 1 - t);
      const color = beam.suppressed
        ? COLORS.cloneStunned
        : beam.owner === 'player'
          ? '#00f5a0'
          : '#ff2e55';

      ctx.save();
      ctx.translate(beam.x, beam.y);
      ctx.rotate(beam.angle);
      ctx.globalAlpha = alpha;

      if (beam.suppressed) {
        ctx.strokeStyle = color;
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(beam.range, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const w = beam.width * (1 - t * 0.45);
        ctx.fillStyle = color;
        ctx.fillRect(0, -w * 0.5, beam.range, w);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, -w * 0.2, beam.range, w * 0.4);
      }
      ctx.restore();
    }
  }

  private drawWaves(ctx: CanvasRenderingContext2D, waves: readonly EnergyWave[]): void {
    for (const wave of waves) {
      const t = wave.ageTicks / wave.durationTicks;
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      ctx.translate(wave.x, wave.y);

      if (wave.suppressed) {
        ctx.strokeStyle = COLORS.cloneStunned;
        ctx.globalAlpha = alpha * 0.45;
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, wave.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (wave.owner === 'player') {
        const pulseMeta = this.equippedPulse.pulse;
        const color = wave.reflected ? '#a7f3d0' : pulseMeta?.color ?? this.getEffectiveTheme().player;
        const coreColor = pulseMeta?.core ?? COLORS.playerCore;
        const rings = Math.max(1, Math.min(3, pulseMeta?.rings ?? 1));
        ctx.beginPath();
        ctx.arc(0, 0, wave.radius, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(color, 0.14);
        ctx.globalAlpha = alpha;
        ctx.fill();

        if (pulseMeta?.dashed) ctx.setLineDash([12, 8]);
        for (let rIdx = 0; rIdx < rings; rIdx++) {
          const scale = 1 - rIdx * 0.22;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2, wave.radius * scale), 0, Math.PI * 2);
          ctx.strokeStyle = rIdx === 0 ? color : coreColor;
          ctx.lineWidth = rIdx === 0 ? Math.max(1.5, 4.5 * (1 - t)) : 1.5;
          ctx.globalAlpha = alpha * (rIdx === 0 ? 0.95 : 0.55);
          ctx.stroke();
        }
        if (pulseMeta?.dashed) ctx.setLineDash([]);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, wave.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 46, 85, 0.12)';
        ctx.globalAlpha = alpha;
        ctx.fill();

        ctx.strokeStyle = '#ff2e55';
        ctx.lineWidth = Math.max(1.5, 4 * (1 - t));
        ctx.globalAlpha = alpha * 0.9;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawClones(
    ctx: CanvasRenderingContext2D,
    clones: readonly CloneEntity[],
    timeSec: number,
    reducedMotion: boolean
  ): void {
    for (const clone of clones) {
      if (!clone.active) continue;
      const isStunned = clone.stunTicks > 0;
      const flicker = isStunned && !reducedMotion && Math.floor(timeSec * 18) % 2 === 0;
      const baseColor = isStunned ? COLORS.cloneStunned : clone.color;

      // Motion trail
      for (let i = 0; i < clone.trail.length; i++) {
        const pt = clone.trail[i];
        const ratio = (i + 1) / (clone.trail.length + 1);
        ctx.save();
        ctx.globalAlpha = ratio * (clone.isDashing ? 0.34 : 0.16);
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, clone.radius * (0.42 + ratio * 0.38), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(clone.x, clone.y);

      // Unique outer halo/ring per timeline index makes clones visually distinguishable
      if (isStunned) {
        ctx.beginPath();
        ctx.arc(0, 0, clone.radius + 9, 0, Math.PI * 2);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, clone.radius + 7, 0, Math.PI * 2);
        ctx.strokeStyle = baseColor;
        ctx.globalAlpha = clone.isDashing ? 0.6 : 0.25;
        ctx.lineWidth = clone.sourceTimeline >= 4 ? 2 : 1.2;
        if (clone.sourceTimeline % 2 === 0) ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      // Chevron body
      ctx.rotate(clone.angle);
      const r = clone.radius;
      ctx.beginPath();
      ctx.moveTo(r * 1.18, 0);
      ctx.lineTo(-r * 0.78, -r * 0.85);
      ctx.lineTo(-r * 0.38, 0);
      ctx.lineTo(-r * 0.78, r * 0.85);
      ctx.closePath();

      ctx.fillStyle = clone.hitFlashTicks > 0 ? '#ffffff' : flicker ? '#1e293b' : '#1b0710';
      ctx.fill();
      ctx.strokeStyle = clone.hitFlashTicks > 0 ? '#ffffff' : baseColor;
      ctx.lineWidth = isStunned ? 2 : 2.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(r * 0.12, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isStunned ? '#cbd5e1' : baseColor;
      ctx.fill();
      ctx.restore();

      // Timeline identifier tag
      ctx.save();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isStunned ? '#94a3b8' : baseColor;
      ctx.fillText(isStunned ? 'STUN' : `T${clone.sourceTimeline}`, clone.x, clone.y - clone.radius - 11);
      ctx.restore();
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: PlayerEntity,
    trail: readonly Vec2[],
    timeSec: number
  ): void {
    const isDashing = player.dashTicks > 0;
    const isGhost = player.ghostTicks > 0;
    const isProtected = player.spawnShieldTicks > 0 || isDashing;
    const blinkSkip =
      player.invulnTicks > 0 && Math.floor(player.invulnTicks / 4) % 2 === 0;

    const shipMeta = this.equippedShip.ship;
    const playerColor = shipMeta?.primary ?? this.getEffectiveTheme().player;
    const playerCore = shipMeta?.core ?? COLORS.playerCore;
    const trailMeta = this.equippedTrail.trail;
    const dashMeta = this.equippedDash.dash;
    for (let i = 0; i < trail.length; i++) {
      const pt = trail[i];
      const ratio = (i + 1) / (trail.length + 1);
      ctx.save();
      ctx.globalAlpha = ratio * (isDashing ? 0.52 : isGhost ? 0.3 : 0.24);
      const tColor = isGhost
        ? '#c4b5fd'
        : isDashing && dashMeta
          ? dashMeta.color
          : trailMeta?.style === 'prism' && i % 2 === 0
            ? trailMeta.accent
            : trailMeta?.color ?? playerColor;
      ctx.fillStyle = tColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, player.radius * (0.4 + ratio * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(player.x, player.y);

    if (isDashing && dashMeta?.ring) {
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 16, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(dashMeta.color, 0.72);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (player.reflectReady) {
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 14, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (isProtected) {
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 10, 0, Math.PI * 2);
      ctx.strokeStyle = playerColor;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.rotate(timeSec * 3.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.rotate(-timeSec * 3.5);
      ctx.globalAlpha = 1;
    }

    ctx.beginPath();
    ctx.arc(0, 0, player.radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = isGhost ? 'rgba(196, 181, 253, 0.22)' : hexToRgba(playerColor, 0.28);
    ctx.fill();

    if (!blinkSkip) {
      ctx.globalAlpha = isGhost ? 0.52 : 1;
      ctx.rotate(player.angle);
      drawShipGeometry(
        ctx,
        shipMeta?.kind ?? 'paper_plane',
        player.radius,
        player.hitFlashTicks > 0 ? '#ff2e55' : isGhost ? '#c4b5fd' : playerColor,
        playerCore,
        playerCore
      );
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private drawDarknessMask(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const m = this.level.arena.margin;
    const radius = state.activeAnomaly?.darknessRadius ?? 235;
    const px = state.player.x;
    const py = state.player.y;

    ctx.save();
    ctx.beginPath();
    ctx.rect(m, m, this.level.arena.width - m * 2, this.level.arena.height - m * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(px, py, radius * 0.42, px, py, radius * 1.2);
    grad.addColorStop(0, 'rgba(3, 5, 8, 0)');
    grad.addColorStop(0.7, 'rgba(3, 5, 8, 0.72)');
    grad.addColorStop(1, 'rgba(3, 5, 8, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(m, m, this.level.arena.width - m * 2, this.level.arena.height - m * 2);

    // Keep faint amber shard beacons glowing through darkness for fairness
    for (const shard of state.shards) {
      if (shard.collected) continue;
      ctx.beginPath();
      ctx.arc(shard.x, shard.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: readonly Particle[]): void {
    for (const p of particles) {
      const alpha = Math.max(0, (p.life / p.maxLife) * p.alpha);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, texts: readonly FloatingText[]): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    for (const t of texts) {
      const alpha = Math.max(0, t.life / t.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawTransitionOverlay(ctx: CanvasRenderingContext2D, state: RenderState): void {
    if (state.transitionTicksRemaining <= 0 || state.isMenuBackdrop) return;
    const theme = this.level.arena.theme;
    const progress = 1 - state.transitionTicksRemaining / Math.max(1, state.transitionTotalTicks);
    const alpha = Math.sin(progress * Math.PI);
    const cx = this.level.arena.width / 2;
    const cy = this.level.arena.height / 2;
    const accent = state.activeAnomaly?.accent ?? (state.timeline === 1 ? theme.player : '#ff2e55');

    ctx.save();
    if (!state.settings.reducedMotion) {
      // Fragmented counter-rotating shockwave rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(progress * 1.4);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = alpha * 0.72;
      ctx.lineWidth = 3;
      const r1 = 90 + progress * Math.max(this.level.arena.width, this.level.arena.height) * 0.56;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r1, i * (Math.PI / 2) + 0.14, i * (Math.PI / 2) + 1.05);
        ctx.stroke();
      }
      ctx.rotate(-progress * 2.6);
      ctx.globalAlpha = alpha * 0.38;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r1 * 0.68, i * ((Math.PI * 2) / 3) + 0.25, i * ((Math.PI * 2) / 3) + 1.45);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle horizontal temporal scan veil
      const veilGrad = ctx.createLinearGradient(0, cy - 90, 0, cy + 90);
      veilGrad.addColorStop(0, 'rgba(4, 6, 10, 0)');
      veilGrad.addColorStop(0.5, 'rgba(4, 6, 10, 0.84)');
      veilGrad.addColorStop(1, 'rgba(4, 6, 10, 0)');
      ctx.globalAlpha = Math.min(1, alpha * 1.4);
      ctx.fillStyle = veilGrad;
      ctx.fillRect(0, cy - 110, this.level.arena.width, 220);
    }

    // Razor hairline rules instead of rectangular box
    ctx.globalAlpha = Math.min(1, alpha * 1.5);
    const halfLine = Math.min(220, cx - 24) * (state.settings.reducedMotion ? 1 : Math.min(1, progress * 3.2));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - halfLine, cy - 54);
    ctx.lineTo(cx + halfLine, cy - 54);
    ctx.moveTo(cx - halfLine, cy + 54);
    ctx.lineTo(cx + halfLine, cy + 54);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 42px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.fillText(`TIMELINE ${String(state.timeline).padStart(2, '0')}`, cx, cy - 18);

    if (state.activeAnomaly) {
      ctx.fillStyle = accent;
      ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`ANOMALY // ${state.activeAnomaly.name}`, cx, cy + 16);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(state.activeAnomaly.description, cx, cy + 38);
    } else {
      const n = this.level.timeline.shardsPerTimeline;
      const d = this.level.timeline.durationSec;
      ctx.fillStyle = theme.player;
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`COLLECT ${n} SHARD${n === 1 ? '' : 'S'} · SURVIVE ${d}S`, cx, cy + 22);
    }
    ctx.restore();
  }

  private drawCountdownOverlay(ctx: CanvasRenderingContext2D, state: RenderState): void {
    if (state.countdownValue <= 0 || state.isMenuBackdrop) return;
    const cx = this.level.arena.width / 2;
    const cy = this.level.arena.height / 2;
    const beatTicks = Math.max(1, this.level.timeline.countdownTicksPerBeat);
    const beatFrac = ((state.timeSec * this.level.timeline.ticksPerSecond) % beatTicks) / beatTicks;
    ctx.save();
    ctx.translate(cx, cy);

    // Fragmented pulsing reticle ring
    const ringR = 54 + (state.settings.reducedMotion ? 0 : beatFrac * 18);
    ctx.strokeStyle = this.level.arena.theme.player;
    ctx.globalAlpha = state.settings.reducedMotion ? 0.85 : 1 - beatFrac * 0.45;
    ctx.lineWidth = 2.4;
    ctx.rotate(state.settings.reducedMotion ? 0 : state.timeSec * 1.4);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, ringR, i * (Math.PI / 2) + 0.18, i * (Math.PI / 2) + 1.12);
      ctx.stroke();
    }
    ctx.rotate(state.settings.reducedMotion ? 0 : -state.timeSec * 1.4);

    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(4, 6, 10, 0.46)';
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 56px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`${state.countdownValue}`, 0, 2);
    ctx.restore();
  }

  private drawObstacles(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const defs = this.level.fracture?.obstacles;
    const resolved = state.obstacles;
    if ((!defs || defs.length === 0) && (!resolved || resolved.length === 0)) return;
    const theme = this.getEffectiveTheme();

    // Subtle trajectory rails beneath moving obstacles for clear readability
    if (defs) {
      for (const def of defs) {
        const m = def.motion;
        if (!m) continue;
        ctx.save();
        ctx.strokeStyle = hexToRgba(def.accent ?? '#fbbf24', 0.34);
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        if (m.type === 'linear') {
          ctx.moveTo(def.x, def.y);
          ctx.lineTo(m.toX, m.toY);
        } else {
          ctx.arc(m.centerX, m.centerY, m.orbitRadius, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    const list =
      resolved && resolved.length > 0
        ? resolved
        : (defs ?? []).map((d, i) => ({
            id: d.id ?? `obs-${i}`,
            x: d.x,
            y: d.y,
            radius: d.radius,
            moving: Boolean(d.motion),
            accent: d.accent,
          }));

    for (const obs of list) {
      const rimColor = obs.accent ?? (obs.moving ? '#fbbf24' : '#38bdf8');
      const r = obs.radius;
      ctx.save();

      // Contrasting solid body fill (clearly separated from dark arena floors across all themes)
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, r, 0, Math.PI * 2);
      ctx.fillStyle = obs.moving ? '#2e2214' : '#243447';
      ctx.fill();

      // Subtle inner bevel ring for crisp figure-ground depth without heavy shadowBlur
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, Math.max(2, r - 3.5), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 247, 250, 0.2)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Distinct neon outer boundary outline matching exact collision radius
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = obs.moving ? 3 : 2.75;
      ctx.stroke();

      // Inner structural core + cardinal ticks for instant mobile readability
      const innerR = r * 0.48;
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, innerR, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(rimColor, obs.moving ? 0.28 : 0.16);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(rimColor, obs.moving ? 0.85 : 0.65);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = hexToRgba('#f5f7fa', obs.moving ? 0.55 : 0.35);
      ctx.lineWidth = 1.4;
      const t0 = innerR + 1;
      const t1 = r - 2.5;
      if (t1 > t0) {
        ctx.moveTo(obs.x - t1, obs.y); ctx.lineTo(obs.x - t0, obs.y);
        ctx.moveTo(obs.x + t0, obs.y); ctx.lineTo(obs.x + t1, obs.y);
        ctx.moveTo(obs.x, obs.y - t1); ctx.lineTo(obs.x, obs.y - t0);
        ctx.moveTo(obs.x, obs.y + t0); ctx.lineTo(obs.x, obs.y + t1);
        ctx.stroke();
      }

      // Theme-neutral center dot
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, Math.max(2, r * 0.12), 0, Math.PI * 2);
      ctx.fillStyle = obs.moving ? rimColor : hexToRgba(theme.player, 0.85);
      ctx.fill();

      ctx.restore();
    }
  }

  /** Lightweight silhouette outline drawn over the Darkness mask so solid obstacles remain legible. */
  private drawObstacleDarknessRim(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const resolved = state.obstacles;
    if (!resolved || resolved.length === 0) return;
    ctx.save();
    for (const obs of resolved) {
      const rimColor = obs.accent ?? (obs.moving ? '#fbbf24' : '#38bdf8');
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(rimColor, obs.moving ? 0.6 : 0.42);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFusionTelegraph(
    ctx: CanvasRenderingContext2D,
    fusion?: EchoFusionTelegraph | null
  ): void {
    if (!fusion) return;
    const pct = 1 - fusion.ticksRemaining / Math.max(1, fusion.maxTicks);
    ctx.save();
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.35 + pct * 0.55})`;
    ctx.lineWidth = 2 + pct * 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(fusion.ax, fusion.ay);
    ctx.lineTo(fusion.bx, fusion.by);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(fusion.x, fusion.y, 16 + pct * 38, 0, Math.PI * 2);
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawBoss(
    ctx: CanvasRenderingContext2D,
    boss: ParadoxBossEntity | null | undefined,
    timeSec: number
  ): void {
    if (!boss || !boss.active) return;
    const phaseColor = boss.phase === 3 ? '#ef4444' : boss.phase === 2 ? '#e879f9' : '#fb7185';
    ctx.save();
    ctx.translate(boss.x, boss.y);

    // Outer rotating phase ring
    ctx.save();
    ctx.rotate(timeSec * (1.2 + boss.phase * 0.6));
    ctx.strokeStyle = phaseColor;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < boss.phase + 2; i++) {
      const a0 = (i * Math.PI * 2) / (boss.phase + 2);
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 14, a0, a0 + 0.72);
      ctx.stroke();
    }
    ctx.restore();

    // Core hull
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius, 0, Math.PI * 2);
    ctx.fillStyle = boss.hitFlashTicks > 0 ? '#ffffff' : phaseColor;
    ctx.globalAlpha = boss.hitFlashTicks > 0 ? 0.9 : 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = phaseColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.rotate(boss.angle);
    drawShipGeometry(ctx, 'sovereign', boss.radius * 0.78, boss.hitFlashTicks > 0 ? '#ffffff' : phaseColor, '#f8fafc', '#f8fafc');
    ctx.restore();

    // Boss HP bar overhead
    const bw = 96;
    const bh = 6;
    const bx = boss.x - bw / 2;
    const by = boss.y - boss.radius - 28;
    const hpPct = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
    ctx.save();
    ctx.fillStyle = 'rgba(4, 6, 12, 0.85)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = phaseColor;
    ctx.fillRect(bx, by, bw * hpPct, bh);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.restore();
  }
}
