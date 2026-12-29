import { loadUnifiedSave } from '../game/persistence/schema.ts';
import {
  PROFILE_AVATARS,
  getSelectedProfileAvatar,
  setSelectedProfileAvatar,
} from '../game/content/avatars.ts';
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
import { getAchievementIconSvg, getRankInsigniaSvg, UI_ICONS } from './icons.ts';

export type ProfileTabId = 'overview' | 'rewards' | 'achievements' | 'history';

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
  onOpenGuide?: () => void;
  onOpenSettings?: () => void;
}

const PROFILE_TABS: Readonly<Array<{ id: ProfileTabId; label: string }>> = [
  { id: 'overview', label: 'OVERVIEW' },
  { id: 'rewards', label: 'REWARDS' },
  { id: 'achievements', label: 'ACHIEVEMENTS' },
  { id: 'history', label: 'HISTORY' },
];

export function renderProfileScreenInto(
  container: HTMLElement,
  callbacks: ProfileScreenCallbacks
): void {
  let activeTab: ProfileTabId = 'overview';
  let feedbackMsg = '';

  const draw = () => {
    const save = loadUnifiedSave();
    const profile = loadPlayerProfile();
    const rank = computeRank(profile.xp);
    const balance = getChrononBalance();
    const daily = getDailyLoginStatus();
    const classic = loadClassicRecord();
    const txs = getRecentTransactions(12);
    const banner = getEquippedCosmeticDef('banner');
    const selectedAvatar = getSelectedProfileAvatar();
    const winRate =
      profile.runsPlayed > 0
        ? Math.round((profile.victories / profile.runsPlayed) * 100)
        : 0;
    const streakMod = daily.streak % REWARD_CONFIG.dailyLogin.streakDaysRequired;
    const streakDisplay = daily.streak > 0 && streakMod === 0 ? 7 : streakMod;
    const unlockedAchCount = save.progression.unlockedAchievementIds.length;

    let tabBodyHtml = '';

    if (activeTab === 'overview') {
      tabBodyHtml = `
        <div class="prof-tab-overview">
          <div class="prof-card prof-identity" style="border-color:${banner.banner?.border ?? 'rgba(0,229,160,0.32)'};background:${banner.banner?.gradient ?? 'rgba(16,25,36,0.92)'};box-shadow:0 0 24px ${banner.banner?.glow ?? 'transparent'}">
            <div class="prof-identity-row">
              <div class="prof-avatar-box" style="--av-accent:${selectedAvatar.accent};border-color:${selectedAvatar.accent}cc;background:${selectedAvatar.bg}">
                ${selectedAvatar.svg}
              </div>
              <div class="prof-id-body">
                <div class="prof-banner-tag" style="color:${banner.accent}">${escapeHtml(banner.banner?.badge ?? 'PILOT')}</div>
                <form class="prof-name-row" data-prof-name-form>
                  <input
                    type="text"
                    maxlength="18"
                    class="prof-name-input"
                    value="${escapeHtml(profile.username)}"
                    aria-label="Player Username"
                    data-prof-name-input
                  />
                  <button class="sheet-action-btn accent" type="submit">SAVE</button>
                </form>
                <div class="prof-rank-row">
                  <span class="prof-rank-insignia" aria-hidden="true">${getRankInsigniaSvg(rank.current.index, rank.current.accent, 28)}</span>
                  <span class="prof-rank-badge" style="color:${rank.current.accent};border-color:${rank.current.accent}66">
                    RANK ${rank.current.index} · ${escapeHtml(rank.current.name)}
                  </span>
                  <span class="prof-xp-label">${profile.xp} XP${rank.next ? ` / ${rank.next.minXp}` : ' MAX'}</span>
                </div>
                <div class="prof-xp-track" role="progressbar" aria-valuenow="${Math.round(rank.progressRatio * 100)}" aria-valuemin="0" aria-valuemax="100">
                  <div class="prof-xp-fill" style="--xp-ratio:${Math.max(0.02, rank.progressRatio)};background:${rank.current.accent}"></div>
                </div>
              </div>
            </div>

            <div class="prof-avatar-picker" role="radiogroup" aria-label="Select Profile Avatar">
              ${PROFILE_AVATARS.map(
                (av) => `
                <button
                  type="button"
                  role="radio"
                  aria-checked="${av.id === selectedAvatar.id ? 'true' : 'false'}"
                  aria-label="${escapeHtml(av.name)} avatar"
                  title="${escapeHtml(av.name)}"
                  class="prof-avatar-opt${av.id === selectedAvatar.id ? ' active' : ''}"
                  style="--av-accent:${av.accent};background:${av.bg}"
                  data-prof-avatar-opt="${escapeHtml(av.id)}"
                >${av.svg}</button>`
              ).join('')}
            </div>
            ${feedbackMsg ? `<div class="prof-feedback">${escapeHtml(feedbackMsg)}</div>` : ''}
          </div>

          <div class="prof-overview-right">
            <div class="prof-stats-grid prof-stats-compact">
              <div><span>RUNS</span><strong>${profile.runsPlayed}</strong></div>
              <div><span>WIN RATE</span><strong>${winRate}%</strong></div>
              <div><span>SHARDS</span><strong>${profile.totalShards}</strong></div>
              <div><span>STUNS</span><strong>${profile.totalStuns}</strong></div>
              <div><span>NEAR MISS</span><strong>${profile.totalNearMisses}</strong></div>
              <div><span>MAX COMBO</span><strong>x${Math.max(1, profile.maxCombo)}</strong></div>
              <div><span>TIMELINES</span><strong>${profile.totalTimelinesCleared}</strong></div>
              <div><span>CLASSIC BEST</span><strong>${classic.bestScore.toLocaleString()}</strong></div>
            </div>
            <div class="prof-card prof-overview-meta">
              <div><span>PLAYTIME</span><strong>${formatPlaytime(profile.totalPlaytimeSec)}</strong></div>
              <div><span>CLASSIC WINS</span><strong>${classic.victories}</strong></div>
              <div><span>ACHIEVEMENTS</span><strong>${unlockedAchCount}/${ACHIEVEMENTS.length}</strong></div>
            </div>
          </div>
        </div>
      `;
    } else if (activeTab === 'rewards') {
      tabBodyHtml = `
        <div class="prof-tab-rewards">
          <div class="prof-card prof-wallet-hero">
            <div class="prof-wallet-top">
              <div>
                <span class="eyebrow">BALANCE</span>
                <strong class="prof-cr-val lg">${balance.toLocaleString()} <small>CR</small></strong>
              </div>
              <button
                type="button"
                class="arcade-play compact prof-claim-btn"
                data-prof-claim
                ${daily.canClaim ? '' : 'disabled'}
              >
                <span class="arcade-play-core">${daily.canClaim ? `CLAIM +${REWARD_CONFIG.dailyLogin.dailyChronons} CR` : 'CLAIMED TODAY'}</span>
              </button>
            </div>
            <p class="prof-rewards-note">
              ${
                daily.clockRollback
                  ? 'Daily rewards are paused until your device clock is back in sync.'
                  : daily.canClaim
                    ? `Your Day ${streakDisplay + 1 > 7 ? 1 : streakDisplay + 1} login reward is ready to collect.`
                    : `Come back tomorrow to continue your ${daily.streak}-day streak.`
              }
            </p>
            ${feedbackMsg ? `<div class="prof-feedback">${escapeHtml(feedbackMsg)}</div>` : ''}
          </div>

          <div class="prof-card prof-streak-card">
            <div class="prof-streak-head">
              <span class="eyebrow">7-DAY LOGIN STREAK</span>
              <strong class="t-am">${daily.streak} DAY${daily.streak === 1 ? '' : 'S'}</strong>
            </div>
            <div class="prof-streak-track lg" aria-label="7-day login streak">
              ${Array.from({ length: 7 }, (_, i) => {
                const day = i + 1;
                const done = day <= streakDisplay;
                const isBig = day === 7;
                return `<div class="prof-streak-tile${done ? ' done' : ''}${isBig ? ' bonus' : ''}">
                  <span>DAY ${day}</span>
                  <strong>${isBig ? `+${REWARD_CONFIG.dailyLogin.streakBonusChronons}` : `+${REWARD_CONFIG.dailyLogin.dailyChronons}`} CR</strong>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (activeTab === 'achievements') {
      tabBodyHtml = `
        <div class="prof-tab-achievements">
          <div class="prof-tab-subbar">
            <span>MILESTONES UNLOCKED</span>
            <strong class="t-em">${unlockedAchCount} / ${ACHIEVEMENTS.length}</strong>
          </div>
          <div class="prof-ach-grid">
            ${ACHIEVEMENTS.map((ach) => {
              const unlocked = save.progression.unlockedAchievementIds.includes(ach.id);
              return `
                <div class="prof-ach-row${unlocked ? ' unlocked' : ' locked'}">
                  <span class="prof-ach-ico" aria-hidden="true">${getAchievementIconSvg(ach.id, unlocked, 18)}</span>
                  <div class="prof-ach-meta">
                    <strong>${escapeHtml(ach.name)}</strong>
                    <small>${escapeHtml(ach.description)}</small>
                  </div>
                  <span class="prof-ach-cr">${unlocked ? `${UI_ICONS.check(11)} ` : ''}+${ach.rewardChronons} CR</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      tabBodyHtml = `
        <div class="prof-tab-history">
          <div class="prof-tab-subbar">
            <span>RECENT REWARDS &amp; PURCHASES</span>
            <strong>${txs.length} ENTRIES</strong>
          </div>
          <div class="prof-tx-list lg">
            ${
              txs.length === 0
                ? `<div class="store-empty"><strong>No activity yet.</strong><span>Complete a stage or claim a daily reward to see your history.</span></div>`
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
      `;
    }

    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide prof-sheet prof-v3">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">PILOT</span>
            <h2 class="sheet-title">PROFILE</h2>
          </div>
          <div class="cmp-head-actions">
            ${
              callbacks.onOpenGuide
                ? `<button class="sheet-action-btn" type="button" data-prof-guide>${UI_ICONS.guide(13)}<span>GUIDE</span></button>`
                : ''
            }
            ${
              callbacks.onOpenSettings
                ? `<button class="sheet-action-btn" type="button" data-prof-settings>${UI_ICONS.settings(13)}<span>SETTINGS</span></button>`
                : ''
            }
            <button class="sheet-close" type="button" data-prof-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
          </div>
        </div>

        <nav class="prof-tabs" role="tablist" aria-label="Profile Sections">
          ${PROFILE_TABS.map(
            (tab) => `<button
              type="button"
              role="tab"
              aria-selected="${activeTab === tab.id ? 'true' : 'false'}"
              class="prof-tab-btn${activeTab === tab.id ? ' active' : ''}"
              data-prof-tab="${tab.id}"
            >${tab.label}${tab.id === 'rewards' && daily.canClaim ? '<span class="prof-tab-dot" aria-hidden="true"></span>' : ''}</button>`
          ).join('')}
        </nav>

        <div class="prof-tab-panel" role="tabpanel">
          ${tabBodyHtml}
        </div>
      </div>
    `;

    container.querySelector('[data-prof-back]')?.addEventListener('click', callbacks.onBack);
    container.querySelector('[data-prof-guide]')?.addEventListener('click', () => callbacks.onOpenGuide?.());
    container.querySelector('[data-prof-settings]')?.addEventListener('click', () => callbacks.onOpenSettings?.());

    container.querySelectorAll<HTMLButtonElement>('[data-prof-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.profTab as ProfileTabId;
        if (!next || next === activeTab) return;
        activeTab = next;
        feedbackMsg = '';
        draw();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-prof-avatar-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.profAvatarOpt;
        if (id && setSelectedProfileAvatar(id)) {
          feedbackMsg = 'Avatar updated.';
          draw();
        }
      });
    });

    container.querySelector('[data-prof-name-form]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector<HTMLInputElement>('[data-prof-name-input]');
      if (!input) return;
      const saved = updatePlayerUsername(input.value);
      feedbackMsg = `Callsign saved: ${saved}`;
      draw();
    });

    container.querySelector('[data-prof-claim]')?.addEventListener('click', () => {
      const res = claimDailyLoginReward();
      if (res.claimed) {
        feedbackMsg =
          res.streakBonusChronons > 0
            ? `Claimed +${res.baseChronons} CR + ${res.streakBonusChronons} CR streak bonus!`
            : `Claimed +${res.baseChronons} CR (Day ${res.streak}).`;
        callbacks.onBalanceChange?.();
      } else if (res.reason === 'clock_rollback') {
        feedbackMsg = 'Daily reward paused — check device clock.';
      } else {
        feedbackMsg = 'Already claimed today.';
      }
      draw();
    });
  };

  draw();
}
