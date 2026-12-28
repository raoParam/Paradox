import { ANOMALY_REGISTRY } from '../game/anomalies.ts';
import {
  allLevelsRegistry,
  campaignChapters,
  getChapterForLevel,
  getChapterLevels,
} from '../game/content/campaign.ts';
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
  globalIndex: number;
  displayNum: string;
  x: number;
  y: number;
  isBoss: boolean;
}

interface ChapterGate {
  chapterIndex: number;
  chapterOrder: number;
  chapterName: string;
  unlocked: boolean;
  x: number;
  y: number;
}

interface ChapterBanner {
  chapterIndex: number;
  chapterOrder: number;
  chapterName: string;
  unlocked: boolean;
  cleared: number;
  total: number;
  xStart: number;
  xEnd: number;
}

const TRACK_HEIGHT = 264;
const NODE_STEP_X = 114;
const GATE_GAP_X = 152;
const START_PAD_X = 108;
const END_PAD_X = 112;

/** Continuous horizontal wave coordinates across all chapters with a transition gate between chapters. */
function buildJourneyLayout(snap: CampaignSnapshot): {
  nodes: PositionedNode[];
  gates: ChapterGate[];
  banners: ChapterBanner[];
  totalWidth: number;
} {
  const nodes: PositionedNode[] = [];
  const gates: ChapterGate[] = [];
  const banners: ChapterBanner[] = [];

  let cursorX = START_PAD_X;
  let globalIdx = 0;

  campaignChapters.forEach((chapter, chIdx) => {
    const lvls = getChapterLevels(chapter.id);
    if (lvls.length === 0) return;

    if (chIdx > 0) {
      const gateX = cursorX + GATE_GAP_X * 0.5 - NODE_STEP_X * 0.5;
      gates.push({
        chapterIndex: chIdx,
        chapterOrder: chapter.order,
        chapterName: chapter.name,
        unlocked: isChapterUnlocked(chIdx, snap),
        x: gateX,
        y: TRACK_HEIGHT * 0.52,
      });
      cursorX += GATE_GAP_X;
    }

    const xStart = cursorX;
    const wavePattern = [0.58, 0.42, 0.36, 0.50, 0.61, 0.44, 0.35, 0.49, 0.60, 0.43];

    lvls.forEach((lvl, i) => {
      const x = cursorX;
      const waveRatio = wavePattern[i % wavePattern.length];
      const y = Math.round(TRACK_HEIGHT * waveRatio);
      const isBoss = Boolean(lvl.fracture?.paradoxBoss);
      const num = String(lvl.order ?? globalIdx + 1).padStart(2, '0');
      nodes.push({
        level: lvl,
        chapterIndex: chIdx,
        globalIndex: globalIdx,
        displayNum: num,
        x,
        y,
        isBoss,
      });
      globalIdx += 1;
      if (i < lvls.length - 1) {
        cursorX += NODE_STEP_X;
      }
    });

    const cleared = lvls.filter((l) => snap.completedLevelIds.includes(l.id)).length;
    banners.push({
      chapterIndex: chIdx,
      chapterOrder: chapter.order,
      chapterName: chapter.name,
      unlocked: isChapterUnlocked(chIdx, snap),
      cleared,
      total: lvls.length,
      xStart: xStart - 34,
      xEnd: cursorX + 34,
    });

    cursorX += NODE_STEP_X;
  });

  return {
    nodes,
    gates,
    banners,
    totalWidth: cursorX - NODE_STEP_X + END_PAD_X,
  };
}

