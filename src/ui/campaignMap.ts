import { ABILITY_REGISTRY } from '../game/abilities.ts';
import { ANOMALY_REGISTRY } from '../game/anomalies.ts';
import {
  CHAPTER_1_CONFIG,
  campaignLevelRegistry,
} from '../game/content/campaign.ts';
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

function renderLevelPreview(level: LevelConfig, snap: CampaignSnapshot): string {
  const unlocked = snap.unlockedLevelIds.includes(level.id);
  const completed = snap.completedLevelIds.includes(level.id);
  const rec = snap.levelRecords[level.id];
  const orderStr = String(level.order ?? 1).padStart(2, '0');
  const isRect = level.arena.width !== level.arena.height;
  const abilitiesLabel =
    level.pools.abilities.length === 0
      ? 'NONE'
      : level.pools.abilities.length === Object.keys(ABILITY_REGISTRY).length
        ? 'ALL 8'
        : `${level.pools.abilities.length} ABILITIES`;
  const anomaliesLabel =
    level.pools.anomalies.length === 0
      ? 'NONE'
      : level.pools.anomalies.length === Object.keys(ANOMALY_REGISTRY).length
        ? 'ALL 6'
        : level.pools.anomalies.map((id) => ANOMALY_REGISTRY[id].name).join(' · ');

  return `
    <div class="cmp-preview" style="--lvl-accent:${level.arena.theme.player};--lvl-wall:${level.arena.theme.wall};--lvl-shard:${level.arena.theme.shard}">
      <div class="cmp-preview-top">
        <span class="cmp-preview-code">STAGE ${orderStr}</span>
        <span class="cmp-state-badge ${completed ? 'done' : unlocked ? 'open' : 'locked'}">
          ${completed ? 'COMPLETED' : unlocked ? 'UNLOCKED' : 'LOCKED'}
        </span>
      </div>
      <div class="cmp-preview-title-row">
        <h3 class="cmp-preview-title">${escapeHtml(level.name)}</h3>
        <div class="cmp-pips" aria-label="Difficulty ${level.difficulty ?? 1} of 5">
          ${renderDifficultyPips(level.difficulty ?? 1)}
        </div>
      </div>
      <p class="cmp-preview-sub">${escapeHtml(level.subtitle)}</p>

      <div class="cmp-swatch-bar" aria-hidden="true">
        <span style="background:${level.arena.theme.background}"></span>
        <span style="background:${level.arena.theme.floor}"></span>
        <span style="background:${level.arena.theme.wall}"></span>
        <span style="background:${level.arena.theme.player}"></span>
        <span style="background:${level.arena.theme.shard}"></span>
        <span class="cmp-swatch-label">${level.arena.width}×${level.arena.height}${isRect ? ' RECT' : ''}</span>
      </div>

      <div class="cmp-stats-grid">
        <div><span>TIMELINES</span><strong>${level.timeline.totalTimelines} × ${level.timeline.durationSec}s</strong></div>
        <div><span>SHARDS</span><strong>${level.timeline.shardsPerTimeline}/TL</strong></div>
        <div><span>HP</span><strong>${level.player.maxHp}</strong></div>
        <div><span>ECHO DMG</span><strong>${level.echo.contactDamage}/${level.echo.attackDamage}</strong></div>
      </div>

      <div class="cmp-pool-rows">
        <div class="cmp-pool-row"><span>ABILITIES</span><strong>${escapeHtml(abilitiesLabel)}</strong></div>
        <div class="cmp-pool-row"><span>ANOMALIES</span><strong>${escapeHtml(anomaliesLabel)}</strong></div>
      </div>

      ${
        rec && rec.attempts > 0
          ? `<div class="cmp-record-strip">
              <span>BEST <strong>${rec.bestScore}</strong></span>
              <span>ATTEMPTS <strong>${rec.attempts}</strong></span>
              ${rec.bestTimeSec !== null ? `<span>FASTEST <strong>${rec.bestTimeSec.toFixed(1)}s</strong></span>` : ''}
            </div>`
          : `<div class="cmp-record-strip empty"><span>NO ATTEMPTS YET</span></div>`
      }

      <div class="cmp-preview-actions">
        ${
          unlocked
            ? `<button class="arcade-play compact cmp-launch-btn" type="button" data-cmp-play="${escapeHtml(level.id)}">
                <span class="arcade-play-glow" aria-hidden="true"></span>
                <span class="arcade-play-core">${UI_ICONS.play(13)}<span>${completed ? 'REPLAY' : 'DEPLOY'}</span></span>
              </button>`
            : `<button class="blade-cta cmp-locked-btn" type="button" disabled>
                CLEAR STAGE ${String(Math.max(1, (level.order ?? 2) - 1)).padStart(2, '0')} TO UNLOCK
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
  const chapter = CHAPTER_1_CONFIG;
  const levels = chapter.levelIds.map((id) => campaignLevelRegistry.get(id));
  const snap = loadCampaignSnapshot();
  const clearedCount = levels.filter((l) => snap.completedLevelIds.includes(l.id)).length;
  const progressPct = Math.round((clearedCount / Math.max(1, levels.length)) * 100);

  let selectedId =
    initialSelectedId && campaignLevelRegistry.has(initialSelectedId)
      ? initialSelectedId
      : (() => {
          const nextOpen = levels.find(
            (l) => snap.unlockedLevelIds.includes(l.id) && !snap.completedLevelIds.includes(l.id)
          );
          return nextOpen?.id ?? levels[0].id;
        })();

  const draw = () => {
    const selectedLevel = campaignLevelRegistry.get(selectedId);
    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide cmp-sheet">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">CHAPTER 0${chapter.order}</span>
            <h2 class="sheet-title">${escapeHtml(chapter.name.toUpperCase())}</h2>
          </div>
          <div class="cmp-head-actions">
            <button class="sheet-action-btn" type="button" data-cmp-classic>CLASSIC (6T)</button>
            <button class="sheet-close" type="button" data-cmp-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
          </div>
        </div>

        <div class="cmp-progress-bar-wrap">
          <div class="cmp-progress-meta">
            <span>CAMPAIGN PROGRESS</span>
            <strong>${clearedCount} / ${levels.length} CLEARED</strong>
          </div>
          <div class="cmp-progress-track">
            <div class="cmp-progress-fill" style="width:${progressPct}%"></div>
          </div>
        </div>

        <div class="cmp-body">
          <div class="cmp-nodes" role="list" aria-label="Chapter 1 Levels">
            ${levels
              .map((lvl, idx) => {
                const unlocked = snap.unlockedLevelIds.includes(lvl.id);
                const completed = snap.completedLevelIds.includes(lvl.id);
                const isSelected = lvl.id === selectedId;
                const isCurrent = unlocked && !completed;
                const rec = snap.levelRecords[lvl.id];
                const num = String(lvl.order ?? idx + 1).padStart(2, '0');
                return `
                  <button
                    type="button"
                    role="listitem"
                    class="cmp-node ${completed ? 'completed' : unlocked ? 'unlocked' : 'locked'}${isSelected ? ' selected' : ''}${isCurrent ? ' current' : ''}"
                    style="--stagger:${idx};--node-accent:${lvl.arena.theme.player}"
                    data-cmp-node="${escapeHtml(lvl.id)}"
                  >
                    <span class="cmp-node-num">${num}</span>
                    <span class="cmp-node-meta">
                      <strong>${escapeHtml(lvl.name)}</strong>
                      <small>${lvl.timeline.totalTimelines}T · ${lvl.timeline.shardsPerTimeline}S · ${lvl.timeline.durationSec}s${rec?.bestScore ? ` · ${rec.bestScore}` : ''}</small>
                    </span>
                    <span class="cmp-node-status">${completed ? '✓' : unlocked ? '›' : '✕'}</span>
                  </button>
                `;
              })
              .join('')}
          </div>

          <div class="cmp-preview-col" data-cmp-preview>
            ${renderLevelPreview(selectedLevel, snap)}
          </div>
        </div>
      </div>
    `;

    container.querySelector('[data-cmp-back]')?.addEventListener('click', callbacks.onBack);
    container.querySelector('[data-cmp-classic]')?.addEventListener('click', callbacks.onStartClassic);
    container.querySelectorAll<HTMLButtonElement>('[data-cmp-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cmpNode;
        if (!id || !campaignLevelRegistry.has(id)) return;
        selectedId = id;
        draw();
      });
    });
    container.querySelector<HTMLButtonElement>('[data-cmp-play]')?.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLButtonElement).dataset.cmpPlay;
      if (!id) return;
      const lvl = campaignLevelRegistry.tryGet(id) ?? BASELINE_LEVEL_CONFIG;
      callbacks.onStartLevel(lvl);
    });
  };

  draw();
}
