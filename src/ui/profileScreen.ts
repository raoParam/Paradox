import {
  getAllCampaignLevelIds,
  getTotalCampaignLevels,
} from '../game/content/campaign.ts';
import {
  PROFILE_AVATARS,
  getSelectedProfileAvatar,
  setSelectedProfileAvatar,
} from '../game/content/avatars.ts';
import { loadUnifiedSave, type ChrononTransaction } from '../game/persistence/schema.ts';
import { loadCampaignSnapshot } from '../game/progression/campaign.ts';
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
import { buildAchievementCelebration, progressionCelebrations, type CelebrationItem } from './celebrations.ts';

export type ProfileTabId = 'overview' | 'rewards' | 'achievements' | 'history';
type HistoryFilterId = 'all' | 'earned' | 'spent';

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

function getTxCategoryIcon(category: ChrononTransaction['category']): string {
  switch (category) {
    case 'first_clear':
    case 'milestone':
      return UI_ICONS.star(14);
    case 'star_bonus':
    case 'streak_bonus':
      return UI_ICONS.crown(14);
    case 'achievement':
      return UI_ICONS.flame(14);
    case 'daily_login':
      return UI_ICONS.check(14);
    case 'classic':
      return UI_ICONS.bolt(14);
    case 'purchase':
      return UI_ICONS.shield(14);
    default:
      return UI_ICONS.shard(13);
  }
}

function formatDateGroupLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'ACTIVITY';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTx = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTx) / 86_400_000);
  if (diffDays === 0) return 'TODAY';
  if (diffDays === 1) return 'YESTERDAY';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
}

function diffDaysFromKeys(prevKey: string, nextKey: string): number {
  const [py, pm, pd] = prevKey.split('-').map(Number);
  const [ny, nm, nd] = nextKey.split('-').map(Number);
  const prevUtc = Date.UTC(py, pm - 1, pd);
  const nextUtc = Date.UTC(ny, nm - 1, nd);
  return Math.round((nextUtc - prevUtc) / 86_400_000);
}

