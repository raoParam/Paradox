import { ANOMALY_REGISTRY } from '../game/anomalies.ts';
import {
  allLevelsRegistry,
  campaignChapters,
  getChapterForLevel,
  getChapterLevels,
} from '../game/content/campaign.ts';
import {
  getChapterWorldTheme,
  type ChapterWorldTheme,
} from '../game/content/chapterThemes.ts';
import { getFractureMechanicLabels } from '../game/content/fracture.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from '../game/content/levels.ts';
import { loadCampaignSnapshot, type CampaignSnapshot } from '../game/progression/campaign.ts';
import { REWARD_CONFIG, getFirstClearReward } from '../game/progression/rewardsConfig.ts';
import { UI_ICONS } from './icons.ts';

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function renderDifficultyPips(level: number): string {
  return Array.from({ length: 5 }, (_, i) =>
    `<span class="cmp-pip${i < level ? ' on' : ''}"></span>`
  ).join('');
}

function renderStars(earned: number): string {
  return Array.from({ length: 3 }, (_, i) =>
    `<span class="cmp-star${i < earned ? ' on' : ''}">★</span>`
  ).join('');
}

function isChapterUnlocked(chapterIndex: number, snap: CampaignSnapshot): boolean {
  if (chapterIndex <= 0) return true;
  const prevChapter = campaignChapters[chapterIndex - 1];
  if (!prevChapter) return true;
  const prevLevels = getChapterLevels(prevChapter.id);
  return prevLevels.length > 0 && prevLevels.every((l) => snap.completedLevelIds.includes(l.id));
}

interface PositionedNode {
  level: LevelConfig;
  chapterIndex: number;
  chapterId: string;
  theme: ChapterWorldTheme;
  displayNum: string;
  x: number;
  yPct: number; // percentage of stage height so every viewport fits completely with zero clipping
  isBoss: boolean;
}

interface ChapterPortal {
  chapterOrder: number;
  chapterName: string;
  unlocked: boolean;
  theme: ChapterWorldTheme;
  x: number;
}

interface ChapterZone {
  chapterId: string;
  chapterIndex: number;
  chapterOrder: number;
  chapterName: string;
  unlocked: boolean;
  cleared: number;
  total: number;
  theme: ChapterWorldTheme;
  leftPx: number;
  widthPx: number;
  labelLeftPx: number;
}

const NODE_STEP_X = 112;
const PORTAL_GAP_X = 172;
const START_PAD_X = 116;
const END_PAD_X = 116;

// Safe vertical band (28% to 70%) leaves ample room for chapter banners above,
// boss crowns, stars below, and scrollbar clearance at every landscape resolution (640x360+).
const WAVE_PCT = [64, 46, 36, 52, 68, 48, 36, 54, 67, 46];

function buildWorldLayout(snap: CampaignSnapshot): {
  nodes: PositionedNode[];
  portals: ChapterPortal[];
  zones: ChapterZone[];
  totalWidth: number;
} {
  const nodes: PositionedNode[] = [];
  const portals: ChapterPortal[] = [];
  const zones: ChapterZone[] = [];

  let cursorX = START_PAD_X;
  let globalIdx = 0;

  campaignChapters.forEach((chapter, chIdx) => {
    const lvls = getChapterLevels(chapter.id);
    if (lvls.length === 0) return;
    const theme = getChapterWorldTheme(chapter.id);

    let zoneLeft = chIdx === 0 ? 0 : cursorX - NODE_STEP_X * 0.5;

    if (chIdx > 0) {
      const portalX = cursorX + (PORTAL_GAP_X - NODE_STEP_X) * 0.5;
      portals.push({
        chapterOrder: chapter.order,
        chapterName: chapter.name,
        unlocked: isChapterUnlocked(chIdx, snap),
        theme,
        x: portalX,
      });
      zoneLeft = portalX;
      cursorX += PORTAL_GAP_X;
    }

    const firstNodeX = cursorX;
    lvls.forEach((lvl, i) => {
      const x = cursorX;
      const yPct = WAVE_PCT[i % WAVE_PCT.length];
      const isBoss = Boolean(lvl.fracture?.paradoxBoss);
      const num = String(lvl.order ?? globalIdx + 1).padStart(2, '0');
      nodes.push({
        level: lvl,
        chapterIndex: chIdx,
        chapterId: chapter.id,
        theme,
        displayNum: num,
        x,
        yPct,
        isBoss,
      });
      globalIdx += 1;
      if (i < lvls.length - 1) {
        cursorX += NODE_STEP_X;
      }
    });

    const isLastChapter = chIdx === campaignChapters.length - 1;
    const zoneRight = isLastChapter ? cursorX + END_PAD_X : cursorX + PORTAL_GAP_X * 0.5;
    const cleared = lvls.filter((l) => snap.completedLevelIds.includes(l.id)).length;

    zones.push({
      chapterId: chapter.id,
      chapterIndex: chIdx,
      chapterOrder: chapter.order,
      chapterName: chapter.name,
      unlocked: isChapterUnlocked(chIdx, snap),
      cleared,
      total: lvls.length,
      theme,
      leftPx: zoneLeft,
      widthPx: Math.max(240, zoneRight - zoneLeft),
      labelLeftPx: firstNodeX - 42,
    });

    cursorX += NODE_STEP_X;
  });

  const totalWidth = cursorX - NODE_STEP_X + END_PAD_X;
  // Clamp last zone width to exact totalWidth
  if (zones.length > 0) {
    const last = zones[zones.length - 1];
    last.widthPx = Math.max(240, totalWidth - last.leftPx);
  }

  return { nodes, portals, zones, totalWidth };
}

