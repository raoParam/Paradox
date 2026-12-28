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

/** Coordinates in normalized 0..1000 x 0..320 SVG space for a connected 10-node ascending staircase path. */
function getStaircaseCoord(idx: number, total: number): { x: number; y: number } {
  const count = Math.max(1, total);
  const cols = Math.min(5, count);
  const row = Math.floor(idx / cols);
  const colRaw = idx % cols;
  // Serpentine second row so stage 05 connects directly down to 06 -> 07 -> 08 -> 09 -> 10
  const col = row % 2 === 1 ? cols - 1 - colRaw : colRaw;
  const xStep = cols > 1 ? 820 / (cols - 1) : 0;
  const x = cols > 1 ? 90 + col * xStep : 500;
  // Gentle staircase rise across each row
  const yBase = row === 0 ? 112 : 236;
  const yWave = row === 0 ? (colRaw % 2 === 0 ? -18 : 16) : (colRaw % 2 === 0 ? -14 : 18);
  return { x, y: yBase + yWave };
}

function renderLevelPreview(level: LevelConfig, snap: CampaignSnapshot): string {
  const unlocked = snap.unlockedLevelIds.includes(level.id);
  const completed = snap.completedLevelIds.includes(level.id);
  const rec = snap.levelRecords[level.id];
  const orderStr = String(level.order ?? 1).padStart(2, '0');
  const hazardLabel =
    level.pools.anomalies.length === 0
      ? 'NONE'
      : level.pools.anomalies.length >= Object.keys(ANOMALY_REGISTRY).length
        ? 'RANDOM HAZARD'
        : level.pools.anomalies.map((id) => ANOMALY_REGISTRY[id].name).join(' · ');
  const fractureLabels = getFractureMechanicLabels(level.fracture);

  return `
    <div class="cmp-preview cmp-preview-v2" style="--lvl-accent:${level.arena.theme.player};--lvl-wall:${level.arena.theme.wall};--lvl-shard:${level.arena.theme.shard}">
      <div class="cmp-preview-top">
        <span class="cmp-preview-code">STAGE ${orderStr}</span>
        <div class="cmp-preview-top-right">
          <span class="cmp-stars-inline" aria-label="${rec?.bestStars ?? 0} of 3 stars">${renderStars(rec?.bestStars ?? 0)}</span>
          <span class="cmp-state-badge ${completed ? 'done' : unlocked ? 'open' : 'locked'}">
            ${completed ? 'CLEARED' : unlocked ? 'READY' : 'LOCKED'}
          </span>
        </div>
      </div>

      <div class="cmp-preview-title-row">
        <h3 class="cmp-preview-title">${escapeHtml(level.name)}</h3>
        <div class="cmp-pips" aria-label="Difficulty ${level.difficulty ?? 1} of 5">
          ${renderDifficultyPips(level.difficulty ?? 1)}
        </div>
      </div>
      <p class="cmp-preview-sub">${escapeHtml(level.subtitle)}</p>

      <div class="cmp-stats-grid">
        <div><span>TIMELINES</span><strong>${level.timeline.totalTimelines} × ${level.timeline.durationSec}s</strong></div>
        <div><span>OBJECTIVE</span><strong>${level.timeline.shardsPerTimeline} SHARDS</strong></div>
        <div><span>HP</span><strong>${level.player.maxHp}</strong></div>
        <div><span>HAZARD</span><strong>${escapeHtml(hazardLabel.split(' · ')[0])}</strong></div>
      </div>

      ${
        fractureLabels.length > 0
          ? `<div class="cmp-mechanic-chips">
              ${fractureLabels.map((m) => `<span class="cmp-mech-chip">${escapeHtml(m)}</span>`).join('')}
            </div>`
          : ''
      }

      ${
        rec && rec.attempts > 0
          ? `<div class="cmp-record-strip">
              <span>BEST <strong>${rec.bestScore}</strong></span>
              ${rec.bestTimeSec !== null ? `<span>TIME <strong>${rec.bestTimeSec.toFixed(1)}s</strong></span>` : ''}
            </div>`
          : `<div class="cmp-record-strip empty"><span>FIRST CLEAR <strong>+150 CR</strong></span></div>`
      }

      <div class="cmp-preview-actions">
        ${
          unlocked
            ? `<button class="arcade-play compact cmp-launch-btn" type="button" data-cmp-play="${escapeHtml(level.id)}">
                <span class="arcade-play-glow" aria-hidden="true"></span>
                <span class="arcade-play-core">${UI_ICONS.play(13)}<span>${completed ? 'REPLAY' : 'START STAGE'}</span></span>
              </button>`
            : `<button class="blade-cta cmp-locked-btn" type="button" disabled>
                LOCKED · CLEAR STAGE ${String(Math.max(1, (level.order ?? 2) - 1)).padStart(2, '0')}
              </button>`
        }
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
  const chapters = campaignChapters;
  const snap = loadCampaignSnapshot();

  const initialChapter =
    (initialSelectedId ? getChapterForLevel(initialSelectedId) : null) ?? chapters[0];
  let activeChapterId = initialChapter.id;

  const pickDefaultLevel = (chapterId: string): string => {
    const lvls = getChapterLevels(chapterId);
    const nextOpen = lvls.find(
      (l) => snap.unlockedLevelIds.includes(l.id) && !snap.completedLevelIds.includes(l.id)
    );
    return nextOpen?.id ?? lvls[0]?.id ?? BASELINE_LEVEL_CONFIG.id;
  };

  let selectedId =
    initialSelectedId &&
    allLevelsRegistry.has(initialSelectedId) &&
    getChapterForLevel(initialSelectedId)?.id === activeChapterId
      ? initialSelectedId
      : pickDefaultLevel(activeChapterId);

  const draw = () => {
    const chIdx = Math.max(0, chapters.findIndex((c) => c.id === activeChapterId));
    const chapter = chapters[chIdx] ?? chapters[0];
    const chUnlocked = isChapterUnlocked(chIdx, snap);
    const levels = getChapterLevels(chapter.id);
    const selectedLevel = allLevelsRegistry.tryGet(selectedId) ?? levels[0] ?? BASELINE_LEVEL_CONFIG;
    const clearedCount = levels.filter((l) => snap.completedLevelIds.includes(l.id)).length;
    const chapterStars = levels.reduce((acc, l) => acc + (snap.levelRecords[l.id]?.bestStars ?? 0), 0);
    const maxChapterStars = levels.length * 3;
    const progressPct = Math.round((clearedCount / Math.max(1, levels.length)) * 100);

    const coords = levels.map((_, i) => getStaircaseCoord(i, levels.length));
    const pathSegmentsHtml = levels
      .slice(0, -1)
      .map((lvl, i) => {
        const a = coords[i];
        const b = coords[i + 1];
        const nextLvl = levels[i + 1];
        const cleared = snap.completedLevelIds.includes(lvl.id);
        const unlocked = snap.unlockedLevelIds.includes(nextLvl.id);
        const cls = cleared ? 'done' : unlocked ? 'open' : 'locked';
        return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="cmp-rail-seg ${cls}" />`;
      })
      .join('');

    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide cmp-sheet cmp-v2">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">CAMPAIGN · CH ${String(chapter.order).padStart(2, '0')}</span>
            <h2 class="sheet-title">${chUnlocked ? escapeHtml(chapter.name.toUpperCase()) : 'LOCKED CHAPTER'}</h2>
          </div>
          <div class="cmp-head-actions">
            <button class="sheet-action-btn" type="button" data-cmp-classic>${UI_ICONS.bolt(13)}<span>CLASSIC</span></button>
            <button class="sheet-close" type="button" data-cmp-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
          </div>
        </div>

        <div class="cmp-top-bar">
          <div class="cmp-chapter-tabs" role="tablist">
            ${chapters
              .map((ch, idx) => {
                const open = isChapterUnlocked(idx, snap);
                return `<button type="button" role="tab" class="cmp-ch-tab${ch.id === chapter.id ? ' active' : ''}${open ? '' : ' locked'}" data-cmp-ch="${escapeHtml(ch.id)}">
                  ${open ? `CH ${String(ch.order).padStart(2, '0')} · ${escapeHtml(ch.name.toUpperCase())}` : `🔒 CH ${String(ch.order).padStart(2, '0')} · LOCKED`}
                </button>`;
              })
              .join('')}
          </div>
          ${
            chUnlocked
              ? `<div class="cmp-progress-pill">
                  <span class="t-am">★ ${chapterStars}/${maxChapterStars}</span>
                  <strong>${clearedCount}/${levels.length}</strong>
                  <div class="cmp-mini-track"><div class="cmp-mini-fill" style="width:${progressPct}%"></div></div>
                </div>`
              : ''
          }
        </div>

        ${
          chUnlocked
            ? `<div class="cmp-v2-body">
                <div class="cmp-path-stage" aria-label="${escapeHtml(chapter.name)} Progression Path">
                  <svg class="cmp-rail-svg" viewBox="0 0 1000 320" preserveAspectRatio="none" aria-hidden="true">
                    ${pathSegmentsHtml}
                  </svg>
                  ${levels
                    .map((lvl, idx) => {
                      const pt = coords[idx];
                      const unlocked = snap.unlockedLevelIds.includes(lvl.id);
                      const completed = snap.completedLevelIds.includes(lvl.id);
                      const isSelected = lvl.id === selectedId;
                      const isCurrent = unlocked && !completed;
                      const rec = snap.levelRecords[lvl.id];
                      const num = String(lvl.order ?? idx + 1).padStart(2, '0');
                      return `
                        <button
                          type="button"
                          class="cmp-path-node ${completed ? 'completed' : unlocked ? 'unlocked' : 'locked'}${isSelected ? ' selected' : ''}${isCurrent ? ' current' : ''}"
                          style="left:${(pt.x / 10).toFixed(2)}%;top:${((pt.y / 320) * 100).toFixed(2)}%;--node-accent:${lvl.arena.theme.player}"
                          data-cmp-node="${escapeHtml(lvl.id)}"
                          aria-label="Stage ${num} ${escapeHtml(lvl.name)}"
                        >
                          <span class="cmp-stage-num">${num}</span>
                          <span class="cmp-stage-stars">${completed ? renderStars(rec?.bestStars ?? 1) : unlocked ? '●' : '🔒'}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>

                <div class="cmp-preview-col" data-cmp-preview>
                  ${renderLevelPreview(selectedLevel, snap)}
                </div>
              </div>`
            : `<div class="cmp-chapter-veil">
                <div class="cmp-veil-lock" aria-hidden="true">🔒</div>
                <h3>CHAPTER ${String(chapter.order).padStart(2, '0')} SEALED</h3>
                <p>Clear Chapter ${String(chapter.order - 1).padStart(2, '0')} to unlock this sector.</p>
                <button class="arcade-play compact" type="button" data-cmp-ch="${escapeHtml(chapters[Math.max(0, chIdx - 1)].id)}">
                  <span class="arcade-play-core">RETURN TO CH ${String(chapter.order - 1).padStart(2, '0')}</span>
                </button>
              </div>`
        }
      </div>
    `;

    container.querySelector('[data-cmp-back]')?.addEventListener('click', callbacks.onBack);
    container.querySelector('[data-cmp-classic]')?.addEventListener('click', callbacks.onStartClassic);
    container.querySelectorAll<HTMLButtonElement>('[data-cmp-ch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chId = btn.dataset.cmpCh;
        if (!chId) return;
        activeChapterId = chId;
        selectedId = pickDefaultLevel(chId);
        draw();
      });
    });
    container.querySelectorAll<HTMLButtonElement>('[data-cmp-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cmpNode;
        if (!id || !allLevelsRegistry.has(id)) return;
        selectedId = id;
        draw();
      });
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