function computeAchievementProgress(
  id: string,
  ctx: {
    completedLevels: number;
    totalLevels: number;
    threeStars: number;
    classicWins: number;
    shards: number;
    stuns: number;
    nearMisses: number;
    maxStreak: number;
  }
): { current: number; target: number; label: string } | null {
  switch (id) {
    case 'ach-first-clear':
      return { current: Math.min(1, ctx.completedLevels), target: 1, label: `${Math.min(1, ctx.completedLevels)}/1` };
    case 'ach-three-star':
      return { current: Math.min(1, ctx.threeStars), target: 1, label: `${Math.min(1, ctx.threeStars)}/1` };
    case 'ach-classic-win':
      return { current: Math.min(1, ctx.classicWins), target: 1, label: `${Math.min(1, ctx.classicWins)}/1` };
    case 'ach-shards-50':
      return { current: Math.min(50, ctx.shards), target: 50, label: `${Math.min(50, ctx.shards)}/50` };
    case 'ach-stuns-20':
      return { current: Math.min(20, ctx.stuns), target: 20, label: `${Math.min(20, ctx.stuns)}/20` };
    case 'ach-near-miss-15':
      return { current: Math.min(15, ctx.nearMisses), target: 15, label: `${Math.min(15, ctx.nearMisses)}/15` };
    case 'ach-streak-7':
      return { current: Math.min(7, ctx.maxStreak), target: 7, label: `${Math.min(7, ctx.maxStreak)}/7` };
    case 'ach-chapter-1': {
      const target = Math.max(1, ctx.totalLevels);
      const cur = Math.min(target, ctx.completedLevels);
      return { current: cur, target, label: `${cur}/${target}` };
    }
    default:
      return null;
  }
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
  let customizeOpen = false;
  let historyFilter: HistoryFilterId = 'all';
  let feedbackMsg = '';
  let justClaimedDay: number | null = null;

  const draw = () => {
    const save = loadUnifiedSave();
    const profile = loadPlayerProfile();
    const rank = computeRank(profile.xp);
    const balance = getChrononBalance();
    const daily = getDailyLoginStatus();
    const classic = loadClassicRecord();
    const allTxs = getRecentTransactions(40);
    const banner = getEquippedCosmeticDef('banner');
    const selectedAvatar = getSelectedProfileAvatar();
    const campaignSnap = loadCampaignSnapshot();
    const allLevelIds = getAllCampaignLevelIds();
    const totalLevels = getTotalCampaignLevels();
    const clearedLevels = campaignSnap.completedLevelIds.filter((id) => allLevelIds.includes(id)).length;
    const totalStarsEarned = campaignSnap.totalStars;
    const maxStars = campaignSnap.maxPossibleStars;
    const threeStarCount = allLevelIds.filter(
      (id) => (campaignSnap.levelRecords[id]?.bestStars ?? 0) >= 3
    ).length;
    const campaignPct = totalLevels > 0 ? Math.round((clearedLevels / totalLevels) * 100) : 0;

    const winRate =
      profile.runsPlayed > 0
        ? Math.round((profile.victories / profile.runsPlayed) * 100)
        : 0;
    const dl = save.progression.dailyLogin;
    const daysSinceClaim = dl.lastClaimDateKey ? diffDaysFromKeys(dl.lastClaimDateKey, daily.dateKey) : null;
    const streakBroken = daysSinceClaim !== null && daysSinceClaim > 1 && daily.streak > 0;
    const activeStreak = streakBroken ? 0 : daily.streak;
    const streakMod = activeStreak % REWARD_CONFIG.dailyLogin.streakDaysRequired;
    const streakDisplay = activeStreak > 0 && streakMod === 0 ? 7 : streakMod;
    const nextClaimDay = streakDisplay >= 7 ? 1 : streakDisplay + 1;
    const day7Total = REWARD_CONFIG.dailyLogin.dailyChronons + REWARD_CONFIG.dailyLogin.streakBonusChronons;
    const nextClaimTotal = nextClaimDay === 7 ? day7Total : REWARD_CONFIG.dailyLogin.dailyChronons;
    const unlockedAchCount = save.progression.unlockedAchievementIds.length;

    let tabBodyHtml = '';

    if (activeTab === 'overview') {
      if (customizeOpen) {
        tabBodyHtml = `
          <div class="prof-customize-panel panel-enter">
            <div class="prof-cust-head">
              <div>
                <span class="eyebrow">IDENTITY</span>
                <h3>CUSTOMIZE PILOT</h3>
              </div>
              <button class="sheet-action-btn accent" type="button" data-prof-customize-close>DONE</button>
            </div>
            <div class="prof-cust-body">
              <div class="prof-cust-preview">
                <div class="prof-avatar-box lg" style="--av-accent:${selectedAvatar.accent};border-color:${selectedAvatar.accent}cc;background:${selectedAvatar.bg}">
                  ${selectedAvatar.svg}
                </div>
                <strong class="prof-cust-name">${escapeHtml(profile.username)}</strong>
                <span class="prof-banner-tag" style="color:${banner.accent}">${escapeHtml(banner.banner?.badge ?? 'PILOT')}</span>
              </div>
              <div class="prof-cust-controls">
                <form class="prof-name-row" data-prof-name-form>
                  <label class="prof-field-label" for="prof-callsign-input">CALLSIGN</label>
                  <div class="prof-name-input-wrap">
                    <input
                      id="prof-callsign-input"
                      type="text"
                      maxlength="18"
                      class="prof-name-input"
                      value="${escapeHtml(profile.username)}"
                      aria-label="Player Username"
                      data-prof-name-input
                    />
                    <button class="sheet-action-btn accent" type="submit">SAVE</button>
                  </div>
                </form>
                <div class="prof-field-label">AVATAR</div>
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
            </div>
          </div>
        `;
      } else {
        tabBodyHtml = `
          <div class="prof-tab-overview">
            <div class="prof-hero-card" style="border-color:${banner.banner?.border ?? 'rgba(0,229,160,0.34)'};background:${banner.banner?.gradient ?? 'var(--surface-2)'}">
              <div class="prof-hero-left">
                <div class="prof-avatar-box hero" style="--av-accent:${selectedAvatar.accent};border-color:${selectedAvatar.accent}cc;background:${selectedAvatar.bg}">
                  ${selectedAvatar.svg}
                </div>
                <div class="prof-hero-id">
                  <div class="prof-hero-top">
                    <span class="prof-banner-tag" style="color:${banner.accent}">${escapeHtml(banner.banner?.badge ?? 'PILOT')}</span>
                    <button type="button" class="prof-edit-btn" data-prof-customize-open aria-label="Customize avatar and callsign">
                      ${UI_ICONS.sliders(12)}<span>CUSTOMIZE</span>
                    </button>
                  </div>
                  <h3 class="prof-callsign">${escapeHtml(profile.username)}</h3>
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
              <div class="prof-hero-campaign">
                <div class="prof-cmp-head">
                  <span>CAMPAIGN</span>
                  <strong class="t-em">${clearedLevels}/${totalLevels} · ${campaignPct}%</strong>
                </div>
                <div class="prof-xp-track slim" role="progressbar" aria-valuenow="${campaignPct}" aria-valuemin="0" aria-valuemax="100">
                  <div class="prof-xp-fill" style="--xp-ratio:${Math.max(0.02, campaignPct / 100)};background:var(--emerald)"></div>
                </div>
                <div class="prof-cmp-sub">
                  <span>${UI_ICONS.star(11)} ${totalStarsEarned}/${maxStars} STARS</span>
                  <span>${unlockedAchCount}/${ACHIEVEMENTS.length} BADGES</span>
                </div>
              </div>
            </div>

            <div class="prof-stats-deck">
              <div class="prof-stat-tile"><span>RUNS</span><strong>${profile.runsPlayed}</strong></div>
              <div class="prof-stat-tile"><span>WIN RATE</span><strong class="t-em">${winRate}%</strong></div>
              <div class="prof-stat-tile"><span>SHARDS</span><strong>${profile.totalShards}</strong></div>
              <div class="prof-stat-tile"><span>STUNS</span><strong>${profile.totalStuns}</strong></div>
              <div class="prof-stat-tile"><span>NEAR MISS</span><strong>${profile.totalNearMisses}</strong></div>
              <div class="prof-stat-tile"><span>MAX COMBO</span><strong class="t-am">x${Math.max(1, profile.maxCombo)}</strong></div>
              <div class="prof-stat-tile"><span>TIMELINES</span><strong>${profile.totalTimelinesCleared}</strong></div>
              <div class="prof-stat-tile"><span>CLASSIC BEST</span><strong>${classic.bestScore.toLocaleString()}</strong></div>
              <div class="prof-stat-tile"><span>CLASSIC WINS</span><strong>${classic.victories}</strong></div>
              <div class="prof-stat-tile"><span>PLAYTIME</span><strong>${formatPlaytime(profile.totalPlaytimeSec)}</strong></div>
            </div>
          </div>
        `;
      }
    } else if (activeTab === 'rewards') {
      const renderDayCard = (day: number, isGrand = false) => {
        const done = day <= streakDisplay;
        const isReady = daily.canClaim && day === nextClaimDay;
        const isJustClaimed = justClaimedDay === day;
        const rewardVal = isGrand
          ? day7Total
          : REWARD_CONFIG.dailyLogin.dailyChronons;
        const unitLabel = isGrand
          ? `${REWARD_CONFIG.dailyLogin.dailyChronons} + ${REWARD_CONFIG.dailyLogin.streakBonusChronons} BONUS`
          : 'CR';
        const stateLabel = done ? 'CLAIMED' : isReady ? 'READY' : 'LOCKED';
        return `<div class="prof-cal-card${done ? ' done' : ''}${isReady ? ' ready' : ''}${isGrand ? ' grand' : ''}${isJustClaimed ? ' claim-pop' : ''}">
          <span class="pcc-day">${isGrand ? 'DAY 7 · BONUS' : `DAY ${day}`}</span>
          <span class="pcc-icon" aria-hidden="true">${done ? UI_ICONS.check(isGrand ? 22 : 16) : isGrand ? UI_ICONS.crown(26) : UI_ICONS.shard(15)}</span>
          <strong class="pcc-val">+${rewardVal}</strong>
          <small class="pcc-unit">${unitLabel}</small>
          <span class="pcc-state">${stateLabel}</span>
        </div>`;
      };

      tabBodyHtml = `
        <div class="prof-tab-rewards">
          <div class="prof-rewards-banner">
            <div class="prb-left">
              <span class="eyebrow">BALANCE</span>
              <strong class="prof-cr-val lg">${balance.toLocaleString()} <small>CR</small></strong>
            </div>
            <div class="prb-mid">
              <strong class="${streakBroken ? 't-cr' : 't-am'}">${streakBroken ? 'STREAK RESET' : `${activeStreak} DAY STREAK`}</strong>
              <small>
                ${
                  daily.clockRollback
                    ? 'Paused — check device clock.'
                    : streakBroken
                      ? `Missed a day (prev. ${daily.streak}-day streak) — claim to start Day 1.`
                      : daily.canClaim
                        ? `Day ${nextClaimDay} reward is ready to collect.`
                        : 'Return tomorrow to keep your streak alive.'
                }
              </small>
            </div>
            <button
              type="button"
              class="arcade-play compact prof-claim-btn"
              data-prof-claim
              ${daily.canClaim ? '' : 'disabled'}
            >
              <span class="arcade-play-core">${daily.canClaim ? `CLAIM +${nextClaimTotal} CR` : 'CLAIMED TODAY'}</span>
            </button>
          </div>
          ${feedbackMsg ? `<div class="prof-feedback inline">${escapeHtml(feedbackMsg)}</div>` : ''}

          <div class="prof-cal-layout" aria-label="7-day login reward calendar">
            <div class="prof-cal-days">
              ${[1, 2, 3, 4, 5, 6].map((d) => renderDayCard(d, false)).join('')}
            </div>
            ${renderDayCard(7, true)}
          </div>
        </div>
      `;
    } else if (activeTab === 'achievements') {
      const progressCtx = {
        completedLevels: clearedLevels,
        totalLevels,
        threeStars: threeStarCount,
        classicWins: classic.victories,
        shards: profile.totalShards,
        stuns: profile.totalStuns,
        nearMisses: profile.totalNearMisses,
        maxStreak: save.progression.unlockedAchievementIds.includes('ach-streak-7') ? 7 : activeStreak,
      };

      tabBodyHtml = `
        <div class="prof-tab-achievements">
          <div class="prof-tab-subbar">
            <span>BADGE GALLERY</span>
            <strong class="t-em">${unlockedAchCount} / ${ACHIEVEMENTS.length} UNLOCKED</strong>
          </div>
          <div class="prof-badge-grid">
            ${ACHIEVEMENTS.map((ach) => {
              const unlocked = save.progression.unlockedAchievementIds.includes(ach.id);
              const prog = computeAchievementProgress(ach.id, progressCtx);
              const pct = prog ? Math.round((prog.current / Math.max(1, prog.target)) * 100) : (unlocked ? 100 : 0);
              return `
                <article class="prof-badge-card${unlocked ? ' unlocked' : ' locked'}">
                  <div class="pbc-head">
                    <span class="prof-ach-ico" aria-hidden="true">${getAchievementIconSvg(ach.id, unlocked, 20)}</span>
                    <div class="pbc-title">
                      <strong>${escapeHtml(ach.name)}</strong>
                      <span class="pbc-reward">${unlocked ? `${UI_ICONS.check(10)} ` : ''}+${ach.rewardChronons} CR</span>
                    </div>
                  </div>
                  <p class="pbc-desc">${escapeHtml(ach.description)}</p>
                  ${
                    prog
                      ? `<div class="pbc-prog">
                          <div class="pbc-track"><div class="pbc-fill" style="--xp-ratio:${Math.max(0, Math.min(1, pct / 100))}"></div></div>
                          <span class="pbc-num">${prog.label}</span>
                        </div>`
                      : ''
                  }
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      const filteredTxs = allTxs.filter((t) => {
        if (historyFilter === 'earned') return t.amount >= 0;
        if (historyFilter === 'spent') return t.amount < 0;
        return true;
      });

      const groups = new Map<string, ChrononTransaction[]>();
      for (const tx of filteredTxs) {
        const label = formatDateGroupLabel(tx.createdAtIso);
        const list = groups.get(label) ?? [];
        list.push(tx);
        groups.set(label, list);
      }

      const ledgerHtml =
        filteredTxs.length === 0
          ? `<div class="store-empty"><strong>No matching activity yet.</strong><span>${
              historyFilter === 'spent'
                ? 'Cosmetic purchases in the Store will appear here.'
                : 'Complete a stage or claim a daily reward to see your history.'
            }</span></div>`
          : Array.from(groups.entries())
              .map(
                ([dateLabel, rows]) => `
                <div class="prof-tx-group">
                  <div class="prof-tx-date">${escapeHtml(dateLabel)}</div>
                  ${rows
                    .map(
                      (t) => `
                        <div class="prof-tx-row ${t.amount >= 0 ? 'earned' : 'spent'}">
                          <span class="prof-tx-ico" aria-hidden="true">${getTxCategoryIcon(t.category)}</span>
                          <span class="prof-tx-reason">${escapeHtml(t.reason)}</span>
                          <strong class="${t.amount >= 0 ? 't-em' : 't-cr'}">${t.amount >= 0 ? '+' : ''}${t.amount} CR</strong>
                        </div>
                      `
                    )
                    .join('')}
                </div>
              `
              )
              .join('');

      tabBodyHtml = `
        <div class="prof-tab-history">
          <div class="prof-history-bar">
            <div class="prof-filter-pills" role="group" aria-label="Filter transactions">
              ${(['all', 'earned', 'spent'] as const)
                .map(
                  (f) => `<button type="button" class="prof-filter-pill${historyFilter === f ? ' active' : ''}" data-prof-tx-filter="${f}">${f.toUpperCase()}</button>`
                )
                .join('')}
            </div>
            <strong class="prof-history-count">${filteredTxs.length} ENTRIES</strong>
          </div>
          <div class="prof-tx-list lg">${ledgerHtml}</div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide prof-sheet prof-v3 prof-v4">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">PILOT DOSSIER</span>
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
        customizeOpen = false;
        feedbackMsg = '';
        justClaimedDay = null;
        draw();
      });
    });

    container.querySelector('[data-prof-customize-open]')?.addEventListener('click', () => {
      customizeOpen = true;
      feedbackMsg = '';
      draw();
    });

    container.querySelector('[data-prof-customize-close]')?.addEventListener('click', () => {
      customizeOpen = false;
      feedbackMsg = '';
      draw();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-prof-tx-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.profTxFilter as HistoryFilterId;
        if (!next || next === historyFilter) return;
        historyFilter = next;
        draw();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-prof-avatar-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.profAvatarOpt;
        if (!id || !setSelectedProfileAvatar(id)) return;
        const nextAvatar = getSelectedProfileAvatar();
        feedbackMsg = 'Avatar updated.';

        // Update picker selection in place (zero full modal re-render)
        container.querySelectorAll<HTMLButtonElement>('[data-prof-avatar-opt]').forEach((opt) => {
          const isActive = opt.dataset.profAvatarOpt === nextAvatar.id;
          opt.classList.toggle('active', isActive);
          opt.setAttribute('aria-checked', isActive ? 'true' : 'false');
        });

        // Update preview portrait in place
        const previewBox = container.querySelector<HTMLElement>('.prof-cust-preview .prof-avatar-box');
        if (previewBox) {
          previewBox.style.setProperty('--av-accent', nextAvatar.accent);
          previewBox.style.borderColor = `${nextAvatar.accent}cc`;
          previewBox.style.background = nextAvatar.bg;
          previewBox.innerHTML = nextAvatar.svg;
        }

        // Update feedback text without wiping the form or scroll state
        const controls = container.querySelector<HTMLElement>('.prof-cust-controls');
        if (controls) {
          let fb = controls.querySelector<HTMLElement>('.prof-feedback');
          if (!fb) {
            fb = document.createElement('div');
            fb.className = 'prof-feedback';
            controls.appendChild(fb);
          }
          fb.textContent = feedbackMsg;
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
        const mod = res.streak % REWARD_CONFIG.dailyLogin.streakDaysRequired;
        justClaimedDay = res.streak > 0 && mod === 0 ? 7 : mod;
        feedbackMsg =
          res.streakBonusChronons > 0
            ? `Claimed +${res.baseChronons + res.streakBonusChronons} CR (${res.baseChronons} + ${res.streakBonusChronons} bonus)!`
            : `Claimed +${res.baseChronons} CR (Day ${res.streak}).`;
        if (res.unlockedAchievementIds.length > 0) {
          const items = res.unlockedAchievementIds
            .map((achId) => buildAchievementCelebration(achId, `daily-ach-${res.dateKey}-${achId}`))
            .filter((item): item is CelebrationItem => item !== null);
          if (items.length > 0) progressionCelebrations.enqueue(items);
        }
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
