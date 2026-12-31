import { clearHighScores, loadHighScores, saveSettings } from '../game/state.ts';
import type { OtaStatusSnapshot } from '../game/ota.ts';
import type { LobbyDemoMode } from '../game/lobbyDemo.ts';
import type {
  AbilityId,
  GameScreen,
  GameSettings,
  HighScoreEntry,
  HudSnapshot,
} from '../game/types.ts';
import { ABILITY_ICONS, ANOMALY_ICONS, UI_ICONS, getAchievementIconSvg, getRankInsigniaSvg } from './icons.ts';
import { renderGuideMarkup, renderGuideSection, type GuideTabId } from './guide.ts';
import { showOnboardingOverlay } from './onboarding.ts';
import { renderCampaignMapInto } from './campaignMap.ts';
import { renderProfileScreenInto } from './profileScreen.ts';
import { renderStoreScreenInto } from './storeScreen.ts';
import { getActiveSeasonalEvents } from '../game/content/events.ts';
import {
  generateDailyChallenge,
  isDailyChallengeClaimed,
} from '../game/content/dailyChallenge.ts';
import {
  getAllCampaignLevelIds,
  getNextCampaignLevel,
  getTotalCampaignLevels,
} from '../game/content/campaign.ts';
import type { LevelConfig } from '../game/content/levels.ts';
import { loadCampaignSnapshot } from '../game/progression/campaign.ts';
import {
  getChrononBalance,
  getDailyLoginStatus,
  type AtomicRunRewardSummary,
} from '../game/progression/economy.ts';
import { getSelectedProfileAvatar } from '../game/content/avatars.ts';
import { computeRank, loadPlayerProfile } from '../game/progression/profile.ts';
import { loadUnifiedSave } from '../game/persistence/schema.ts';
import { ACHIEVEMENTS } from '../game/progression/rewardsConfig.ts';
import {
  exportProgressBackupConfirmed,
  importProgressBackup,
} from '../game/persistence/backup.ts';
import { getNativeUpdaterBridge } from '../game/hybridUpdate.ts';

export interface ScreensActions {
  onPlay: () => void;
  onStartLevel: (level: LevelConfig) => void;
  onStartClassic: () => void;
  onNextLevel: (nextLevel: LevelConfig) => void;
  getActiveLevel: () => LevelConfig;
  getLastRewardSummary: () => AtomicRunRewardSummary | null;
  onCosmeticsChanged: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onChooseAbility: (abilityId: AbilityId) => void;
  onChooseCursedAbility?: (cursedId: string) => void;
  onSettingsChange: (next: GameSettings) => void;
  onCustomizeControls: () => void;
  onOpenInGameSettings: () => void;
  isFullscreenSupported: boolean;
  isFullscreenActive: () => boolean;
  onToggleFullscreen: () => void;
  getSettings: () => GameSettings;
  getOtaStatus: () => OtaStatusSnapshot;
  onCheckOtaUpdate: () => void;
  getLobbyDemoState: () => { mode: LobbyDemoMode; hasSaved: boolean };
  onToggleLobbyDemoMode: () => void;
  onLobbyBackdropTap: (clientX: number, clientY: number) => void;
}

export interface ScreensView {
  hud: HTMLElement;
  overlay: HTMLElement;
  updateHud: (snapshot: HudSnapshot) => void;
  showScreen: (screen: GameScreen, snapshot: HudSnapshot) => void;
  openInGameSettings: () => void;
  syncLobbyDemoChip: (mode: LobbyDemoMode, hasSaved: boolean) => void;
  syncFullscreenState: (active: boolean) => void;
  syncOtaStatus: (status: OtaStatusSnapshot) => void;
  playLaunchExit: () => void;
}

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

