import {
  GAME_CONFIG,
  type CloneEntity,
  type EnergyShard,
  type EnergyWave,
  type FloatingText,
  type GameSettings,
  type Particle,
  type PlayerEntity,
  type Vec2,
} from './types.ts';

export interface RenderState {
  player: PlayerEntity;
  playerTrail: readonly Vec2[];
  clones: readonly CloneEntity[];
  waves: readonly EnergyWave[];
  shards: readonly EnergyShard[];
  particles: readonly Particle[];
  floatingTexts: readonly FloatingText[];
  timeline: number;
  timeSec: number;
  timeRemainingSec: number;
  transitionTicksRemaining: number;
  transitionTotalTicks: number;
  shakeX: number;
  shakeY: number;
  flashAlpha: number;
  flashColor: string;
  isMenuBackdrop: boolean;
  settings: GameSettings;
}

const COLORS = {
  bg: '#05070a',
  arenaFloor: '#080b10',
  gridMinor: 'rgba(148, 163, 184, 0.055)',
  gridMajor: 'rgba(148, 163, 184, 0.11)',
  wall: '#1e293b',
  wallInner: '#0f172a',
  player: '#00f5a0',
  playerGlow: 'rgba(0, 245, 160, 0.28)',
  playerCore: '#e6fff5',
  clone: '#ff2e55',
  cloneGlow: 'rgba(255, 46, 85, 0.24)',
  cloneStunned: '#64748b',
  shard: '#fbbf24',
  shardGlow: 'rgba(251, 191, 36, 0.26)',
  shardCore: '#fef3c7',
  text: '#e2e8f0',
  muted: '#64748b',
};