/** Single smooth cubic-bezier path segment in normalized Y (0..100) viewBox space. */
function buildWorldPathSegment(a: PositionedNode, b: PositionedNode): string {
  const dx = b.x - a.x;
  const cx1 = a.x + dx * 0.45;
  const cx2 = b.x - dx * 0.45;
  return `M ${a.x} ${a.yPct} C ${cx1} ${a.yPct}, ${cx2} ${b.yPct}, ${b.x} ${b.yPct}`;
}

function renderAmbientParticles(effect: ChapterWorldTheme['ambientEffect']): string {
  const count = 10;
  return Array.from({ length: count }, (_, i) => {
    const left = 6 + ((i * 9.3) % 88);
    const top = 14 + ((i * 23.7) % 72);
    const delay = (i * 0.45).toFixed(2);
    const dur = (3.4 + (i % 4) * 0.9).toFixed(1);
    return `<span class="cmp-amb cmp-amb-${effect}" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;animation-delay:${delay}s;animation-duration:${dur}s" aria-hidden="true"></span>`;
  }).join('');
}

function renderArenaPreviewSvg(level: LevelConfig, chOrder: number, epNum: string): string {
  const vbW = 240;
  const vbH = 136;
  const pad = 12;
  const rawW = Math.max(1, level.arena.width);
  const rawH = Math.max(1, level.arena.height);
  const scale = Math.min((vbW - pad * 2) / rawW, (vbH - pad * 2) / rawH);
  const w = rawW * scale;
  const h = rawH * scale;
  const x = (vbW - w) * 0.5;
  const y = (vbH - h) * 0.5;
  const cx = vbW * 0.5;
  const cy = vbH * 0.5;

  const shardCount = Math.min(6, Math.max(1, level.timeline.shardsPerTimeline));
  const shardDots = Array.from({ length: shardCount }, (_, i) => {
    const angle = -Math.PI / 2 + (i / shardCount) * Math.PI * 2;
    const rx = w * 0.31;
    const ry = h * 0.28;
    const sx = cx + Math.cos(angle) * rx;
    const sy = cy + Math.sin(angle) * ry;
    return `<polygon points="${sx.toFixed(1)},${(sy - 4.2).toFixed(1)} ${(sx + 3.6).toFixed(1)},${sy.toFixed(1)} ${sx.toFixed(1)},${(sy + 4.2).toFixed(1)} ${(sx - 3.6).toFixed(1)},${sy.toFixed(1)}" fill="${level.arena.theme.shard}" opacity="0.92"/>`;
  }).join('');

  const obstacles = (level.fracture?.obstacles ?? []).map((obs) => {
    const ox = x + obs.x * scale;
    const oy = y + obs.y * scale;
    const r = Math.max(2.5, obs.radius * scale);
    return `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="${r.toFixed(1)}" fill="rgba(255,255,255,0.14)" stroke="${level.arena.theme.wall}" stroke-width="1"/>`;
  }).join('');

  const hasAnomalies = level.pools.anomalies.length > 0;
  const primaryAnomaly = hasAnomalies ? ANOMALY_REGISTRY[level.pools.anomalies[0]] : null;
  const isBoss = Boolean(level.fracture?.paradoxBoss);
  const centerSigil = isBoss
    ? `<circle cx="${cx}" cy="${cy}" r="14" fill="rgba(251,69,103,0.16)" stroke="#fb4567" stroke-width="1.4" stroke-dasharray="4 3"/>
       <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#fb4567" font-size="11" font-weight="700" font-family="sans-serif">♛</text>`
    : primaryAnomaly
      ? `<circle cx="${cx}" cy="${cy}" r="12" fill="rgba(255,255,255,0.04)" stroke="${primaryAnomaly.accent}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.85"/>`
      : `<circle cx="${cx}" cy="${cy}" r="10" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1" stroke-dasharray="2 3"/>`;

  const shipX = cx;
  const shipY = y + h * 0.72;
  const ship = `<polygon points="${shipX},${shipY - 6} ${shipX + 5.5},${shipY + 5} ${shipX},${shipY + 2.5} ${shipX - 5.5},${shipY + 5}" fill="${level.arena.theme.player}"/>`;

  const gridLines = `
    <line x1="${(x + w * 0.25).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + w * 0.25).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="rgba(255,255,255,0.06)" stroke-width="0.7"/>
    <line x1="${(x + w * 0.5).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + w * 0.5).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="rgba(255,255,255,0.08)" stroke-width="0.7"/>
    <line x1="${(x + w * 0.75).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + w * 0.75).toFixed(1)}" y2="${(y + h).toFixed(1)}" stroke="rgba(255,255,255,0.06)" stroke-width="0.7"/>
    <line x1="${x.toFixed(1)}" y1="${(y + h * 0.5).toFixed(1)}" x2="${(x + w).toFixed(1)}" y2="${(y + h * 0.5).toFixed(1)}" stroke="rgba(255,255,255,0.08)" stroke-width="0.7"/>
  `;

  return `
    <svg class="mb-arena-svg" viewBox="0 0 ${vbW} ${vbH}" role="img" aria-label="Arena layout preview for Chapter ${chOrder} Episode ${epNum}">
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${level.arena.theme.floor}" stroke="${level.arena.theme.wall}" stroke-width="1.6"/>
      ${gridLines}
      ${obstacles}
      ${centerSigil}
      ${shardDots}
      ${ship}
      <text x="${(x + 6).toFixed(1)}" y="${(y + 11).toFixed(1)}" fill="rgba(245,247,250,0.52)" font-size="7.5" font-family="monospace" letter-spacing="0.8">CH ${String(chOrder).padStart(2, '0')} · EP ${epNum}</text>
      <text x="${(x + w - 6).toFixed(1)}" y="${(y + h - 5).toFixed(1)}" text-anchor="end" fill="rgba(245,247,250,0.45)" font-size="7" font-family="monospace">T1–T${level.timeline.totalTimelines}</text>
    </svg>
  `;
}