function formatTime(sec: number): string {
  return sec.toFixed(1).padStart(4, '0');
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function buildStaggeredTitle(text: string): string {
  return text
    .split('')
    .map(
      (ch, i) =>
        `<span class="title-glyph" style="--g:${i}" data-char="${escapeHtml(ch)}">${escapeHtml(ch)}</span>`
    )
    .join('');
}

export function createScreens(actions: ScreensActions): ScreensView {
  // Borderless floating arcade telemetry HUD
  const hud = document.createElement('header');
  hud.className = 'hud hidden';
  hud.innerHTML = `
    <div class="hud-row">
      <div class="hud-rail hud-rail-left">
        <div class="hud-hp-block">
          <div class="hud-hp-meta" data-hp-meta>
            <span>HP</span>
            <strong data-hp-text>100</strong>
          </div>
          <div class="hp-track"><div class="hp-fill" data-hp-fill></div></div>
        </div>
        <div class="hud-timeline" data-timeline>T01/06</div>
      </div>

      <div class="hud-timer" data-timer>15.0</div>

      <div class="hud-rail hud-rail-right">
        <div class="hud-shards" aria-label="Collected Shards">
          <span class="shard-pip" data-pip="0"></span>
          <span class="shard-pip" data-pip="1"></span>
          <span class="shard-pip" data-pip="2"></span>
        </div>
        <div class="hud-actions">
          ${
            actions.isFullscreenSupported
              ? `<button class="hud-icon-btn" type="button" aria-label="Enter Fullscreen" data-hud-fullscreen>${UI_ICONS.fullscreenEnter(15)}</button>`
              : ''
          }
          <button class="hud-icon-btn" type="button" aria-label="Settings" data-hud-settings>${UI_ICONS.settings(15)}</button>
          <button class="hud-icon-btn hud-pause-btn" type="button" aria-label="Pause" data-pause>${UI_ICONS.pause(15)}</button>
        </div>
      </div>
    </div>
    <div class="hud-row hud-subrow">
      <div class="hud-badges">
        <span class="hud-badge anomaly hidden" data-anomaly></span>
        <span class="hud-badge combo hidden" data-combo></span>
        <span class="hud-badge passive hidden" data-passives></span>
        <span class="hud-echoes" data-echoes></span>
      </div>
      <div class="hud-score">SCORE <strong data-score>0</strong></div>
    </div>
  `;

  const hpMeta = hud.querySelector<HTMLElement>('[data-hp-meta]')!;
  const hpText = hud.querySelector<HTMLElement>('[data-hp-text]')!;
  const hpFill = hud.querySelector<HTMLElement>('[data-hp-fill]')!;
  const timelineEl = hud.querySelector<HTMLElement>('[data-timeline]')!;
  const timerEl = hud.querySelector<HTMLElement>('[data-timer]')!;
  const scoreEl = hud.querySelector<HTMLElement>('[data-score]')!;
  const echoesEl = hud.querySelector<HTMLElement>('[data-echoes]')!;
  const anomalyEl = hud.querySelector<HTMLElement>('[data-anomaly]')!;
  const comboEl = hud.querySelector<HTMLElement>('[data-combo]')!;
  const passivesEl = hud.querySelector<HTMLElement>('[data-passives]')!;
  const shardsContainer = hud.querySelector<HTMLElement>('.hud-shards')!;
  let pipEls = Array.from(shardsContainer.querySelectorAll<HTMLElement>('[data-pip]'));
  const hudFullscreenBtn = hud.querySelector<HTMLButtonElement>('[data-hud-fullscreen]');
  hud.querySelector<HTMLButtonElement>('[data-pause]')!.addEventListener('click', actions.onPause);
  hud.querySelector<HTMLButtonElement>('[data-hud-settings]')!.addEventListener('click', actions.onOpenInGameSettings);
  hudFullscreenBtn?.addEventListener('click', actions.onToggleFullscreen);

  const overlay = document.createElement('div');
  overlay.className = 'overlay lobby-mode';

  let currentModal: 'main' | 'campaign' | 'store' | 'collection' | 'profile' | 'howto' | 'scores' | 'settings' = 'main';
  let settingsOrigin: 'main' | 'paused' = 'main';
  let selectedLobbyMode: 'campaign' | 'classic' = 'campaign';
  let activeSettingsTab: 'audio' | 'graphics' | 'controls' | 'updates' = 'audio';
  let lastSnapshot: HudSnapshot | null = null;
  let lastAnomalyId = '';
  let replayChipEl: HTMLButtonElement | null = null;
  let lobbyFullscreenBtn: HTMLButtonElement | null = null;
  let otaVersionEl: HTMLElement | null = null;
  let otaStateEl: HTMLElement | null = null;
  let otaCheckBtn: HTMLButtonElement | null = null;
  let transitionTimer: number | null = null;
  let bootPlayed = false;

  const formatOtaVersion = (st: OtaStatusSnapshot): string => {
    const labelPart = st.updateLabel ? ` · ${st.updateLabel}` : '';
    if (!st.isNative) return `PARADOX v${st.appVersion}${labelPart}`;
    const nativePart = st.nativeVersionCode ? ` (Build ${st.nativeVersionCode})` : '';
    return `PARADOX v${st.appVersion}${nativePart}${labelPart}`;
  };

  const formatPlayerOtaMessage = (st: OtaStatusSnapshot): string => {
    const msg = st.message?.trim() ?? '';
    if (!msg || /pwa managed|bundled fallback|using bundled/i.test(msg)) {
      return st.kind === 'offline' ? 'Offline — playing local copy' : 'Up to date';
    }
    return msg;
  };

  const otaToneClass = (kind: OtaStatusSnapshot['kind']): string => {
    if (kind === 'up_to_date' || kind === 'ready_on_restart') return 'ok';
    if (kind === 'offline' || kind === 'incompatible' || kind === 'rolled_back') return 'warn';
    if (kind === 'signature_rejected' || kind === 'invalid_manifest' || kind === 'blocked' || kind === 'error') {
      return 'err';
    }
    return '';
  };

  const updateOtaStrip = (st: OtaStatusSnapshot) => {
    if (!otaVersionEl || !otaStateEl) return;
    otaVersionEl.textContent = formatOtaVersion(st);
    otaStateEl.textContent = formatPlayerOtaMessage(st);
    otaStateEl.className = `ota-state ${otaToneClass(st.kind)}`.trim();
    if (otaCheckBtn) {
      const busy = st.kind === 'checking' || st.kind === 'downloading';
      otaCheckBtn.disabled = busy;
      otaCheckBtn.textContent = busy ? '…' : 'CHECK';
    }
  };

  const updateFullscreenButtons = (active: boolean) => {
    const label = active ? 'Exit Fullscreen' : 'Enter Fullscreen';
    const icon = active ? UI_ICONS.fullscreenExit(15) : UI_ICONS.fullscreenEnter(15);
    if (hudFullscreenBtn) {
      hudFullscreenBtn.setAttribute('aria-label', label);
      hudFullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      hudFullscreenBtn.innerHTML = icon;
    }
    if (lobbyFullscreenBtn) {
      lobbyFullscreenBtn.setAttribute('aria-label', label);
      lobbyFullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      lobbyFullscreenBtn.innerHTML = `${icon}<span>${active ? 'EXIT FULL' : 'FULLSCREEN'}</span>`;
    }
  };

  const isMotionReduced = () =>
    actions.getSettings().reducedMotion ||
    Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  /** Smooth exit-then-enter swap so views never abruptly mount/unmount. */
  const swapView = (renderFn: () => void) => {
    if (transitionTimer !== null) {
      window.clearTimeout(transitionTimer);
      transitionTimer = null;
    }
    const existing = overlay.firstElementChild;
    if (!existing || isMotionReduced()) {
      overlay.classList.remove('view-exiting');
      renderFn();
      return;
    }
    overlay.classList.add('view-exiting');
    transitionTimer = window.setTimeout(() => {
      transitionTimer = null;
      overlay.classList.remove('view-exiting');
      renderFn();
    }, 150);
  };

  // Interactive background ripples anywhere in the void
  overlay.addEventListener('pointerdown', (e) => {
    if (!overlay.classList.contains('lobby-mode')) return;
    if (e.target === overlay || (e.target instanceof HTMLElement && e.target.dataset.tapPass === '1')) {
      actions.onLobbyBackdropTap(e.clientX, e.clientY);
    }
  });

  const updateReplayChip = (mode: LobbyDemoMode, hasSaved: boolean) => {
    if (!replayChipEl) return;
    replayChipEl.classList.toggle('hidden', !hasSaved);
    if (hasSaved) {
      replayChipEl.innerHTML = `${UI_ICONS.replay(13)}<span>${
        mode === 'replay' ? 'YOUR LAST RUN' : 'SHOWCASE'
      }</span>`;
    }
  };

  const renderMainMenu = () => {
    overlay.className = `overlay lobby-mode lobby-v2${bootPlayed ? '' : ' lobby-boot'}`;
    otaVersionEl = null;
    otaStateEl = null;
    otaCheckBtn = null;
    bootPlayed = true;
    const demoState = actions.getLobbyDemoState();
    const profile = loadPlayerProfile();
    const rank = computeRank(profile.xp);
    const balance = getChrononBalance();
    const dailyReady = getDailyLoginStatus().canClaim;
    const clearedTotal = loadCampaignSnapshot().completedLevelIds.filter((id) =>
      getAllCampaignLevelIds().includes(id)
    ).length;
    const totalLevels = getTotalCampaignLevels();
    const activeEv = getActiveSeasonalEvents()[0] ?? null;
    const daily = generateDailyChallenge();
    const dailyDone = isDailyChallengeClaimed(daily.dateKey);
    const avatar = getSelectedProfileAvatar();

    overlay.innerHTML = `
      <div class="lobby-artwork" aria-hidden="true"></div>
      <div class="lobby-v2-shell" data-tap-pass="1">
        <header class="lobby-topbar">
          <button class="lobby-id-chip" type="button" data-action="profile" aria-label="Open Player Profile">
            <span class="lobby-avatar-mini" style="border-color:${avatar.accent}88;background:${avatar.bg}">${avatar.svg}</span>
            <span class="lobby-id-meta">
              <strong>${escapeHtml(profile.username)}</strong>
              <small style="color:${rank.current.accent}">R${rank.current.index} · ${escapeHtml(rank.current.name)}</small>
            </span>
            <span class="lobby-id-xp">
              <span class="lobby-xp-bar"><span style="width:${Math.round(rank.progressRatio * 100)}%;background:${rank.current.accent}"></span></span>
            </span>
          </button>

          <div class="lobby-top-right">
            <button class="lobby-cr-pill" type="button" data-action="profile-pill" aria-label="Chronons Balance">
              <strong class="t-am">${balance.toLocaleString()} <small>CR</small></strong>
              ${dailyReady ? '<span class="lobby-dot-ping" title="Daily reward ready"></span>' : ''}
            </button>
            <button class="replay-toggle hidden" type="button" data-action="toggle-demo" aria-label="Switch background replay"></button>
            ${
              actions.isFullscreenSupported
                ? `<button class="fullscreen-btn" type="button" data-action="fullscreen" aria-label="${
                    actions.isFullscreenActive() ? 'Exit Fullscreen' : 'Enter Fullscreen'
                  }">${
                    actions.isFullscreenActive()
                      ? `${UI_ICONS.fullscreenExit(15)}<span>EXIT FULL</span>`
                      : `${UI_ICONS.fullscreenEnter(15)}<span>FULLSCREEN</span>`
                  }</button>`
                : ''
            }
          </div>
        </header>

        <main class="lobby-v2-main" data-tap-pass="1">
          <section class="lobby-hero-zone" data-tap-pass="1">
            <div class="brand-lockup">
              <h1 class="hero-wordmark" aria-label="PARADOX" data-text="PARADOX">
                ${buildStaggeredTitle('PARADOX')}
              </h1>
              <p class="hero-sub stagger-2">FIGHT YOUR PAST</p>
            </div>

            <div class="lobby-primary-actions stagger-3">
              <div class="lobby-mode-switch" role="radiogroup" aria-label="Game Mode">
                <button
                  class="lobby-mode-seg${selectedLobbyMode === 'campaign' ? ' active' : ''}"
                  type="button"
                  role="radio"
                  aria-checked="${selectedLobbyMode === 'campaign' ? 'true' : 'false'}"
                  data-lobby-mode="campaign"
                >
                  ${UI_ICONS.echo(14)}
                  <span class="lms-meta">
                    <strong>CAMPAIGN</strong>
                    <small>${clearedTotal}/${totalLevels} CLEARED</small>
                  </span>
                </button>
                <button
                  class="lobby-mode-seg${selectedLobbyMode === 'classic' ? ' active' : ''}"
                  type="button"
                  role="radio"
                  aria-checked="${selectedLobbyMode === 'classic' ? 'true' : 'false'}"
                  data-lobby-mode="classic"
                >
                  ${UI_ICONS.bolt(14)}
                  <span class="lms-meta">
                    <strong>CLASSIC</strong>
                    <small>6 TIMELINES</small>
                  </span>
                </button>
              </div>

              <button class="arcade-play lobby-play-hero" type="button" data-action="play">
                <span class="arcade-play-glow" aria-hidden="true"></span>
                <span class="arcade-play-core">
                  ${UI_ICONS.play(18)}
                  <span>PLAY</span>
                </span>
              </button>
            </div>
          </section>

          <aside class="lobby-side-zone stagger-4">
            <div class="lobby-live-panel">
              <div class="lobby-panel-kicker">OPTIONAL MODES</div>
              <button class="lobby-event-tile daily" type="button" data-action="daily-challenge" style="--mc-accent:#fbbf24">
                <div class="let-top">
                  <span class="let-tag">DAILY CHALLENGE</span>
                  <span class="let-reward">${dailyDone ? '✓ DONE' : `+${daily.rewardChronons} CR`}</span>
                </div>
                <strong>${escapeHtml(daily.title)}</strong>
                <small>${daily.levelConfig.timeline.totalTimelines}T · ${daily.levelConfig.timeline.shardsPerTimeline} shards · ${escapeHtml(daily.modifierLabel)}</small>
              </button>
              ${
                activeEv
                  ? `<button class="lobby-event-tile event" type="button" data-action="seasonal-event" style="--mc-accent:${activeEv.accent}">
                      <div class="let-top">
                        <span class="let-tag">LIMITED EVENT</span>
                        <span class="let-reward">EXCLUSIVE SKIN</span>
                      </div>
                      <strong>${escapeHtml(activeEv.name)}</strong>
                      <small>${activeEv.levelConfig.timeline.totalTimelines}T · ${escapeHtml(activeEv.featuredAnomalyId.replace('_', ' ').toUpperCase())} · Milestone CR</small>
                    </button>`
                  : ''
              }
            </div>

            <nav class="lobby-dock" aria-label="Secondary Navigation">
              <button class="lobby-dock-btn" type="button" data-action="store">
                ${UI_ICONS.play(14)}<span>STORE</span>
              </button>
              <button class="lobby-dock-btn" type="button" data-action="collection">
                ${UI_ICONS.shield(14)}<span>COLLECTION</span>
              </button>
              <button class="lobby-dock-btn" type="button" data-action="scores">
                ${UI_ICONS.scores(14)}<span>SCORES</span>
              </button>
            </nav>
          </aside>
        </main>

        <footer class="lobby-credit" data-tap-pass="1">
          <span class="lobby-credit-text">
            <span class="lobby-credit-heart" aria-hidden="true">♥</span>
            Made by <a href="https://github.com/raoParam" target="_blank" rel="noopener noreferrer">Param</a>
          </span>
        </footer>
      </div>
    `;

    replayChipEl = overlay.querySelector<HTMLButtonElement>('[data-action="toggle-demo"]');
    lobbyFullscreenBtn = overlay.querySelector<HTMLButtonElement>('[data-action="fullscreen"]');
    updateReplayChip(demoState.mode, demoState.hasSaved);
    updateFullscreenButtons(actions.isFullscreenActive());

    lobbyFullscreenBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      actions.onToggleFullscreen();
    });
    overlay.querySelectorAll<HTMLButtonElement>('[data-lobby-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.lobbyMode === 'classic' ? 'classic' : 'campaign';
        if (nextMode === selectedLobbyMode) return;
        selectedLobbyMode = nextMode;
        overlay.querySelectorAll<HTMLButtonElement>('[data-lobby-mode]').forEach((b) => {
          const active = b.dataset.lobbyMode === selectedLobbyMode;
          b.classList.toggle('active', active);
          b.setAttribute('aria-checked', active ? 'true' : 'false');
        });
      });
    });
    overlay.querySelector('[data-action="play"]')?.addEventListener('click', () => {
      if (selectedLobbyMode === 'classic') {
        actions.onStartClassic();
      } else {
        currentModal = 'campaign';
        swapView(renderCampaignMap);
      }
    });
    overlay.querySelector('[data-action="daily-challenge"]')?.addEventListener('click', () => {
      actions.onStartLevel(generateDailyChallenge().levelConfig);
    });
    overlay.querySelector('[data-action="seasonal-event"]')?.addEventListener('click', () => {
      const ev = getActiveSeasonalEvents()[0];
      if (ev) actions.onStartLevel(ev.levelConfig);
    });
    overlay.querySelector('[data-action="store"]')?.addEventListener('click', () => {
      currentModal = 'store';
      swapView(() => renderStore('store'));
    });
    overlay.querySelector('[data-action="collection"]')?.addEventListener('click', () => {
      currentModal = 'collection';
      swapView(() => renderStore('collection'));
    });
    overlay.querySelector('[data-action="profile"]')?.addEventListener('click', () => {
      currentModal = 'profile';
      swapView(renderProfile);
    });
    overlay.querySelector('[data-action="profile-pill"]')?.addEventListener('click', () => {
      currentModal = 'profile';
      swapView(renderProfile);
    });
    overlay.querySelector('[data-action="scores"]')?.addEventListener('click', () => {
      currentModal = 'scores';
      swapView(renderHighScores);
    });
    replayChipEl?.addEventListener('click', () => {
      if (actions.getLobbyDemoState().hasSaved) {
        actions.onToggleLobbyDemoMode();
      }
    });
  };

  const renderStore = (mode: 'store' | 'collection') => {
    overlay.className = 'overlay modal-mode';
    replayChipEl = null;
    renderStoreScreenInto(overlay, mode, {
      onBack: () => {
        currentModal = 'main';
        swapView(renderMainMenu);
      },
      onCosmeticsChanged: () => actions.onCosmeticsChanged(),
    });
  };

  const renderProfile = () => {
    overlay.className = 'overlay modal-mode';
    replayChipEl = null;
    renderProfileScreenInto(overlay, {
      onBack: () => {
        currentModal = 'main';
        swapView(renderMainMenu);
      },
      onOpenGuide: () => {
        currentModal = 'howto';
        swapView(renderHowTo);
      },
      onOpenSettings: () => {
        settingsOrigin = 'main';
        currentModal = 'settings';
        swapView(renderSettings);
      },
    });
  };

  const renderCampaignMap = (selectedLevelId?: string) => {
    overlay.className = 'overlay world-mode';
    replayChipEl = null;
    renderCampaignMapInto(overlay, selectedLevelId, {
      onBack: () => {
        currentModal = 'main';
        swapView(renderMainMenu);
      },
      onStartLevel: (level) => {
        currentModal = 'main';
        actions.onStartLevel(level);
      },
      onStartClassic: () => {
        currentModal = 'main';
        actions.onStartClassic();
      },
    });
  };

  let activeGuideTab: GuideTabId = 'basics';

  const renderHowTo = () => {
    overlay.className = 'overlay modal-mode guide-mode';
    replayChipEl = null;
    otaVersionEl = null;
    otaStateEl = null;
    otaCheckBtn = null;
    overlay.innerHTML = renderGuideMarkup(activeGuideTab);

    const scrollPanel = overlay.querySelector<HTMLElement>('[data-guide-scroll]');
    const tabButtons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('[data-guide-tab]'));
    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.guideTab as GuideTabId;
        if (!nextTab || nextTab === activeGuideTab) return;
        activeGuideTab = nextTab;
        for (const t of tabButtons) {
          const selected = t.dataset.guideTab === nextTab;
          t.classList.toggle('active', selected);
          t.setAttribute('aria-selected', selected ? 'true' : 'false');
        }
        if (scrollPanel) {
          scrollPanel.innerHTML = renderGuideSection(nextTab);
          scrollPanel.scrollTop = 0;
        }
      });
    });

    overlay.querySelector('[data-guide-replay-intro]')?.addEventListener('click', () => {
      showOnboardingOverlay({
        onStartCampaign: () => {
          currentModal = 'campaign';
          swapView(() => renderCampaignMap());
        },
      });
    });

    overlay.querySelectorAll('[data-action="back"]').forEach((el) =>
      el.addEventListener('click', () => {
        currentModal = 'main';
        swapView(renderMainMenu);
      })
    );
  };

  const renderHighScores = () => {
    overlay.className = 'overlay modal-mode';
    replayChipEl = null;
    const scores: HighScoreEntry[] = loadHighScores();
    const listHtml =
      scores.length === 0
        ? `<p class="blade-note">No runs archived yet. Enter the arena to record your first timeline.</p>`
        : scores
            .map(
              (entry, idx) => `
          <div class="ledger-row" style="--i:${idx}">
            <span class="ledger-rank">0${idx + 1}</span>
            <div class="ledger-meta">
              <strong>${entry.score} <small>PTS</small></strong>
              <span>${entry.levelName ? `${escapeHtml(entry.levelName.toUpperCase())} · ` : ''}T${entry.timelinesSurvived}/${entry.totalTimelines ?? 6} · ${entry.totalTimeSec.toFixed(1)}s · ${entry.shardsCollected} shards · ${escapeHtml(formatDate(entry.dateIso))}</span>
            </div>
            <span class="ledger-state ${entry.victory ? 'win' : ''}">${entry.victory ? 'WIN' : 'LOST'}</span>
          </div>`
            )
            .join('');

    overlay.innerHTML = `
      <div class="blade panel-enter">
        <div class="blade-head">
          <div>
            <span class="blade-kicker">ARCHIVE // LOCAL</span>
            <h2>HIGH SCORES</h2>
          </div>
          <button class="icon-close" type="button" data-action="back" aria-label="Back">${UI_ICONS.back(18)}</button>
        </div>
        <div class="ledger-list">${listHtml}</div>
        <div class="blade-actions-row">
          <button class="blade-cta danger" type="button" data-action="clear" ${scores.length === 0 ? 'disabled' : ''}>CLEAR</button>
          <button class="blade-cta" type="button" data-action="back">BACK</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="clear"]')?.addEventListener('click', () => {
      clearHighScores();
      swapView(renderHighScores);
    });
    overlay.querySelectorAll('[data-action="back"]').forEach((el) =>
      el.addEventListener('click', () => {
        currentModal = 'main';
        swapView(renderMainMenu);
      })
    );
  };

  const renderSettings = () => {
    overlay.className = 'overlay modal-mode';
    replayChipEl = null;
    lobbyFullscreenBtn = null;
    const inGame = settingsOrigin === 'paused' && lastSnapshot !== null;

    const sections: Readonly<Array<{ id: 'audio' | 'graphics' | 'controls' | 'updates'; label: string; icon: string }>> = [
      { id: 'audio', label: 'AUDIO', icon: UI_ICONS.audio(14) },
      { id: 'graphics', label: 'GRAPHICS', icon: UI_ICONS.graphics(14) },
      { id: 'controls', label: 'CONTROLS', icon: UI_ICONS.controls(14) },
      { id: 'updates', label: 'UPDATES', icon: UI_ICONS.updates(14) },
    ];

    const renderSwitch = (id: string, checked: boolean) => `
      <span class="px-switch">
        <input id="${id}" class="toggle px-switch-input" type="checkbox" ${checked ? 'checked' : ''} />
        <span class="px-switch-track" aria-hidden="true"><span class="px-switch-thumb"></span></span>
      </span>
    `;

    const buildPanelHtml = (tab: 'audio' | 'graphics' | 'controls' | 'updates'): string => {
      const s = actions.getSettings();
      const otaStatus = actions.getOtaStatus();
      if (tab === 'audio') {
        return `
          <div class="set-panel-head">
            <h3>${UI_ICONS.audio(15)}<span>AUDIO &amp; HAPTICS</span></h3>
            <p>Sound effects, master volume, and touch feedback.</p>
          </div>
          <div class="pref-list">
            <div class="pref-row">
              <label for="opt-sound">Sound Effects<small>In-game cues and impacts</small></label>
              ${renderSwitch('opt-sound', s.soundEnabled)}
            </div>
            <div class="pref-row">
              <label for="opt-vol">Master Volume<small class="pref-vol-val">${Math.round(s.volume * 100)}%</small></label>
              <input id="opt-vol" class="px-range" type="range" min="0" max="1" step="0.05" value="${s.volume}" />
            </div>
            <div class="pref-row">
              <label for="opt-vibe">Vibration<small>Subtle haptics on supported devices</small></label>
              ${renderSwitch('opt-vibe', s.vibrationEnabled)}
            </div>
          </div>
        `;
      }
      if (tab === 'graphics') {
        return `
          <div class="set-panel-head">
            <h3>${UI_ICONS.graphics(15)}<span>GRAPHICS</span></h3>
            <p>Visual clarity, comfort, and device performance.</p>
          </div>
          <div class="pref-list">
            <div class="pref-row">
              <label for="opt-shake">Screen Shake<small>Impact punch during collisions</small></label>
              ${renderSwitch('opt-shake', s.screenShake)}
            </div>
            <div class="pref-row">
              <label for="opt-reduced">Reduced Motion<small>Calmer transitions and fewer flashes</small></label>
              ${renderSwitch('opt-reduced', s.reducedMotion)}
            </div>
            <div class="pref-row">
              <label for="opt-lowfx">Low Effects<small>Smoother frame rate on older devices</small></label>
              ${renderSwitch('opt-lowfx', s.lowEffects)}
            </div>
          </div>
        `;
      }
      if (tab === 'controls') {
        return `
          <div class="set-panel-head">
            <h3>${UI_ICONS.controls(15)}<span>CONTROLS</span></h3>
            <p>Tune button placement for your hands.</p>
          </div>
          <div class="pref-list">
            <div class="pref-row">
              <label for="opt-left">Left-Handed Layout<small>Swap joystick and action buttons</small></label>
              ${renderSwitch('opt-left', s.leftHandedControls)}
            </div>
            <div class="pref-row">
              <label>Customize Touch Controls<small>Drag, resize, and adjust button opacity</small></label>
              <button class="pref-action-btn" type="button" data-action="customize-controls">
                ${UI_ICONS.sliders(13)}<span>EDIT</span>
              </button>
            </div>
          </div>
        `;
      }
      return `
        <div class="set-panel-head">
          <h3>${UI_ICONS.updates(15)}<span>UPDATES</span></h3>
          <p>Current game version, update status, and save backup.</p>
        </div>
        <div class="ota-strip set-ota-card" data-ota-strip>
          <div class="ota-meta">
            <span class="ota-version" data-ota-version></span>
            <span class="ota-state" data-ota-state></span>
          </div>
          ${otaStatus.isNative ? `<button class="ota-check-btn" type="button" data-action="ota-check">CHECK</button>` : ''}
        </div>
        <div class="set-backup-card">
          <div class="set-backup-meta">
            <strong>SAVE BACKUP</strong>
            <small data-backup-status>Keep a copy of your progress before reinstalling.</small>
          </div>
          <div class="set-backup-actions">
            <button class="pref-action-btn" type="button" data-action="backup-export">EXPORT</button>
            <button class="pref-action-btn" type="button" data-action="backup-import">IMPORT</button>
            <button class="pref-action-btn" type="button" data-action="backup-paste-toggle">PASTE</button>
            <input type="file" accept="application/json,.json" hidden data-backup-file />
          </div>
        </div>
        <div class="set-backup-drawer hidden" data-backup-drawer>
          <textarea class="set-backup-textarea" rows="4" spellcheck="false" placeholder="Paste PARADOX backup JSON here, or export to copy it." data-backup-textarea></textarea>
          <div class="set-backup-drawer-actions">
            <button class="pref-action-btn" type="button" data-action="backup-copy-text">COPY</button>
            <button class="pref-action-btn" type="button" data-action="backup-restore-text">RESTORE</button>
            <button class="pref-action-btn" type="button" data-action="backup-drawer-close">CLOSE</button>
          </div>
        </div>
        <p class="set-updates-note">Updates install cleanly in the background and apply the next time you open the game.</p>
      `;
    };

    // Mount the fixed landscape shell ONCE; tab switches replace only [data-set-content].
    overlay.innerHTML = `
      <div class="modal-sheet modal-sheet-wide set-sheet panel-enter">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">${inGame ? `PAUSED · T0${lastSnapshot!.timeline}` : 'PREFERENCES'}</span>
            <h2 class="sheet-title">SETTINGS</h2>
          </div>
          <div class="cmp-head-actions">
            <button class="sheet-close" type="button" data-action="back">${UI_ICONS.back(13)}<span>${inGame ? 'PAUSE MENU' : 'LOBBY'}</span></button>
          </div>
        </div>

        <div class="set-body">
          <nav class="set-rail" role="tablist" aria-label="Settings Sections">
            ${sections
              .map(
                (sec) => `<button
                  type="button"
                  role="tab"
                  aria-selected="${activeSettingsTab === sec.id ? 'true' : 'false'}"
                  class="set-rail-btn${activeSettingsTab === sec.id ? ' active' : ''}"
                  data-set-tab="${sec.id}"
                >${sec.icon}<span>${sec.label}</span></button>`
              )
              .join('')}
          </nav>

          <div class="set-content" data-set-content role="tabpanel">
            <div class="set-panel-inner" data-set-inner></div>
          </div>
        </div>

        <div class="set-footer">
          <button class="blade-cta primary" type="button" data-action="${inGame ? 'resume-from-settings' : 'back'}">${inGame ? 'RESUME' : 'DONE'}</button>
        </div>
      </div>
    `;

    const contentEl = overlay.querySelector<HTMLElement>('[data-set-content]')!;
    const railButtons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('[data-set-tab]'));

    const commit = (patch: Partial<GameSettings>) => {
      const next = { ...actions.getSettings(), ...patch };
      saveSettings(next);
      actions.onSettingsChange(next);
    };

    const bindPanelControls = (panelRoot: HTMLElement) => {
      const otaStatus = actions.getOtaStatus();
      otaVersionEl = null;
      otaStateEl = null;
      otaCheckBtn = null;

      if (activeSettingsTab === 'audio') {
        const volLabel = panelRoot.querySelector('label[for="opt-vol"] small');
        panelRoot.querySelector<HTMLInputElement>('#opt-sound')?.addEventListener('change', (e) => {
          commit({ soundEnabled: (e.target as HTMLInputElement).checked });
        });
        panelRoot.querySelector<HTMLInputElement>('#opt-vol')?.addEventListener('input', (e) => {
          const val = Number((e.target as HTMLInputElement).value);
          if (volLabel) volLabel.textContent = `${Math.round(val * 100)}%`;
          commit({ volume: val });
        });
        panelRoot.querySelector<HTMLInputElement>('#opt-vibe')?.addEventListener('change', (e) => {
          commit({ vibrationEnabled: (e.target as HTMLInputElement).checked });
        });
      } else if (activeSettingsTab === 'graphics') {
        panelRoot.querySelector<HTMLInputElement>('#opt-shake')?.addEventListener('change', (e) => {
          commit({ screenShake: (e.target as HTMLInputElement).checked });
        });
        panelRoot.querySelector<HTMLInputElement>('#opt-reduced')?.addEventListener('change', (e) => {
          commit({ reducedMotion: (e.target as HTMLInputElement).checked });
        });
        panelRoot.querySelector<HTMLInputElement>('#opt-lowfx')?.addEventListener('change', (e) => {
          commit({ lowEffects: (e.target as HTMLInputElement).checked });
        });
      } else if (activeSettingsTab === 'controls') {
        panelRoot.querySelector<HTMLInputElement>('#opt-left')?.addEventListener('change', (e) => {
          commit({ leftHandedControls: (e.target as HTMLInputElement).checked });
        });
        panelRoot.querySelector('[data-action="customize-controls"]')?.addEventListener('click', () => {
          actions.onCustomizeControls();
        });
      } else {
        otaVersionEl = panelRoot.querySelector<HTMLElement>('[data-ota-version]');
        otaStateEl = panelRoot.querySelector<HTMLElement>('[data-ota-state]');
        otaCheckBtn = panelRoot.querySelector<HTMLButtonElement>('[data-action="ota-check"]');
        updateOtaStrip(otaStatus);
        otaCheckBtn?.addEventListener('click', () => {
          actions.onCheckOtaUpdate();
        });

        const backupStatusEl = panelRoot.querySelector<HTMLElement>('[data-backup-status]');
        const backupFileInput = panelRoot.querySelector<HTMLInputElement>('[data-backup-file]');
        const backupDrawer = panelRoot.querySelector<HTMLElement>('[data-backup-drawer]');
        const backupTextarea = panelRoot.querySelector<HTMLTextAreaElement>('[data-backup-textarea]');

        const applyImportedJson = (text: string) => {
          const res = importProgressBackup(text);
          if (backupStatusEl) {
            backupStatusEl.textContent = res.ok
              ? 'Progress restored and settings refreshed!'
              : res.message;
          }
          if (res.ok) {
            saveSettings(res.save.settings);
            actions.onSettingsChange(res.save.settings);
            actions.onCosmeticsChanged();
            backupDrawer?.classList.add('hidden');
          }
        };

        panelRoot.querySelector('[data-action="backup-export"]')?.addEventListener('click', () => {
          void exportProgressBackupConfirmed({
            isNative: otaStatus.isNative,
            nativeWriter: getNativeUpdaterBridge(),
          }).then((res) => {
            if (backupStatusEl) {
              backupStatusEl.textContent = res.ok ? res.detail : res.message;
            }
            if (!res.ok && res.backupJson && backupDrawer && backupTextarea) {
              backupTextarea.value = res.backupJson;
              backupDrawer.classList.remove('hidden');
              backupTextarea.select();
            }
          });
        });
        panelRoot.querySelector('[data-action="backup-paste-toggle"]')?.addEventListener('click', () => {
          backupDrawer?.classList.toggle('hidden');
          if (backupDrawer && !backupDrawer.classList.contains('hidden')) {
            backupTextarea?.focus();
          }
        });
        panelRoot.querySelector('[data-action="backup-drawer-close"]')?.addEventListener('click', () => {
          backupDrawer?.classList.add('hidden');
        });
        panelRoot.querySelector('[data-action="backup-copy-text"]')?.addEventListener('click', () => {
          if (!backupTextarea || !backupTextarea.value.trim()) {
            if (backupStatusEl) backupStatusEl.textContent = 'Nothing to copy — tap EXPORT first.';
            return;
          }
          backupTextarea.select();
          if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
            void navigator.clipboard.writeText(backupTextarea.value).then(
              () => { if (backupStatusEl) backupStatusEl.textContent = 'Backup copied to clipboard.'; },
              () => { if (backupStatusEl) backupStatusEl.textContent = 'Text selected — copy manually with your device menu.'; }
            );
          } else {
            if (backupStatusEl) backupStatusEl.textContent = 'Text selected — copy manually with your device menu.';
          }
        });
        panelRoot.querySelector('[data-action="backup-restore-text"]')?.addEventListener('click', () => {
          const text = backupTextarea?.value?.trim() ?? '';
          if (!text) {
            if (backupStatusEl) backupStatusEl.textContent = 'Paste backup JSON into the box first.';
            return;
          }
          applyImportedJson(text);
        });
        panelRoot.querySelector('[data-action="backup-import"]')?.addEventListener('click', () => {
          backupFileInput?.click();
        });
        backupFileInput?.addEventListener('change', () => {
          const file = backupFileInput.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const text = typeof reader.result === 'string' ? reader.result : '';
            applyImportedJson(text);
          };
          reader.onerror = () => {
            if (backupStatusEl) {
              backupStatusEl.textContent = 'Could not read the selected backup file.';
            }
          };
          reader.readAsText(file);
          backupFileInput.value = '';
        });
      }
    };

    const swapPanel = (animate: boolean) => {
      railButtons.forEach((b) => {
        const active = b.dataset.setTab === activeSettingsTab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      const inner = document.createElement('div');
      inner.className = animate && !isMotionReduced() ? 'set-panel-inner set-panel-enter' : 'set-panel-inner';
      inner.innerHTML = buildPanelHtml(activeSettingsTab);
      contentEl.innerHTML = '';
      contentEl.appendChild(inner);
      contentEl.scrollTop = 0;
      bindPanelControls(inner);
    };

    swapPanel(false);

    railButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.setTab as 'audio' | 'graphics' | 'controls' | 'updates';
        if (!next || next === activeSettingsTab) return;
        activeSettingsTab = next;
        swapPanel(true);
      });
    });

    overlay.querySelector('[data-action="resume-from-settings"]')?.addEventListener('click', () => {
      settingsOrigin = 'main';
      actions.onResume();
    });
    overlay.querySelectorAll('[data-action="back"]').forEach((el) =>
      el.addEventListener('click', () => {
        if (settingsOrigin === 'paused' && lastSnapshot) {
          settingsOrigin = 'main';
          swapView(() => renderPause(lastSnapshot!));
        } else {
          currentModal = 'main';
          swapView(renderMainMenu);
        }
      })
    );
  };

  const renderAbilityChoice = (snap: HudSnapshot) => {
    overlay.className = 'overlay modal-mode draft-mode';
    replayChipEl = null;
    const cardsHtml = snap.abilityChoices
      .map(
        (card, i) => `
      <button
        class="draft-card"
        type="button"
        data-ability="${escapeHtml(card.id)}"
        style="--card-accent: ${escapeHtml(card.accent)}; --d:${i}"
      >
        <div class="draft-top">
          <span class="draft-icon">${ABILITY_ICONS[card.id](28)}</span>
          <span class="draft-tag">${escapeHtml(card.tag)}</span>
        </div>
        <div class="draft-name">${escapeHtml(card.name)}</div>
        <p class="draft-desc">${escapeHtml(card.description)}</p>
        <div class="draft-foot">
          <span class="draft-tradeoff">${escapeHtml(card.tradeoff)}</span>
          <span class="draft-key">${i + 1}</span>
        </div>
      </button>`
      )
      .join('');

    const cursedHtml = (snap.cursedChoices ?? [])
      .map(
        (c, i) => `
      <button
        class="draft-card cursed-card"
        type="button"
        data-cursed="${escapeHtml(c.id)}"
        style="--card-accent: ${escapeHtml(c.accent)}; --d:${snap.abilityChoices.length + i}"
      >
        <div class="draft-top">
          <span class="draft-tag">CURSED · ${escapeHtml(c.kind.toUpperCase())}</span>
        </div>
        <div class="draft-name">${escapeHtml(c.name)}</div>
        <p class="draft-desc">${escapeHtml(c.effectText)}</p>
        <div class="draft-foot">
          <span class="draft-tradeoff">${escapeHtml(c.drawbackText)}</span>
        </div>
      </button>`
      )
      .join('');

    const slotNote = snap.activeAbilityName
      ? `Active slot: <strong>${escapeHtml(snap.activeAbilityName)}</strong> · picking another ACTIVE replaces it`
      : `Select an upgrade before Timeline 0${snap.timeline + 1}`;

    overlay.innerHTML = `
      <div class="draft-stage panel-enter">
        <div class="draft-header">
          <span class="blade-kicker">TIMELINE 0${snap.timeline} CLEARED</span>
          <h2>CHOOSE ABILITY</h2>
          <p class="blade-note">${slotNote}</p>
        </div>
        <div class="draft-grid">${cardsHtml}${cursedHtml}</div>
      </div>
    `;

    overlay.querySelectorAll<HTMLButtonElement>('[data-ability]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ability as AbilityId;
        if (!id) return;
        btn.classList.add('selected');
        const delay = isMotionReduced() ? 20 : 170;
        window.setTimeout(() => actions.onChooseAbility(id), delay);
      });
    });
    overlay.querySelectorAll<HTMLButtonElement>('[data-cursed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cursed;
        if (!id) return;
        btn.classList.add('selected');
        const delay = isMotionReduced() ? 20 : 170;
        window.setTimeout(() => actions.onChooseCursedAbility?.(id), delay);
      });
    });
  };

  const renderPause = (snap: HudSnapshot) => {
    overlay.className = 'overlay modal-mode';
    replayChipEl = null;
    overlay.innerHTML = `
      <div class="blade compact-blade panel-enter">
        <div class="blade-head">
          <div>
            <span class="blade-kicker">T0${snap.timeline} // ${formatTime(snap.timeRemainingSec)}S REMAINING</span>
            <h2>PAUSED</h2>
          </div>
        </div>
        <div class="blade-stack">
          <button class="arcade-play compact" type="button" data-action="resume">
            <span class="arcade-play-glow" aria-hidden="true"></span>
            <span class="arcade-play-core">${UI_ICONS.play(14)}<span>RESUME</span></span>
          </button>
          <button class="blade-cta" type="button" data-action="settings">${UI_ICONS.settings(15)}<span>SETTINGS</span></button>
          <button class="blade-cta" type="button" data-action="restart">${UI_ICONS.restart(15)}<span>RESTART</span></button>
          <button class="blade-cta subtle" type="button" data-action="menu">MAIN MENU</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="resume"]')?.addEventListener('click', actions.onResume);
    overlay.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
      settingsOrigin = 'paused';
      swapView(renderSettings);
    });
    overlay.querySelector('[data-action="restart"]')?.addEventListener('click', actions.onRestart);
    overlay.querySelector('[data-action="menu"]')?.addEventListener('click', actions.onMenu);
  };

  const renderEndScreen = (victory: boolean, snap: HudSnapshot) => {
    overlay.className = `overlay modal-mode end-mode ${victory ? 'end-win' : 'end-loss'}`;
    replayChipEl = null;
    const st = snap.stats;
    const activeLvl = actions.getActiveLevel();
    const nextLvl = victory && activeLvl.isCampaign ? getNextCampaignLevel(activeLvl.id) : null;
    const reward = actions.getLastRewardSummary();

    const save = loadUnifiedSave();
    const profile = loadPlayerProfile();
    const rank = computeRank(profile.xp);
    const levelBest = activeLvl.isCampaign
      ? (save.progression.levelRecords[activeLvl.id]?.bestScore ?? 0)
      : activeLvl.chapterId === 'daily-challenge'
        ? (save.progression.dailyRecords[activeLvl.id]?.bestScore ?? 0)
        : activeLvl.chapterId === 'seasonal-events'
          ? (save.progression.eventRecords[activeLvl.id]?.bestScore ?? 0)
          : save.progression.classicRecord.bestScore;
    const bestScore = Math.max(st.score, levelBest);
    const isNewBest = Boolean(st.newHighScore || reward?.isNewBestScore);

    const chMatch = activeLvl.chapterId?.match(/(\d+)/);
    const modeTag = activeLvl.isCampaign
      ? `CAMPAIGN${chMatch ? ` · CH ${chMatch[1].padStart(2, '0')}` : ''}`
      : activeLvl.chapterId === 'daily-challenge' || activeLvl.id.startsWith('daily-')
        ? 'DAILY CHALLENGE'
        : activeLvl.chapterId === 'seasonal-events' || activeLvl.id.startsWith('event-')
          ? 'SEASONAL EVENT'
          : 'CLASSIC MODE';

    const reasonText = victory
      ? `All ${snap.totalTimelines} timeline${snap.totalTimelines === 1 ? '' : 's'} cleared — echo loop stabilized.`
      : st.endReason === 'missed_shards'
        ? `${st.shardsCollectedInTimeline}/${snap.shardsRequired} shards secured — close run, go again.`
        : `Hull breached on timeline ${snap.timeline}/${snap.totalTimelines} — dodge echoes and retry.`;

    const starsHtml =
      activeLvl.isCampaign
        ? `<div class="mr-stars" aria-label="${victory ? (reward?.starsEarned ?? 0) : 0} of 3 stars">
            ${Array.from({ length: 3 }, (_, i) => {
              const earned = victory && reward ? i < reward.starsEarned : false;
              return `<span class="mr-star${earned ? ' on' : ''}" style="--si:${i}">${UI_ICONS.star(victory ? 26 : 20)}</span>`;
            }).join('')}
          </div>`
        : '';

    const unlockedAchs = (reward?.unlockedAchievementIds ?? [])
      .map((id) => ACHIEVEMENTS.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a));

    const extraRewardCount = reward ? Math.max(0, reward.lineItems.length - 4) : 0;
    const rewardChipsHtml =
      reward && reward.lineItems.length > 0
        ? `<div class="mr-rw-chips">
            ${reward.lineItems
              .slice(0, 4)
              .map(
                (item, idx) =>
                  `<span class="mr-rw-chip" style="--ri:${idx}">${escapeHtml(item.label)} <strong>+${item.amount}</strong></span>`
              )
              .join('')}
            ${extraRewardCount > 0 ? `<span class="mr-rw-chip more">+${extraRewardCount} more</span>` : ''}
          </div>`
        : '';

    const extraAchCount = Math.max(0, unlockedAchs.length - 2);
    const achHtml =
      unlockedAchs.length > 0
        ? `<div class="mr-ach-strip" aria-label="Achievements unlocked">
            ${unlockedAchs
              .slice(0, 2)
              .map(
                (ach) => `
                <div class="mr-ach-pill">
                  <span class="mr-ach-ico" aria-hidden="true">${getAchievementIconSvg(ach.id, true, 16)}</span>
                  <span>${escapeHtml(ach.name)}</span>
                  <strong>+${ach.rewardChronons} CR</strong>
                </div>`
              )
              .join('')}
            ${extraAchCount > 0 ? `<span class="mr-ach-pill more">+${extraAchCount} more</span>` : ''}
          </div>`
        : '';

    overlay.innerHTML = `
      <div class="mr-stage ${victory ? 'is-win' : 'is-loss'} panel-enter" role="dialog" aria-modal="true" aria-label="${victory ? 'Mission Victory' : 'Mission Defeat'}">
        <div class="mr-accent-bar" aria-hidden="true"></div>
        <div class="mr-grid">
          <div class="mr-hero">
            <span class="mr-mode-tag">${escapeHtml(modeTag)}${activeLvl.name && !modeTag.startsWith(activeLvl.name.toUpperCase()) ? ` · ${escapeHtml(activeLvl.name.toUpperCase())}` : ''}</span>
            <h2 class="mr-title">${victory ? 'VICTORY' : 'DEFEAT'}</h2>
            ${starsHtml}
            <div class="mr-score-wrap">
              <div class="mr-score-main">
                <strong class="mr-score-val">${st.score.toLocaleString()}</strong>
                <span class="mr-score-lbl">SCORE</span>
              </div>
              ${
                isNewBest
                  ? `<span class="mr-pb-pill is-new">${UI_ICONS.crown(12)} NEW BEST</span>`
                  : bestScore > 0
                    ? `<span class="mr-pb-pill">BEST ${bestScore.toLocaleString()}</span>`
                    : ''
              }
            </div>
            <p class="mr-reason">${escapeHtml(reasonText)}</p>
          </div>

          <div class="mr-intel">
            <div class="mr-stats-strip">
              <div class="mr-stat"><span>TIMELINES</span><strong>${st.timelinesSurvived}/${snap.totalTimelines}</strong></div>
              <div class="mr-stat"><span>SHARDS</span><strong>${st.shardsCollectedTotal}</strong></div>
              <div class="mr-stat"><span>HP LEFT</span><strong class="${st.hpRemaining > 0 ? 't-em' : 't-cr'}">${st.hpRemaining}</strong></div>
              <div class="mr-stat"><span>NEAR MISS</span><strong>${st.nearMisses}</strong></div>
              <div class="mr-stat"><span>MAX COMBO</span><strong class="t-am">x${Math.max(1, st.maxCombo)}</strong></div>
              <div class="mr-stat"><span>STUNS</span><strong>${st.clonesDisabled}</strong></div>
            </div>

            ${
              reward
                ? `<div class="mr-prog-block">
                    <div class="mr-rw-head">
                      <span class="mr-rw-lbl">MISSION REWARDS</span>
                      <strong class="mr-rw-total">${reward.totalChrononsAwarded > 0 ? `+${reward.totalChrononsAwarded.toLocaleString()} CR` : '0 CR'} <small>· ${reward.newBalance.toLocaleString()} CR</small></strong>
                    </div>
                    ${rewardChipsHtml}
                    <div class="mr-xp-row">
                      <span class="mr-rank-badge" style="color:${rank.current.accent}">
                        ${getRankInsigniaSvg(rank.current.index, rank.current.accent, 20)}
                        <span>RANK ${rank.current.index} · ${escapeHtml(rank.current.name)}</span>
                      </span>
                      <strong class="mr-xp-gain">+${reward.xpGained} XP</strong>
                    </div>
                    <div class="mr-xp-track" role="progressbar" aria-valuenow="${Math.round(rank.progressRatio * 100)}" aria-valuemin="0" aria-valuemax="100">
                      <div class="mr-xp-fill" style="--xp-ratio:${Math.max(0.03, rank.progressRatio)};background:${rank.current.accent}"></div>
                    </div>
                  </div>`
                : ''
            }

            ${achHtml}
          </div>
        </div>

        <div class="mr-actions">
          ${
            nextLvl
              ? `<button class="arcade-play compact mr-btn-primary" type="button" data-action="next-level">
                  <span class="arcade-play-glow" aria-hidden="true"></span>
                  <span class="arcade-play-core">${UI_ICONS.play(13)}<span>NEXT LEVEL</span></span>
                </button>`
              : `<button class="arcade-play compact mr-btn-primary" type="button" data-action="restart">
                  <span class="arcade-play-glow" aria-hidden="true"></span>
                  <span class="arcade-play-core">${UI_ICONS.restart(14)}<span>${victory ? 'PLAY AGAIN' : 'RETRY'}</span></span>
                </button>`
          }
          ${nextLvl ? `<button class="mr-btn" type="button" data-action="restart">${UI_ICONS.restart(13)}<span>RETRY</span></button>` : ''}
          ${activeLvl.isCampaign ? `<button class="mr-btn" type="button" data-action="campaign-map">${UI_ICONS.compass(13)}<span>MAP</span></button>` : ''}
          <button class="mr-btn" type="button" data-action="menu">${UI_ICONS.back(13)}<span>LOBBY</span></button>
        </div>
      </div>
    `;
    if (nextLvl) {
      overlay.querySelector('[data-action="next-level"]')?.addEventListener('click', () => actions.onNextLevel(nextLvl));
    }
    overlay.querySelector('[data-action="restart"]')?.addEventListener('click', actions.onRestart);
    overlay.querySelector('[data-action="campaign-map"]')?.addEventListener('click', () => {
      currentModal = 'campaign';
      swapView(() => renderCampaignMap(nextLvl?.id ?? activeLvl.id));
    });
    overlay.querySelector('[data-action="menu"]')?.addEventListener('click', actions.onMenu);
  };

  return {
    hud,
    overlay,
    syncLobbyDemoChip: updateReplayChip,
    syncFullscreenState: updateFullscreenButtons,
    syncOtaStatus: updateOtaStrip,
    openInGameSettings() {
      settingsOrigin = 'paused';
      if (transitionTimer !== null) {
        window.clearTimeout(transitionTimer);
        transitionTimer = null;
        overlay.classList.remove('view-exiting');
      }
      hud.classList.remove('hidden');
      overlay.classList.remove('hidden', 'launching');
      renderSettings();
    },
    playLaunchExit() {
      overlay.classList.add('launching');
    },
    updateHud(snap: HudSnapshot) {
      lastSnapshot = snap;
      const hpPct = Math.max(0, Math.min(100, (snap.hp / Math.max(1, snap.maxHp)) * 100));
      const lowHp = hpPct <= 30;
      hpFill.style.width = `${hpPct}%`;
      hpFill.classList.toggle('low', lowHp);
      hpMeta.classList.toggle('low', lowHp);
      hpText.textContent = `${snap.hp}`;

      const curT = String(snap.timeline).padStart(2, '0');
      const totT = String(snap.totalTimelines).padStart(2, '0');
      timelineEl.textContent = `T${curT}/${totT}`;
      timerEl.textContent = formatTime(snap.timeRemainingSec);
      timerEl.classList.toggle('urgent', snap.timeRemainingSec <= 4 && snap.screen === 'playing');
      scoreEl.textContent = `${snap.score}`;

      if (pipEls.length !== snap.shardsRequired) {
        shardsContainer.innerHTML = Array.from(
          { length: Math.max(0, snap.shardsRequired) },
          (_, i) => `<span class="shard-pip" data-pip="${i}"></span>`
        ).join('');
        pipEls = Array.from(shardsContainer.querySelectorAll<HTMLElement>('[data-pip]'));
      }
      for (let i = 0; i < pipEls.length; i++) {
        pipEls[i].classList.toggle('filled', i < snap.shardsCollected);
      }

      if (snap.activeAnomaly) {
        anomalyEl.classList.remove('hidden');
        if (lastAnomalyId !== snap.activeAnomaly.id) {
          lastAnomalyId = snap.activeAnomaly.id;
          anomalyEl.innerHTML = `${ANOMALY_ICONS[snap.activeAnomaly.id](12)}<span>${escapeHtml(snap.activeAnomaly.name)}</span>`;
        }
        anomalyEl.style.color = snap.activeAnomaly.accent;
        anomalyEl.style.borderColor = snap.activeAnomaly.accent;
      } else {
        lastAnomalyId = '';
        anomalyEl.classList.add('hidden');
      }

      if (snap.combo >= 2) {
        comboEl.classList.remove('hidden');
        comboEl.textContent = `x${snap.combo}`;
      } else {
        comboEl.classList.add('hidden');
      }

      const magCount = snap.passiveAbilities.filter((p) => p === 'magnetic_field').length;
      const hasRef = snap.passiveAbilities.includes('reflect');
      const passiveTags: string[] = [];
      if (magCount > 0) passiveTags.push(magCount > 1 ? `MAG×${magCount}` : 'MAG');
      if (hasRef) passiveTags.push(snap.reflectReady ? 'REF' : 'REF…');
      if (snap.timeFrozen) passiveTags.push('FROZEN');
      if (snap.ghostActive) passiveTags.push('GHOST');
      if (snap.cursedVulnerable) passiveTags.push('VULN +50%');
      if (snap.lastChanceSecRemaining && snap.lastChanceSecRemaining > 0) {
        passiveTags.push(`LAST ${Math.ceil(snap.lastChanceSecRemaining)}S`);
      }
      if (snap.bossActive) {
        passiveTags.push(`BOSS ${snap.bossHp}/${snap.bossMaxHp} P${snap.bossPhase}`);
      }
      if (passiveTags.length > 0) {
        passivesEl.classList.remove('hidden');
        passivesEl.textContent = passiveTags.join(' · ');
      } else {
        passivesEl.classList.add('hidden');
      }

      const totalEchoes = snap.activeClones + snap.disabledClones;
      echoesEl.textContent =
        totalEchoes === 0
          ? ''
          : snap.disabledClones > 0
            ? `${snap.activeClones}·${snap.disabledClones} STUN`
            : `${totalEchoes} ECHO${totalEchoes > 1 ? 'ES' : ''}`;
    },
    showScreen(screen: GameScreen, snap: HudSnapshot) {
      lastSnapshot = snap;
      overlay.classList.remove('launching');
      if (screen === 'playing' && transitionTimer !== null) {
        window.clearTimeout(transitionTimer);
        transitionTimer = null;
        overlay.classList.remove('view-exiting');
      }
      const isHudVisible = screen === 'playing' || screen === 'paused' || screen === 'ability_choice';
      hud.classList.toggle('hidden', !isHudVisible);
      overlay.classList.toggle('hidden', screen === 'playing');

      if (screen === 'playing') {
        settingsOrigin = 'main';
      }
      if (screen === 'menu') {
        settingsOrigin = 'main';
        swapView(() => {
          if (currentModal === 'campaign') renderCampaignMap();
          else if (currentModal === 'store') renderStore('store');
          else if (currentModal === 'collection') renderStore('collection');
          else if (currentModal === 'profile') renderProfile();
          else if (currentModal === 'howto') renderHowTo();
          else if (currentModal === 'scores') renderHighScores();
          else if (currentModal === 'settings') renderSettings();
          else renderMainMenu();
        });
      } else if (screen === 'paused') {
        if (settingsOrigin === 'paused' && overlay.querySelector('#opt-sound')) {
          return;
        }
        swapView(() => renderPause(lastSnapshot!));
      } else if (screen === 'ability_choice') {
        settingsOrigin = 'main';
        swapView(() => renderAbilityChoice(lastSnapshot!));
      } else if (screen === 'victory') {
        currentModal = 'main';
        settingsOrigin = 'main';
        swapView(() => renderEndScreen(true, lastSnapshot!));
      } else if (screen === 'gameover') {
        currentModal = 'main';
        settingsOrigin = 'main';
        swapView(() => renderEndScreen(false, lastSnapshot!));
      }
    },
  };
}
