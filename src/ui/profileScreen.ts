import { loadUnifiedSave } from '../game/persistence/schema.ts';
import { getEquippedCosmeticDef } from '../game/progression/cosmetics.ts';
import {
  claimDailyLoginReward,
  getChrononBalance,
  getDailyLoginStatus,
  getRecentTransactions,
} from '../game/progression/economy.ts';
import {
  computeRank,
  formatPlaytime,
  loadClassicRecord,
  loadPlayerProfile,
  updatePlayerUsername,
} from '../game/progression/profile.ts';
import { ACHIEVEMENTS, REWARD_CONFIG } from '../game/progression/rewardsConfig.ts';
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

export interface ProfileScreenCallbacks {
  onBack: () => void;
  onBalanceChange?: () => void;
}

export function renderProfileScreenInto(
  container: HTMLElement,
  callbacks: ProfileScreenCallbacks
): void {
  let feedbackMsg = '';

  const draw = () => {
    const save = loadUnifiedSave();
    const profile = loadPlayerProfile();
    const rank = computeRank(profile.xp);
    const balance = getChrononBalance();
    const daily = getDailyLoginStatus();
    const classic = loadClassicRecord();
    const txs = getRecentTransactions(8);
    const banner = getEquippedCosmeticDef('banner');
    const winRate =
      profile.runsPlayed > 0
        ? Math.round((profile.victories / profile.runsPlayed) * 100)
        : 0;
    const streakMod = daily.streak % REWARD_CONFIG.dailyLogin.streakDaysRequired;
    const streakDisplay = daily.streak > 0 && streakMod === 0 ? 7 : streakMod;

    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide prof-sheet">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">IDENTITY // LOCAL</span>
            <h2 class="sheet-title">PLAYER PROFILE</h2>
          </div>
          <button class="sheet-close" type="button" data-prof-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
        </div>

        <div class="prof-scroll">
          <div class="prof-hero-grid">
            <div class="prof-card prof-identity" style="border-color:${banner.banner?.border ?? 'rgba(148,163,184,0.28)'};background:${banner.banner?.gradient ?? 'rgba(7,11,18,0.84)'};box-shadow:0 0 22px ${banner.banner?.glow ?? 'transparent'}">
              <div class="prof-banner-tag" style="color:${banner.accent}">${escapeHtml(banner.banner?.badge ?? 'STANDARD')} · ${escapeHtml(banner.name.toUpperCase())}</div>
              <form class="prof-name-row" data-prof-name-form>
                <input
                  type="text"
                  maxlength="18"
                  class="prof-name-input"
                  value="${escapeHtml(profile.username)}"
                  aria-label="Player Username"
                  data-prof-name-input
                />
                <button class="sheet-action-btn" type="submit">SAVE</button>
              </form>
              <div class="prof-rank-row">
                <span class="prof-rank-badge" style="color:${rank.current.accent};border-color:${rank.current.accent}66">
                  RANK ${rank.current.index} · ${escapeHtml(rank.current.name)}
                </span>
                <span class="prof-xp-label">${profile.xp} XP${rank.next ? ` / ${rank.next.minXp}` : ' (MAX)'}</span>
              </div>
              <div class="prof-xp-track">
                <div class="prof-xp-fill" style="width:${Math.round(rank.progressRatio * 100)}%;background:${rank.current.accent}"></div>
              </div>
              <div class="prof-sub-meta">
                <span>PLAYTIME <strong>${formatPlaytime(profile.totalPlaytimeSec)}</strong></span>
                <span>CLASSIC BEST <strong>${classic.bestScore}</strong></span>
              </div>
            </div>

            <div class="prof-card prof-wallet">
              <div class="prof-wallet-top">
                <span class="eyebrow">CHRONONS BALANCE</span>
                <strong class="prof-cr-val">${balance.toLocaleString()} <small>CR</small></strong>
              </div>
              <div class="prof-streak-track" aria-label="7-day login streak">
                ${Array.from({ length: 7 }, (_, i) => {
                  const day = i + 1;
                  const done = day <= streakDisplay;
                  const isBig = day === 7;
                  return `<span class="prof-streak-dot${done ? ' done' : ''}${isBig ? ' bonus' : ''}" title="${isBig ? 'Day 7: +200 CR' : 'Daily: +25 CR'}">${isBig ? '7★' : day}</span>`;
                }).join('')}
              </div>
              <div class="prof-daily-row">
                <span class="prof-daily-meta">
                  ${
                    daily.clockRollback
                      ? 'CLOCK CHECK — WAIT UNTIL NEXT DAY'
                      : daily.canClaim
                        ? `+${REWARD_CONFIG.dailyLogin.dailyChronons} CR READY`
                        : `STREAK: ${daily.streak} DAY${daily.streak === 1 ? '' : 'S'}`
                  }
                </span>
                <button
                  type="button"
                  class="arcade-play compact prof-claim-btn"
                  data-prof-claim
                  ${daily.canClaim ? '' : 'disabled'}
                >
                  <span class="arcade-play-core">${daily.canClaim ? 'CLAIM DAILY' : 'CLAIMED'}</span>
                </button>
              </div>
              ${feedbackMsg ? `<div class="prof-feedback">${escapeHtml(feedbackMsg)}</div>` : ''}
            </div>
          </div>

          <div class="prof-stats-grid">
            <div><span>RUNS</span><strong>${profile.runsPlayed}</strong></div>
            <div><span>WIN RATE</span><strong>${winRate}%</strong></div>
            <div><span>SHARDS</span><strong>${profile.totalShards}</strong></div>
            <div><span>STUNS</span><strong>${profile.totalStuns}</strong></div>
            <div><span>NEAR MISS</span><strong>${profile.totalNearMisses}</strong></div>
            <div><span>MAX COMBO</span><strong>x${Math.max(1, profile.maxCombo)}</strong></div>
            <div><span>TIMELINES</span><strong>${profile.totalTimelinesCleared}</strong></div>
            <div><span>CLASSIC WINS</span><strong>${classic.victories}</strong></div>
          </div>

          <div class="prof-bottom-grid">
            <div class="prof-card">
              <h3 class="prof-section-title">ACHIEVEMENTS (${save.progression.unlockedAchievementIds.length}/${ACHIEVEMENTS.length})</h3>
              <div class="prof-ach-list">
                ${ACHIEVEMENTS.map((ach) => {
                  const unlocked = save.progression.unlockedAchievementIds.includes(ach.id);
                  return `
                    <div class="prof-ach-row${unlocked ? ' unlocked' : ''}">
                      <span class="prof-ach-ico">${unlocked ? '✓' : '·'}</span>
                      <div class="prof-ach-meta">
                        <strong>${escapeHtml(ach.name)}</strong>
                        <small>${escapeHtml(ach.description)}</small>
                      </div>
                      <span class="prof-ach-cr">+${ach.rewardChronons} CR</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="prof-card">
              <h3 class="prof-section-title">RECENT LEDGER</h3>
              <div class="prof-tx-list">
                ${
                  txs.length === 0
                    ? `<p class="blade-note">No Chronon transactions recorded yet.</p>`
                    : txs
                        .map(
                          (t) => `
                        <div class="prof-tx-row">
                          <span class="prof-tx-reason">${escapeHtml(t.reason)}</span>
                          <strong class="${t.amount >= 0 ? 't-em' : 't-cr'}">${t.amount >= 0 ? '+' : ''}${t.amount} CR</strong>
                        </div>
                      `
                        )
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('[data-prof-back]')?.addEventListener('click', callbacks.onBack);
    container.querySelector('[data-prof-name-form]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector<HTMLInputElement>('[data-prof-name-input]');
      if (!input) return;
      const saved = updatePlayerUsername(input.value);
      feedbackMsg = `Saved username: ${saved}`;
      draw();
    });
    container.querySelector('[data-prof-claim]')?.addEventListener('click', () => {
      const res = claimDailyLoginReward();
      if (res.claimed) {
        feedbackMsg =
          res.streakBonusChronons > 0
            ? `Claimed +${res.baseChronons} CR + ${res.streakBonusChronons} CR 7-day bonus!`
            : `Claimed +${res.baseChronons} CR (Day ${res.streak} streak)`;
        callbacks.onBalanceChange?.();
      } else if (res.reason === 'clock_rollback') {
        feedbackMsg = 'Clock rollback detected — daily reward paused.';
      } else {
        feedbackMsg = 'Already claimed today.';
      }
      draw();
    });
  };

  draw();
}