function renderLevelDialog(level: LevelConfig, snap: CampaignSnapshot): string {
  const unlocked = snap.unlockedLevelIds.includes(level.id);
  const completed = snap.completedLevelIds.includes(level.id);
  const rec = snap.levelRecords[level.id];
  const orderStr = String(level.order ?? 1).padStart(2, '0');
  const ch = getChapterForLevel(level.id);
  const chOrder = ch?.order ?? 1;
  const isBoss = Boolean(level.fracture?.paradoxBoss);

  const hazardDefs = level.pools.anomalies.map((id) => ANOMALY_REGISTRY[id]);
  const allRotating = hazardDefs.length >= Object.keys(ANOMALY_REGISTRY).length;
  const fractureLabels = getFractureMechanicLabels(level.fracture);
  const nextFirstClearCr = getFirstClearReward((rec?.attempts ?? 0) + 1);
  const bestStars = rec?.bestStars ?? 0;

  const twoStarHpPct = Math.round(REWARD_CONFIG.defaultStarThresholds.twoStarHpRatio * 100);
  const threeStarHpPct = Math.round(REWARD_CONFIG.defaultStarThresholds.threeStarHpRatio * 100);
  const threeStarCombo = Math.min(
    REWARD_CONFIG.defaultStarThresholds.threeStarMinCombo,
    level.timeline.shardsPerTimeline
  );

  const objectivesHtml = `
    <div class="mb-obj-row${bestStars >= 1 ? ' done' : ''}">
      <span class="mb-obj-star">${UI_ICONS.star(11)}</span>
      <span>Clear all ${level.timeline.totalTimelines} timelines</span>
    </div>
    <div class="mb-obj-row${bestStars >= 2 ? ' done' : ''}">
      <span class="mb-obj-star">${UI_ICONS.star(11)}</span>
      <span>Finish with ≥ ${twoStarHpPct}% HP</span>
    </div>
    <div class="mb-obj-row${bestStars >= 3 ? ' done' : ''}">
      <span class="mb-obj-star">${UI_ICONS.star(11)}</span>
      <span>≥ ${threeStarHpPct}% HP &amp; ×${threeStarCombo} combo</span>
    </div>
  `;

  const hazardsHtml =
    hazardDefs.length === 0
      ? `<p class="mb-haz-empty">Clean arena — stay ahead of your recorded echoes.</p>`
      : allRotating
        ? `<p class="mb-haz-empty">Rotating anomalies shift each timeline — adapt to changing hazards.</p>`
        : `<div class="mb-haz-list">
            ${hazardDefs
              .slice(0, 3)
              .map(
                (h) => `<div class="mb-haz-item">
                  <span class="mb-haz-ico" style="color:${h.accent}" aria-hidden="true">${h.icon}</span>
                  <div class="mb-haz-copy">
                    <strong>${escapeHtml(h.name)}</strong>
                    <span>${escapeHtml(h.description)}</span>
                  </div>
                </div>`
              )
              .join('')}
            ${hazardDefs.length > 3 ? `<span class="mb-haz-more">+${hazardDefs.length - 3} more rotating hazards</span>` : ''}
          </div>`;

  const rewardItems: string[] = [];
  if (!completed) {
    rewardItems.push(`<span class="mb-rew-pill gold">FIRST CLEAR <strong>+${nextFirstClearCr} CR</strong></span>`);
  }
  if (bestStars < 2) {
    rewardItems.push(`<span class="mb-rew-pill">2★ BONUS <strong>+${REWARD_CONFIG.starUpgradeBonus[2]} CR</strong></span>`);
  }
  if (bestStars < 3) {
    rewardItems.push(`<span class="mb-rew-pill">3★ BONUS <strong>+${REWARD_CONFIG.starUpgradeBonus[3]} CR</strong></span>`);
  }
  if (completed && bestStars >= 3) {
    rewardItems.push(`<span class="mb-rew-pill done">${UI_ICONS.check(11)} ALL REWARDS CLAIMED</span>`);
  }

  return `
    <div class="cmp-modal-backdrop" data-cmp-modal-backdrop>
      <div
        class="mb-card${isBoss ? ' is-boss' : ''}${unlocked ? '' : ' is-locked'}"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mb-title"
        style="--lvl-accent:${level.arena.theme.player};--lvl-wall:${level.arena.theme.wall};--lvl-shard:${level.arena.theme.shard}"
      >
        <div class="mb-accent-bar" aria-hidden="true"></div>

        <header class="mb-head">
          <div class="mb-head-left">
            <div class="mb-kicker">
              <span class="mb-ep-tag">${isBoss ? 'BOSS · ' : ''}CH ${String(chOrder).padStart(2, '0')} · EP ${orderStr}</span>
              ${ch ? `<span class="mb-ch-name">${escapeHtml(ch.name.toUpperCase())}</span>` : ''}
            </div>
            <h3 id="mb-title" class="mb-title">${escapeHtml(level.name)}</h3>
            <p class="mb-sub">${escapeHtml(level.subtitle)}</p>
          </div>
          <div class="mb-head-right">
            <span class="cmp-stars-inline" aria-label="${bestStars} of 3 stars">${renderStars(bestStars)}</span>
            <span class="cmp-state-badge ${completed ? 'done' : unlocked ? 'open' : 'locked'}">
              ${completed ? 'CLEARED' : unlocked ? 'READY' : 'LOCKED'}
            </span>
            <button type="button" class="cmp-modal-x" data-cmp-cancel aria-label="Close briefing">×</button>
          </div>
        </header>

        <div class="mb-body">
          <aside class="mb-preview-col">
            <div class="mb-arena-frame">
              ${renderArenaPreviewSvg(level, chOrder, orderStr)}
            </div>
            <div class="mb-meta-line">
              <div class="cmp-pips" aria-label="Difficulty ${level.difficulty ?? 1} of 5">
                <span class="cmp-diff-lbl">DIFF</span>
                ${renderDifficultyPips(level.difficulty ?? 1)}
              </div>
              <span class="mb-echo-cap">UP TO ${Math.max(0, level.timeline.totalTimelines - 1)} ${level.timeline.totalTimelines - 1 === 1 ? 'ECHO' : 'ECHOES'}</span>
            </div>
            <div class="mb-prev-best">
              ${
                rec && rec.attempts > 0
                  ? `<div><span>BEST SCORE</span><strong>${rec.bestScore.toLocaleString()}</strong></div>
                     <div><span>BEST TIME</span><strong>${rec.bestTimeSec !== null ? `${rec.bestTimeSec.toFixed(1)}s` : '—'}</strong></div>
                     <div><span>RUNS</span><strong>${rec.attempts}</strong></div>`
                  : `<span class="mb-no-best">No prior attempts — ready to deploy.</span>`
              }
            </div>
          </aside>

          <section class="mb-intel-col">
            <div class="mb-req-strip">
              <div><span>TIMELINES</span><strong>${level.timeline.totalTimelines} × ${level.timeline.durationSec}s</strong></div>
              <div><span>SHARDS</span><strong>${level.timeline.shardsPerTimeline} / TL</strong></div>
              <div><span>SHIP HP</span><strong>${level.player.maxHp}</strong></div>
            </div>

            <div class="mb-section">
              <span class="mb-sec-lbl">OBJECTIVES</span>
              <div class="mb-obj-list">${objectivesHtml}</div>
            </div>

            <div class="mb-section">
              <span class="mb-sec-lbl">HAZARDS${fractureLabels.length > 0 ? ` · ${escapeHtml(fractureLabels.join(' · '))}` : ''}</span>
              ${hazardsHtml}
            </div>

            <div class="mb-section mb-rewards-sec">
              <span class="mb-sec-lbl">REWARDS</span>
              <div class="mb-rew-list">${rewardItems.join('')}</div>
            </div>
          </section>
        </div>

        <footer class="mb-actions">
          <button class="mb-back-btn" type="button" data-cmp-cancel>${UI_ICONS.back(13)}<span>BACK</span></button>
          ${
            unlocked
              ? `<button class="arcade-play compact mb-start-btn" type="button" data-cmp-play="${escapeHtml(level.id)}">
                  <span class="arcade-play-glow" aria-hidden="true"></span>
                  <span class="arcade-play-core">${UI_ICONS.play(14)}<span>${completed ? 'PLAY AGAIN' : 'START MISSION'}</span></span>
                </button>`
              : `<button class="cmp-locked-btn mb-locked-btn" type="button" disabled>
                  ${UI_ICONS.lock(12)} LOCKED · CLEAR EP ${String(Math.max(1, (level.order ?? 2) - 1)).padStart(2, '0')}
                </button>`
          }
        </footer>
      </div>
    </div>
  `;
}