export class ArenaRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(1, rect?.width ?? window.innerWidth);
    const cssH = Math.max(1, rect?.height ?? window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
  }

  public render(state: RenderState): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Outer void backdrop
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Fit square arena cleanly with safe breathing room for mobile HUD/controls
    const isPortrait = this.height > this.width * 1.15;
    const topReserve = state.isMenuBackdrop ? 16 : isPortrait ? 96 : 74;
    const bottomReserve = state.isMenuBackdrop ? 16 : isPortrait ? 185 : 22;
    const sideReserve = state.isMenuBackdrop ? 12 : 16;

    const availW = Math.max(180, this.width - sideReserve * 2);
    const availH = Math.max(180, this.height - topReserve - bottomReserve);
    const scale = Math.min(availW / GAME_CONFIG.arenaWidth, availH / GAME_CONFIG.arenaHeight);

    const drawW = GAME_CONFIG.arenaWidth * scale;
    const drawH = GAME_CONFIG.arenaHeight * scale;
    const originX = (this.width - drawW) / 2;
    const originY = topReserve + (availH - drawH) / 2;

    ctx.save();
    ctx.translate(
      originX + (state.settings.screenShake ? state.shakeX * scale : 0),
      originY + (state.settings.screenShake ? state.shakeY * scale : 0)
    );
    ctx.scale(scale, scale);

    this.drawArena(ctx, state);
    this.drawShards(ctx, state.shards, state.timeSec, state.settings.reducedMotion);
    this.drawWaves(ctx, state.waves);
    this.drawClones(ctx, state.clones, state.timeSec, state.settings.reducedMotion);
    if (!state.isMenuBackdrop) {
      this.drawPlayer(ctx, state.player, state.playerTrail, state.timeSec);
    }
    this.drawParticles(ctx, state.particles);
    this.drawFloatingTexts(ctx, state.floatingTexts);
    this.drawTransitionOverlay(ctx, state);

    ctx.restore();

    // Subtle global hit flash
    if (state.flashAlpha > 0.01 && !state.settings.reducedMotion) {
      ctx.fillStyle = state.flashColor;
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalAlpha = 1;
    }
  }

  private drawArena(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const m = GAME_CONFIG.arenaMargin;
    const w = GAME_CONFIG.arenaWidth - m * 2;
    const h = GAME_CONFIG.arenaHeight - m * 2;

    // Arena floor
    ctx.fillStyle = COLORS.arenaFloor;
    ctx.fillRect(m, m, w, h);

    // Subtle radial ambient pool (not a flashy purple gradient!)
    const center = GAME_CONFIG.arenaWidth / 2;
    const vig = ctx.createRadialGradient(center, center, 40, center, center, w * 0.62);
    vig.addColorStop(0, 'rgba(15, 23, 34, 0.42)');
    vig.addColorStop(1, 'rgba(5, 7, 10, 0.65)');
    ctx.fillStyle = vig;
    ctx.fillRect(m, m, w, h);

    // Crisp architectural grid
    ctx.beginPath();
    ctx.strokeStyle = COLORS.gridMinor;
    ctx.lineWidth = 1;
    for (let x = m + 50; x < m + w; x += 50) {
      ctx.moveTo(x, m);
      ctx.lineTo(x, m + h);
    }
    for (let y = m + 50; y < m + h; y += 50) {
      ctx.moveTo(m, y);
      ctx.lineTo(m + w, y);
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = COLORS.gridMajor;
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

    // Faint center clock ring marking remaining timeline progress
    const progress = Math.max(
      0,
      Math.min(1, state.timeRemainingSec / GAME_CONFIG.timelineDurationSec)
    );
    ctx.save();
    ctx.translate(center, center);
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (!state.isMenuBackdrop) {
      const urgent = state.timeRemainingSec <= 4;
      ctx.beginPath();
      ctx.arc(0, 0, 86, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.strokeStyle = urgent
        ? 'rgba(255, 46, 85, 0.42)'
        : 'rgba(0, 245, 160, 0.2)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Subtle timeline watermark numeral
      ctx.fillStyle = urgent ? 'rgba(255, 46, 85, 0.1)' : 'rgba(148, 163, 184, 0.06)';
      ctx.font = '700 68px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${state.timeline}`, 0, 4);
    }
    ctx.restore();

    // Outer frame border
    ctx.strokeStyle = COLORS.wall;
    ctx.lineWidth = 2;
    ctx.strokeRect(m, m, w, h);

    // Corner tension brackets
    const bLen = 30;
    const accent = state.timeline >= 5 ? COLORS.clone : COLORS.player;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(m, m + bLen);
    ctx.lineTo(m, m);
    ctx.lineTo(m + bLen, m);
    // Top-right
    ctx.moveTo(m + w - bLen, m);
    ctx.lineTo(m + w, m);
    ctx.lineTo(m + w, m + bLen);
    // Bottom-right
    ctx.moveTo(m + w, m + h - bLen);
    ctx.lineTo(m + w, m + h);
    ctx.lineTo(m + w - bLen, m + h);
    // Bottom-left
    ctx.moveTo(m + bLen, m + h);
    ctx.lineTo(m, m + h);
    ctx.lineTo(m, m + h - bLen);
    ctx.stroke();
    ctx.globalAlpha = 1;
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

      // Soft outer halo ring
      ctx.beginPath();
      ctx.arc(0, 0, shard.radius * 1.7 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.shardGlow;
      ctx.globalAlpha = 0.38;
      ctx.fill();
      ctx.globalAlpha = 1;

      // Rotating sonar ring
      ctx.beginPath();
      ctx.arc(0, 0, shard.radius * 1.45 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Diamond crystal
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

      // Crisp inner highlight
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
        // Fill shimmer
        ctx.beginPath();
        ctx.arc(0, 0, wave.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 245, 160, 0.14)';
        ctx.globalAlpha = alpha;
        ctx.fill();

        // Crisp double shock ring
        ctx.strokeStyle = COLORS.player;
        ctx.lineWidth = Math.max(1.5, 4.5 * (1 - t));
        ctx.globalAlpha = alpha * 0.95;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, wave.radius * 0.78), 0, Math.PI * 2);
        ctx.strokeStyle = COLORS.playerCore;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = alpha * 0.55;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, wave.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 46, 85, 0.12)';
        ctx.globalAlpha = alpha;
        ctx.fill();

        ctx.strokeStyle = COLORS.clone;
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
      const flicker =
        isStunned && !reducedMotion && Math.floor(timeSec * 18) % 2 === 0;
      const baseColor = isStunned ? COLORS.cloneStunned : COLORS.clone;

      // Motion trail
      for (let i = 0; i < clone.trail.length; i++) {
        const pt = clone.trail[i];
        const ratio = (i + 1) / (clone.trail.length + 1);
        ctx.save();
        ctx.globalAlpha = ratio * (clone.isDashing ? 0.36 : 0.18);
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, clone.radius * (0.45 + ratio * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(clone.x, clone.y);

      // Subtle glow / stun indicator ring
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
        ctx.fillStyle = COLORS.cloneGlow;
        ctx.globalAlpha = clone.isDashing ? 0.7 : 0.4;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Clone chevron body (hollow crimson shell so player always stands out)
      ctx.rotate(clone.angle);
      const r = clone.radius;
      ctx.beginPath();
      ctx.moveTo(r * 1.18, 0);
      ctx.lineTo(-r * 0.78, -r * 0.85);
      ctx.lineTo(-r * 0.38, 0);
      ctx.lineTo(-r * 0.78, r * 0.85);
      ctx.closePath();

      ctx.fillStyle = clone.hitFlashTicks > 0 ? '#ffffff' : flicker ? '#1e293b' : '#260811';
      ctx.fill();
      ctx.strokeStyle = clone.hitFlashTicks > 0 ? '#ffffff' : baseColor;
      ctx.lineWidth = isStunned ? 2 : 2.8;
      ctx.stroke();

      // Core dot
      ctx.beginPath();
      ctx.arc(r * 0.12, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isStunned ? '#cbd5e1' : COLORS.clone;
      ctx.fill();
      ctx.restore();

      // Compact timeline label
      ctx.save();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isStunned ? '#94a3b8' : 'rgba(255, 118, 145, 0.9)';
      ctx.fillText(isStunned ? 'STUN' : `T${clone.sourceTimeline}`, clone.x, clone.y - clone.radius - 10);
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
    const isProtected = player.spawnShieldTicks > 0 || isDashing;
    const blinkSkip =
      player.invulnTicks > 0 && Math.floor(player.invulnTicks / 4) % 2 === 0;

    // Motion trail
    for (let i = 0; i < trail.length; i++) {
      const pt = trail[i];
      const ratio = (i + 1) / (trail.length + 1);
      ctx.save();
      ctx.globalAlpha = ratio * (isDashing ? 0.52 : 0.22);
      ctx.fillStyle = COLORS.player;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, player.radius * (0.4 + ratio * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(player.x, player.y);

    // Spawn protection / dash shield ring
    if (isProtected) {
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 11, 0, Math.PI * 2);
      ctx.strokeStyle = COLORS.player;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.rotate(timeSec * 3.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.rotate(-timeSec * 3.5);
      ctx.globalAlpha = 1;
    }

    // Soft halo
    ctx.beginPath();
    ctx.arc(0, 0, player.radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerGlow;
    ctx.fill();

    // Diegetic dash cooldown mini-arc around player
    if (player.dashCooldownTicks > 0) {
      const dashReady = 1 - player.dashCooldownTicks / GAME_CONFIG.dashCooldownTicks;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 6, -Math.PI / 2, -Math.PI / 2 + dashReady * Math.PI * 2);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (!blinkSkip) {
      ctx.rotate(player.angle);
      const r = player.radius;
      ctx.beginPath();
      ctx.moveTo(r * 1.24, 0);
      ctx.lineTo(-r * 0.76, -r * 0.86);
      ctx.lineTo(-r * 0.36, 0);
      ctx.lineTo(-r * 0.76, r * 0.86);
      ctx.closePath();

      ctx.fillStyle = player.hitFlashTicks > 0 ? '#ff2e55' : COLORS.player;
      ctx.fill();
      ctx.strokeStyle = COLORS.playerCore;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(r * 0.14, 0, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.playerCore;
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
    ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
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
    const progress = 1 - state.transitionTicksRemaining / state.transitionTotalTicks;
    const alpha = Math.sin(progress * Math.PI);
    const center = GAME_CONFIG.arenaWidth / 2;

    ctx.save();

    // Expanding warp ripple
    if (!state.settings.reducedMotion) {
      const ringR = progress * GAME_CONFIG.arenaWidth * 0.72;
      ctx.beginPath();
      ctx.arc(center, center, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = state.timeline === 1 ? COLORS.player : COLORS.clone;
      ctx.globalAlpha = alpha * 0.65;
      ctx.lineWidth = 4;
      ctx.stroke();

      // Subtle scanlines
      ctx.fillStyle = 'rgba(255, 46, 85, 0.04)';
      ctx.globalAlpha = alpha;
      for (let y = GAME_CONFIG.arenaMargin; y < GAME_CONFIG.arenaHeight - GAME_CONFIG.arenaMargin; y += 24) {
        ctx.fillRect(GAME_CONFIG.arenaMargin, y, GAME_CONFIG.arenaWidth - GAME_CONFIG.arenaMargin * 2, 4);
      }
    }

    // Crisp timeline banner inside arena
    ctx.globalAlpha = Math.min(1, alpha * 1.4);
    ctx.fillStyle = 'rgba(5, 7, 10, 0.78)';
    ctx.fillRect(center - 190, center - 46, 380, 92);
    ctx.strokeStyle = state.timeline === 1 ? COLORS.player : COLORS.clone;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(center - 190, center - 46, 380, 92);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 32px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.fillText(`TIMELINE 0${state.timeline}`, center, center - 10);

    ctx.fillStyle = state.timeline === 1 ? COLORS.player : '#ff7691';
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    const sub =
      state.timeline === 1
        ? 'COLLECT 3 SHARDS · SURVIVE 15S'
        : `${state.timeline - 1} PAST ECHO${state.timeline - 1 > 1 ? 'ES' : ''} ACTIVE · SHIELDED`;
    ctx.fillText(sub, center, center + 22);

    ctx.restore();
  }
}
