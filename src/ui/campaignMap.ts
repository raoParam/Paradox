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

function renderLevelDialog(level: LevelConfig, snap: CampaignSnapshot): string {
  const unlocked = snap.unlockedLevelIds.includes(level.id);
  const completed = snap.completedLevelIds.includes(level.id);
  const rec = snap.levelRecords[level.id];
  const orderStr = String(level.order ?? 1).padStart(2, '0');
  const ch = getChapterForLevel(level.id);
  const isBoss = Boolean(level.fracture?.paradoxBoss);

  const hazardNames =
    level.pools.anomalies.length === 0
      ? 'None'
      : level.pools.anomalies.length >= Object.keys(ANOMALY_REGISTRY).length
        ? 'Rotating Hazards'
        : level.pools.anomalies.map((id) => ANOMALY_REGISTRY[id].name).join(' · ');

  const fractureLabels = getFractureMechanicLabels(level.fracture);
  const nextFirstClearCr = getFirstClearReward((rec?.attempts ?? 0) + 1);
  const bestStars = rec?.bestStars ?? 0;

  const rewardItems: string[] = [];
  if (!completed) {
    rewardItems.push(`<span class="cmp-rew-pill gold">FIRST CLEAR +${nextFirstClearCr} CR</span>`);
  }
  if (bestStars < 2) {
    rewardItems.push(`<span class="cmp-rew-pill">2★ +${REWARD_CONFIG.starUpgradeBonus[2]} CR</span>`);
  }
  if (bestStars < 3) {
    rewardItems.push(`<span class="cmp-rew-pill">3★ +${REWARD_CONFIG.starUpgradeBonus[3]} CR</span>`);
  }
  if (completed && bestStars >= 3) {
    rewardItems.push(`<span class="cmp-rew-pill done">ALL REWARDS CLAIMED</span>`);
  }

  return `
    <div class="cmp-modal-backdrop" data-cmp-modal-backdrop>
      <div
        class="cmp-modal-card${isBoss ? ' is-boss' : ''}${unlocked ? '' : ' is-locked'}"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cmp-modal-title"
        style="--lvl-accent:${level.arena.theme.player};--lvl-wall:${level.arena.theme.wall};--lvl-shard:${level.arena.theme.shard}"
      >
        <div class="cmp-modal-head">
          <div class="cmp-modal-kicker">
            <span class="cmp-preview-code">${isBoss ? 'BOSS · ' : ''}STAGE ${orderStr}</span>
            ${ch ? `<span class="cmp-modal-ch">CH ${String(ch.order).padStart(2, '0')} · ${escapeHtml(ch.name.toUpperCase())}</span>` : ''}
          </div>
          <button type="button" class="cmp-modal-x" data-cmp-cancel aria-label="Close">×</button>
        </div>

        <div class="cmp-modal-title-row">
          <div>
            <h3 id="cmp-modal-title" class="cmp-modal-title">${escapeHtml(level.name)}</h3>
            <p class="cmp-modal-sub">${escapeHtml(level.subtitle)}</p>
          </div>
          <div class="cmp-modal-badges">
            <span class="cmp-stars-inline" aria-label="${bestStars} of 3 stars">${renderStars(bestStars)}</span>
            <span class="cmp-state-badge ${completed ? 'done' : unlocked ? 'open' : 'locked'}">
              ${completed ? 'CLEARED' : unlocked ? 'READY' : 'LOCKED'}
            </span>
          </div>
        </div>

        <div class="cmp-modal-meta-row">
          <div class="cmp-pips" aria-label="Difficulty ${level.difficulty ?? 1} of 5">
            <span class="cmp-diff-lbl">DIFFICULTY</span>
            ${renderDifficultyPips(level.difficulty ?? 1)}
          </div>
          ${
            rec && rec.attempts > 0
              ? `<span class="cmp-modal-best">BEST <strong>${rec.bestScore.toLocaleString()}</strong>${rec.bestTimeSec !== null ? ` · ${rec.bestTimeSec.toFixed(1)}s` : ''}</span>`
              : ''
          }
        </div>

        <div class="cmp-stats-grid cmp-modal-stats">
          <div><span>TIMELINES</span><strong>${level.timeline.totalTimelines} × ${level.timeline.durationSec}s</strong></div>
          <div><span>OBJECTIVE</span><strong>${level.timeline.shardsPerTimeline} Shards</strong></div>
          <div><span>SHIP HP</span><strong>${level.player.maxHp} HP</strong></div>
          <div><span>HAZARDS</span><strong>${escapeHtml(hazardNames)}</strong></div>
        </div>

        ${
          fractureLabels.length > 0
            ? `<div class="cmp-mechanic-chips">
                ${fractureLabels.map((m) => `<span class="cmp-mech-chip">${escapeHtml(m)}</span>`).join('')}
              </div>`
            : ''
        }

        <div class="cmp-modal-rewards">
          <span class="cmp-rew-label">REWARDS</span>
          <div class="cmp-rew-list">${rewardItems.join('')}</div>
        </div>

        <div class="cmp-modal-actions">
          <button class="cmp-modal-cancel-btn" type="button" data-cmp-cancel>CANCEL</button>
          ${
            unlocked
              ? `<button class="arcade-play compact cmp-modal-play-btn" type="button" data-cmp-play="${escapeHtml(level.id)}">
                  <span class="arcade-play-glow" aria-hidden="true"></span>
                  <span class="arcade-play-core">${UI_ICONS.play(14)}<span>${completed ? 'PLAY AGAIN' : 'PLAY'}</span></span>
                </button>`
              : `<button class="cmp-locked-btn" type="button" disabled>
                  LOCKED · CLEAR STAGE ${String(Math.max(1, (level.order ?? 2) - 1)).padStart(2, '0')}
                </button>`
          }
        </div>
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