export interface CampaignMapCallbacks {
  onBack: () => void;
  onStartLevel: (level: LevelConfig) => void;
  onStartClassic: () => void;
}

export function renderCampaignMapInto(
  container: HTMLElement,
  initialSelectedId: string | undefined,
  callbacks: CampaignMapCallbacks
): void {
  const snap = loadCampaignSnapshot();
  const layout = buildWorldLayout(snap);

  const focusNode =
    (initialSelectedId ? layout.nodes.find((n) => n.level.id === initialSelectedId) : null) ??
    layout.nodes.find(
      (n) =>
        snap.unlockedLevelIds.includes(n.level.id) &&
        !snap.completedLevelIds.includes(n.level.id)
    ) ??
    layout.nodes[0];

  let modalLevelId: string | null = null;
  let savedScrollLeft: number | null = null;

  const draw = () => {
    const totalLevels = layout.nodes.length;
    const clearedTotal = layout.nodes.filter((n) =>
      snap.completedLevelIds.includes(n.level.id)
    ).length;
    const totalStars = layout.nodes.reduce(
      (acc, n) => acc + (snap.levelRecords[n.level.id]?.bestStars ?? 0),
      0
    );
    const maxStars = totalLevels * 3;
    const progressPct = Math.round((clearedTotal / Math.max(1, totalLevels)) * 100);

    // Distinct data-driven biome backdrops per chapter + fog barrier on locked chapters
    const zonesHtml = layout.zones
      .map(
        (z) => `
          <div
            class="cmp-world-zone${z.unlocked ? '' : ' is-locked'}"
            style="left:${z.leftPx}px;width:${z.widthPx}px;background:${z.theme.backdropCss};--zone-accent:${z.theme.accent};--zone-accent-2:${z.theme.accentSecondary};--zone-fog:${z.theme.fogColor}"
          >
            <div class="cmp-zone-ambient">${renderAmbientParticles(z.theme.ambientEffect)}</div>
            <div class="cmp-zone-banner">
              <span class="cmp-zone-ch">CH ${String(z.chapterOrder).padStart(2, '0')}</span>
              <strong>${escapeHtml(z.chapterName.toUpperCase())}</strong>
              <span class="cmp-zone-tag">${escapeHtml(z.theme.tagline)}</span>
              <span class="cmp-zone-count">${z.unlocked ? `${z.cleared}/${z.total}` : 'SEALED'}</span>
            </div>
            ${z.unlocked ? '' : '<div class="cmp-zone-fog" aria-hidden="true"></div>'}
          </div>
        `
      )
      .join('');

    // Single clean curved path connecting every stage across the entire world
    const pathSegmentsHtml = layout.nodes
      .slice(0, -1)
      .map((node, i) => {
        const next = layout.nodes[i + 1];
        const cleared = snap.completedLevelIds.includes(node.level.id);
        const nextUnlocked = snap.unlockedLevelIds.includes(next.level.id);
        const color = cleared
          ? node.theme.pathDone
          : nextUnlocked
            ? next.theme.pathOpen
            : next.theme.pathLocked;
        const d = buildWorldPathSegment(node, next);
        const cls = cleared ? 'done' : nextUnlocked ? 'open' : 'locked';
        return `<path d="${d}" class="cmp-world-path ${cls}" style="stroke:${color}" vector-effect="non-scaling-stroke" />`;
      })
      .join('');

    // Animated dimensional portals between chapters
    const portalsHtml = layout.portals
      .map(
        (p) => `
          <div
            class="cmp-portal${p.unlocked ? ' unlocked' : ' locked'}"
            style="left:${p.x}px;--portal-a:${p.theme.portalColorA};--portal-b:${p.theme.portalColorB}"
            aria-hidden="true"
          >
            <div class="cmp-portal-pillar"></div>
            <div class="cmp-portal-ring outer"></div>
            <div class="cmp-portal-ring inner"></div>
            <div class="cmp-portal-core">
              <span>${p.unlocked ? '✦' : '🔒'}</span>
            </div>
            <div class="cmp-portal-label">
              <span>CH ${String(p.chapterOrder).padStart(2, '0')}</span>
              <strong>${escapeHtml(p.chapterName.toUpperCase())}</strong>
            </div>
          </div>
        `
      )
      .join('');

    // Tactile game nodes using percentage Y so zero clipping at 640x360, 844x390, 932x430, tablet & desktop
    const nodesHtml = layout.nodes
      .map((n) => {
        const unlocked = snap.unlockedLevelIds.includes(n.level.id);
        const completed = snap.completedLevelIds.includes(n.level.id);
        const isCurrent = unlocked && !completed;
        const rec = snap.levelRecords[n.level.id];
        const stars = rec?.bestStars ?? 0;
        return `
          <button
            type="button"
            class="cmp-w-node ${completed ? 'completed' : unlocked ? 'unlocked' : 'locked'}${isCurrent ? ' current' : ''}${n.isBoss ? ' boss' : ''}"
            style="left:${n.x}px;top:${n.yPct}%;--node-accent:${n.theme.accent};--node-accent-2:${n.theme.accentSecondary};--node-surface:${n.theme.nodeSurface};--node-border:${n.theme.nodeBorderOpen}"
            data-cmp-node="${escapeHtml(n.level.id)}"
            aria-label="Stage ${n.displayNum} ${escapeHtml(n.level.name)}${completed ? ', cleared' : unlocked ? ', ready' : ', locked'}"
          >
            ${isCurrent ? '<span class="cmp-w-beacon" aria-hidden="true"></span>' : ''}
            ${n.isBoss ? '<span class="cmp-boss-crown" aria-hidden="true">♛</span>' : ''}
            <span class="cmp-w-num">${n.displayNum}</span>
            <span class="cmp-w-stars">${completed ? renderStars(stars) : unlocked ? '<span class="cmp-w-ready">PLAY</span>' : '<span class="cmp-w-lock">🔒</span>'}</span>
          </button>
        `;
      })
      .join('');

    const modalLevel = modalLevelId ? allLevelsRegistry.tryGet(modalLevelId) ?? null : null;

    container.innerHTML = `
      <div class="cmp-world-root panel-enter">
        <header class="cmp-world-hud">
          <div class="cmp-world-title">
            <span class="eyebrow">CAMPAIGN</span>
            <h2>WORLD MAP</h2>
          </div>
          <div class="cmp-world-hud-right">
            <div class="cmp-progress-pill">
              <span class="t-am">★ ${totalStars}/${maxStars}</span>
              <strong>${clearedTotal}/${totalLevels}</strong>
              <div class="cmp-mini-track"><div class="cmp-mini-fill" style="width:${progressPct}%"></div></div>
            </div>
            <button class="sheet-close" type="button" data-cmp-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
          </div>
        </header>

        <div class="cmp-world-viewport">
          <button type="button" class="cmp-scroll-btn left" data-cmp-scroll="-1" aria-label="Scroll left">‹</button>
          <div class="cmp-world-scroller" data-cmp-scroller tabindex="0" aria-label="Campaign World Path">
            <div class="cmp-world-track" style="width:${layout.totalWidth}px">
              ${zonesHtml}
              <svg class="cmp-world-svg" viewBox="0 0 ${layout.totalWidth} 100" preserveAspectRatio="none" aria-hidden="true">
                ${pathSegmentsHtml}
              </svg>
              ${portalsHtml}
              ${nodesHtml}
            </div>
          </div>
          <button type="button" class="cmp-scroll-btn right" data-cmp-scroll="1" aria-label="Scroll right">›</button>
        </div>

        <footer class="cmp-world-foot">
          <span class="cmp-wf-hint">Swipe or use arrows to explore · Tap any stage</span>
          <div class="cmp-legend">
            <span class="cmp-leg-item"><i class="done"></i>CLEARED</span>
            <span class="cmp-leg-item"><i class="open"></i>READY</span>
            <span class="cmp-leg-item"><i class="locked"></i>LOCKED</span>
          </div>
        </footer>

        ${modalLevel ? renderLevelDialog(modalLevel, snap) : ''}
      </div>
    `;

    const scroller = container.querySelector<HTMLElement>('[data-cmp-scroller]');
    if (scroller) {
      if (savedScrollLeft !== null) {
        scroller.scrollLeft = savedScrollLeft;
      } else if (focusNode) {
        requestAnimationFrame(() => {
          const target = Math.max(0, focusNode.x - scroller.clientWidth * 0.42);
          scroller.scrollLeft = target;
        });
      }
      scroller.addEventListener('scroll', () => {
        savedScrollLeft = scroller.scrollLeft;
      }, { passive: true });
    }

    container.querySelector('[data-cmp-back]')?.addEventListener('click', callbacks.onBack);

    container.querySelectorAll<HTMLButtonElement>('[data-cmp-scroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!scroller) return;
        const dir = Number(btn.dataset.cmpScroll || '1');
        scroller.scrollBy({ left: dir * Math.max(240, scroller.clientWidth * 0.6), behavior: 'smooth' });
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-cmp-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cmpNode;
        if (!id || !allLevelsRegistry.has(id)) return;
        if (scroller) savedScrollLeft = scroller.scrollLeft;
        modalLevelId = id;
        draw();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-cmp-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        modalLevelId = null;
        draw();
      });
    });

    container.querySelector<HTMLElement>('[data-cmp-modal-backdrop]')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        modalLevelId = null;
        draw();
      }
    });

    container.querySelector<HTMLButtonElement>('[data-cmp-play]')?.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLButtonElement).dataset.cmpPlay;
      if (!id) return;
      const lvl = allLevelsRegistry.tryGet(id) ?? BASELINE_LEVEL_CONFIG;
      callbacks.onStartLevel(lvl);
    });
  };

  draw();
}