/** Build a smooth cubic bezier SVG segment between two nodes. */
function buildBezierSegment(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const dx = b.x - a.x;
  const cx1 = a.x + dx * 0.46;
  const cx2 = b.x - dx * 0.46;
  return `M ${a.x} ${a.y} C ${cx1} ${a.y}, ${cx2} ${b.y}, ${b.x} ${b.y}`;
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
  const layout = buildJourneyLayout(snap);

  // Focus node to auto-scroll to on open (does not force modal open unless user taps a node)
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

    const pathSegmentsHtml = layout.nodes
      .slice(0, -1)
      .map((node, i) => {
        const next = layout.nodes[i + 1];
        const cleared = snap.completedLevelIds.includes(node.level.id);
        const nextUnlocked = snap.unlockedLevelIds.includes(next.level.id);
        const isCrossChapter = node.chapterIndex !== next.chapterIndex;
        const cls = cleared ? 'done' : nextUnlocked ? 'open' : 'locked';
        const d = buildBezierSegment(node, next);
        return `
          <path d="${d}" class="cmp-path-glow ${cls}${isCrossChapter ? ' cross-ch' : ''}" />
          <path d="${d}" class="cmp-path-line ${cls}${isCrossChapter ? ' cross-ch' : ''}" />
        `;
      })
      .join('');

    const bannersHtml = layout.banners
      .map(
        (b) => `
          <div class="cmp-ch-banner${b.unlocked ? '' : ' locked'}${b.chapterIndex > 0 ? ' ch-fracture' : ''}" style="left:${b.xStart}px;width:${Math.max(180, b.xEnd - b.xStart)}px">
            <span class="cmp-ch-pill">CHAPTER ${String(b.chapterOrder).padStart(2, '0')}</span>
            <strong>${escapeHtml(b.chapterName.toUpperCase())}</strong>
            <span class="cmp-ch-count">${b.unlocked ? `${b.cleared}/${b.total}` : 'LOCKED'}</span>
          </div>
        `
      )
      .join('');

    const gatesHtml = layout.gates
      .map(
        (g) => `
          <div class="cmp-chapter-gate${g.unlocked ? ' unlocked' : ' locked'}" style="left:${g.x}px;top:0;height:100%" aria-hidden="true">
            <div class="cmp-gate-line"></div>
            <div class="cmp-gate-badge">
              <span class="cmp-gate-ico">${g.unlocked ? '✦' : '🔒'}</span>
              <span class="cmp-gate-tag">CH ${String(g.chapterOrder).padStart(2, '0')}</span>
              <strong>${escapeHtml(g.chapterName.toUpperCase())}</strong>
            </div>
          </div>
        `
      )
      .join('');

    const nodesHtml = layout.nodes
      .map((n) => {
        const unlocked = snap.unlockedLevelIds.includes(n.level.id);
        const completed = snap.completedLevelIds.includes(n.level.id);
        const isCurrent = unlocked && !completed;
        const rec = snap.levelRecords[n.level.id];
        const stars = rec?.bestStars ?? 0;
        const chClass = n.chapterIndex > 0 ? ' ch-fracture' : '';
        return `
          <button
            type="button"
            class="cmp-j-node ${completed ? 'completed' : unlocked ? 'unlocked' : 'locked'}${isCurrent ? ' current' : ''}${n.isBoss ? ' boss' : ''}${chClass}"
            style="left:${n.x}px;top:${n.y}px;--node-accent:${n.level.arena.theme.player}"
            data-cmp-node="${escapeHtml(n.level.id)}"
            aria-label="Stage ${n.displayNum} ${escapeHtml(n.level.name)}${completed ? ', cleared' : unlocked ? ', ready' : ', locked'}"
          >
            ${isCurrent ? '<span class="cmp-node-beacon" aria-hidden="true"></span>' : ''}
            ${n.isBoss ? '<span class="cmp-boss-crown" aria-hidden="true">♛</span>' : ''}
            <span class="cmp-j-num">${n.displayNum}</span>
            <span class="cmp-j-stars">${completed ? renderStars(stars) : unlocked ? '<span class="cmp-j-ready">PLAY</span>' : '<span class="cmp-j-lock">🔒</span>'}</span>
          </button>
        `;
      })
      .join('');

    const modalLevel = modalLevelId ? allLevelsRegistry.tryGet(modalLevelId) ?? null : null;

    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide cmp-sheet cmp-journey-sheet">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">JOURNEY</span>
            <h2 class="sheet-title">CAMPAIGN</h2>
          </div>
          <div class="cmp-head-actions">
            <div class="cmp-progress-pill">
              <span class="t-am">★ ${totalStars}/${maxStars}</span>
              <strong>${clearedTotal}/${totalLevels}</strong>
              <div class="cmp-mini-track"><div class="cmp-mini-fill" style="width:${progressPct}%"></div></div>
            </div>
            <button class="sheet-action-btn" type="button" data-cmp-classic>${UI_ICONS.bolt(13)}<span>CLASSIC</span></button>
            <button class="sheet-close" type="button" data-cmp-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
          </div>
        </div>

        <div class="cmp-journey-wrap">
          <button type="button" class="cmp-scroll-btn left" data-cmp-scroll="-1" aria-label="Scroll left">‹</button>
          <div class="cmp-journey-scroller" data-cmp-scroller tabindex="0" aria-label="Campaign Level Path">
            <div class="cmp-journey-canvas" style="width:${layout.totalWidth}px;height:${TRACK_HEIGHT}px">
              <div class="cmp-horizon-stars" aria-hidden="true"></div>
              ${bannersHtml}
              <svg class="cmp-journey-svg" viewBox="0 0 ${layout.totalWidth} ${TRACK_HEIGHT}" width="${layout.totalWidth}" height="${TRACK_HEIGHT}" aria-hidden="true">
                ${pathSegmentsHtml}
              </svg>
              ${gatesHtml}
              ${nodesHtml}
            </div>
          </div>
          <button type="button" class="cmp-scroll-btn right" data-cmp-scroll="1" aria-label="Scroll right">›</button>
        </div>

        <div class="cmp-journey-foot">
          <span>Scroll right to explore all chapters · Tap any stage to inspect</span>
          <div class="cmp-legend">
            <span class="cmp-leg-item"><i class="done"></i>CLEARED</span>
            <span class="cmp-leg-item"><i class="open"></i>READY</span>
            <span class="cmp-leg-item"><i class="locked"></i>LOCKED</span>
          </div>
        </div>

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
    container.querySelector('[data-cmp-classic]')?.addEventListener('click', callbacks.onStartClassic);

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
