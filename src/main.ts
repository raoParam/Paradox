import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-700.css';
import './styles.css';
import { ParadoxEngine } from './game/engine.ts';
import { LobbyDemoController } from './game/lobbyDemo.ts';
import { createAppOtaManager } from './game/ota.ts';
import { getLevelById } from './game/content/campaign.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from './game/content/levels.ts';
import {
  getLatestUnlockedCampaignLevelId,
  recordCampaignAttempt,
} from './game/progression/campaign.ts';
import {
  applyRunCompletionAtomic,
  type AtomicRunRewardSummary,
} from './game/progression/economy.ts';
import { loadPlayerProfile } from './game/progression/profile.ts';
import { buildRunCelebrations, progressionCelebrations } from './ui/celebrations.ts';
import {
  claimDailyChallengeReward,
  generateDailyChallenge,
  type DailyChallengeDef,
} from './game/content/dailyChallenge.ts';
import { recordSeasonalEventCompletion } from './game/content/events.ts';
import type { CursedAbilityId } from './game/content/fracture.ts';
import { renderOtaUpdateModal, renderUnifiedUpdateModal, type UnifiedModalHandle } from './ui/otaModal.ts';
import {
  HybridUpdateCoordinator,
  getNativeUpdaterBridge,
  type NativeUpdateController,
} from './game/hybridUpdate.ts';
import { exportProgressBackupConfirmed } from './game/persistence/backup.ts';
import {
  loadHudLayouts,
  mirrorProfileHorizontal,
  saveHudLayouts,
  type HudLayouts,
} from './game/hudLayout.ts';
import { createTouchControls } from './ui/controls.ts';
import {
  isFullscreenActive,
  isFullscreenSupported,
  subscribeFullscreenChange,
  toggleFullscreen,
} from './ui/fullscreen.ts';
import { createHudEditor } from './ui/hudEditor.ts';
import { createScreens } from './ui/screens.ts';
import { shouldShowOnboarding, showOnboardingOverlay } from './ui/onboarding.ts';
import { showWebApkPrompt } from './ui/webApkPrompt.ts';

const app = document.getElementById('app');
if (!app) {
  throw new Error('#app mount element not found');
}

const root = document.createElement('div');
root.className = 'paradox-root';

const canvas = document.createElement('canvas');
canvas.id = 'game-canvas';
canvas.setAttribute('aria-label', 'PARADOX Game Arena');
root.appendChild(canvas);
app.appendChild(root);

let controls: ReturnType<typeof createTouchControls>;
let screens: ReturnType<typeof createScreens>;
let hudEditor: ReturnType<typeof createHudEditor>;
let lobbyDemo: LobbyDemoController;
let launchTimer: number | null = null;
let activeRunId = '';
let lastRewardSummary: AtomicRunRewardSummary | null = null;
let otaPromptEl: HTMLElement | null = null;
let otaDismissedBundleId: string | null = null;
let activeDailyChallenge: DailyChallengeDef | null = null;

const syncBodyEffectClasses = (lowEffects: boolean, reducedMotion: boolean) => {
  root.classList.toggle('low-effects', lowEffects);
  root.classList.toggle('reduced-motion', reducedMotion);
};

const initialLevel = getLevelById(getLatestUnlockedCampaignLevelId());

let activeUpdateModal: UnifiedModalHandle | null = null;
let nativeCoordinator: HybridUpdateCoordinator | null = null;

const openNativeUpdateModal = (ctrl: NativeUpdateController) => {
  if (activeUpdateModal || otaPromptEl) return;
  const handle = renderUnifiedUpdateModal(root, ctrl.getState(), {
    onApproveDownload: () => {
      void ctrl.startDownload();
    },
    onCancelDownload: () => {
      void ctrl.cancel();
    },
    onOpenPermissionSettings: () => {
      void ctrl.openPermissionSettings();
    },
    onConfirmInstall: () => {
      void ctrl.confirmInstall();
    },
    onExportBackup: () => {
      void exportProgressBackupConfirmed({
        isNative: true,
        nativeWriter: getNativeUpdaterBridge(),
      }).then((res) => {
        if (activeUpdateModal) {
          activeUpdateModal.updateState({
            ...ctrl.getState(),
            errorMessage: res.ok ? res.detail : res.message,
          });
        }
      });
    },
    onLater: () => {
      nativeCoordinator?.dismissCurrent(ctrl.getVersionCode());
      activeUpdateModal = null;
      otaPromptEl = null;
    },
  });
  activeUpdateModal = handle;
  otaPromptEl = handle.element;
};

const runNativeUpdateCheck = async (manual: boolean) => {
  if (!nativeCoordinator) return;
  const outcome = await nativeCoordinator.checkForNativeUpdate({ manual });
  if (
    (outcome.status === 'available' || outcome.status === 'signer_migration_required') &&
    (manual || engine.sim.screen === 'menu')
  ) {
    openNativeUpdateModal(outcome.controller);
  }
};

const maybeShowOtaPrompt = (status: ReturnType<typeof otaManager.getStatus>) => {
  if (
    status.isNative &&
    engine.sim.screen === 'menu' &&
    !otaPromptEl &&
    !activeUpdateModal &&
    (status.kind === 'update_available' || status.kind === 'incompatible')
  ) {
    const id = status.availableUpdate?.bundleId ?? status.kind;
    if (id === otaDismissedBundleId || id === otaManager.getDismissedBundleId()) return;
    otaPromptEl = renderOtaUpdateModal(root, status, {
      onApproveDownload: () => {
        otaPromptEl = null;
        void otaManager.approveAndDownloadUpdate(status.availableUpdate ?? undefined);
      },
      onLater: () => {
        otaPromptEl = null;
        otaDismissedBundleId = id;
        otaManager.dismissAvailableUpdate(id);
      },
    });
  }
};

const engine = new ParadoxEngine(
  canvas,
  {
    onHudUpdate: (snap) => {
      screens.updateHud(snap);
      controls.updateCooldowns(snap);
    },
    onScreenChange: (screen, snap) => {
      screens.showScreen(screen, snap);
      if (screen !== 'playing') {
        progressionCelebrations.flushPending();
      }
      controls.setVisible(screen === 'playing');
      if (screen === 'menu') {
        if (!document.hidden && !hudEditor?.isOpen()) lobbyDemo.start();
        if (typeof otaManager !== 'undefined') {
          maybeShowOtaPrompt(otaManager.getStatus());
        }
      } else {
        lobbyDemo.stop();
      }
    },
  },
  initialLevel,
  {
    onRunStarted: ({ levelId, seed }) => {
      activeRunId = `${levelId}-${Date.now()}-${seed}`;
      lastRewardSummary = null;
      progressionCelebrations.dismissAll();
      if (engine.getLevel().isCampaign) {
        recordCampaignAttempt(levelId);
      }
    },
    onRunEnded: ({ victory, stats }) => {
      const level = engine.getLevel();
      const runId = activeRunId || `${level.id}-${Date.now()}`;
      const xpBefore = loadPlayerProfile().xp;
      let summary = applyRunCompletionAtomic(runId, level, stats, victory);
      let unlockedCosmeticIds: string[] = [];
      if (victory && level.chapterId === 'daily-challenge') {
        const target = activeDailyChallenge && activeDailyChallenge.levelConfig.id === level.id
          ? activeDailyChallenge
          : generateDailyChallenge();
        const dailyRes = claimDailyChallengeReward(target);
        if (dailyRes.claimed) {
          summary = {
            ...summary,
            totalChrononsAwarded: summary.totalChrononsAwarded + target.rewardChronons,
            xpGained: summary.xpGained + target.rewardXp,
            newBalance: dailyRes.balance,
            lineItems: [
              ...summary.lineItems,
              {
                label: `DAILY CHALLENGE (${target.dateKey})`,
                amount: target.rewardChronons,
                category: 'milestone',
              },
            ],
          };
        }
      }
      if (level.chapterId === 'seasonal-events') {
        const evRes = recordSeasonalEventCompletion(level.id, victory);
        if (evRes.unlockedCosmeticIds.length > 0) {
          unlockedCosmeticIds = [...evRes.unlockedCosmeticIds];
        }
        if (evRes.chrononsAwarded > 0 || evRes.unlockedCosmeticIds.length > 0) {
          summary = {
            ...summary,
            totalChrononsAwarded: summary.totalChrononsAwarded + evRes.chrononsAwarded,
            newBalance: summary.newBalance + evRes.chrononsAwarded,
            lineItems: [
              ...summary.lineItems,
              ...(evRes.chrononsAwarded > 0
                ? [{
                    label: 'EVENT MILESTONE',
                    amount: evRes.chrononsAwarded,
                    category: 'milestone' as const,
                  }]
                : []),
            ],
          };
        }
      }
      lastRewardSummary = summary;
      const xpAfter = loadPlayerProfile().xp;
      const celebrations = buildRunCelebrations({
        runId: summary.runId,
        duplicate: summary.duplicate,
        persisted: summary.persisted,
        xpBefore,
        xpAfter,
        unlockedAchievementIds: summary.unlockedAchievementIds,
        claimedMilestoneIds: summary.claimedMilestoneIds,
        unlockedCosmeticIds,
      });
      if (celebrations.length > 0) {
        progressionCelebrations.enqueue(celebrations);
      }
    },
  }
);

progressionCelebrations.setGameplayGuard(() => engine.sim.screen === 'playing');

const otaManager = createAppOtaManager(
  () => engine.sim.screen,
  (status) => {
    if (screens) screens.syncOtaStatus(status);
    maybeShowOtaPrompt(status);
  }
);

lobbyDemo = new LobbyDemoController(
  engine.getRenderer(),
  () => engine.getSettings(),
  {
    onModeChange: (mode, hasSaved) => {
      screens.syncLobbyDemoChip(mode, hasSaved);
    },
  }
);

const initialSettings = engine.getSettings();
let lastLeftHanded = initialSettings.leftHandedControls;
let hudLayouts: HudLayouts = loadHudLayouts(initialSettings.leftHandedControls);
syncBodyEffectClasses(initialSettings.lowEffects, initialSettings.reducedMotion);

controls = createTouchControls(
  engine.input,
  () => engine.audio.unlock(),
  hudLayouts,
  {
    onTimeDebt: () => engine.triggerTimeDebt(),
    onCursedAbility: () => engine.triggerCursedAbility(),
  }
);
controls.setLeftHanded(initialSettings.leftHandedControls);

hudEditor = createHudEditor(engine.getRenderer(), {
  getLayouts: () => hudLayouts,
  getLeftHanded: () => engine.getSettings().leftHandedControls,
  onSave: (next) => {
    hudLayouts = next;
    saveHudLayouts(hudLayouts);
    controls.applyLayouts(hudLayouts);
  },
  onClose: () => {
    screens.overlay.classList.remove('hidden');
    if (engine.sim.screen === 'menu' && !document.hidden) {
      lobbyDemo.start();
    }
  },
  onHaptic: () => {
    if (engine.getSettings().vibrationEnabled && navigator.vibrate) {
      try { navigator.vibrate(12); } catch { /* ignore */ }
    }
  },
});

const launchLevelWithTransition = (level?: LevelConfig) => {
  if (launchTimer !== null) return;
  let deterministicSeed: number | undefined;
  if (level) {
    engine.setLevel(level);
    if (level.chapterId === 'daily-challenge') {
      activeDailyChallenge = generateDailyChallenge();
      deterministicSeed = activeDailyChallenge.seed;
    } else {
      activeDailyChallenge = null;
    }
  }
  engine.audio.unlock();
  engine.audio.playGameEnter();
  lobbyDemo.startLaunchZoom();
  screens.playLaunchExit();
  const delay = initialSettings.reducedMotion || engine.getSettings().reducedMotion ? 40 : 280;
  launchTimer = window.setTimeout(() => {
    launchTimer = null;
    lobbyDemo.stop();
    engine.startGame(deterministicSeed);
  }, delay);
};

const isNativeCapacitor = otaManager.getStatus().isNative;
const fullscreenSupported = isFullscreenSupported(isNativeCapacitor);

screens = createScreens({
  onPlay: () => launchLevelWithTransition(getLevelById(getLatestUnlockedCampaignLevelId())),
  onStartLevel: (level) => launchLevelWithTransition(level),
  onStartClassic: () => launchLevelWithTransition(BASELINE_LEVEL_CONFIG),
  onNextLevel: (nextLevel) => {
    controls.resetPointers();
    engine.setLevel(nextLevel);
    engine.startGame();
  },
  getActiveLevel: () => engine.getLevel(),
  getLastRewardSummary: () => lastRewardSummary,
  onCosmeticsChanged: () => {
    engine.getRenderer().refreshCosmetics();
  },
  onPause: () => engine.pause(),
  onResume: () => {
    controls.resetPointers();
    engine.resume();
  },
  onRestart: () => {
    controls.resetPointers();
    const active = engine.getLevel();
    const seed =
      active.chapterId === 'daily-challenge' && activeDailyChallenge?.levelConfig.id === active.id
        ? activeDailyChallenge.seed
        : undefined;
    engine.startGame(seed);
  },
  onMenu: () => {
    controls.resetPointers();
    engine.returnToMenu();
  },
  onChooseAbility: (abilityId) => engine.chooseAbility(abilityId),
  onChooseCursedAbility: (cursedId) => engine.chooseCursedAbility(cursedId as CursedAbilityId),
  onOpenInGameSettings: () => {
    engine.audio.unlock();
    controls.resetPointers();
    engine.pause();
    screens.openInGameSettings();
  },
  isFullscreenSupported: fullscreenSupported,
  isFullscreenActive,
  onToggleFullscreen: () => {
    engine.audio.unlock();
    void toggleFullscreen(root);
  },
  getSettings: () => engine.getSettings(),
  getOtaStatus: () => otaManager.getStatus(),
  onCheckOtaUpdate: () => {
    otaDismissedBundleId = null;
    void runNativeUpdateCheck(true);
    void otaManager.checkForUpdate({ manual: true });
  },
  onCustomizeControls: () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    lobbyDemo.stop();
    screens.overlay.classList.add('hidden');
    hudEditor.open();
  },
  getLobbyDemoState: () => ({
    mode: lobbyDemo.sim.mode,
    hasSaved: lobbyDemo.sim.hasSavedRecording,
  }),
  onToggleLobbyDemoMode: () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    lobbyDemo.toggleMode();
  },
  onLobbyBackdropTap: (clientX, clientY) => {
    lobbyDemo.triggerTapPulse(clientX, clientY);
    engine.audio.playLobbyPulse();
  },
  onSettingsChange: (next) => {
    engine.updateSettings(next);
    if (next.leftHandedControls !== lastLeftHanded) {
      lastLeftHanded = next.leftHandedControls;
      hudLayouts = {
        version: 1,
        portrait: mirrorProfileHorizontal(hudLayouts.portrait),
        landscape: mirrorProfileHorizontal(hudLayouts.landscape),
      };
      saveHudLayouts(hudLayouts);
      controls.applyLayouts(hudLayouts);
    }
    controls.setLeftHanded(next.leftHandedControls);
    syncBodyEffectClasses(next.lowEffects, next.reducedMotion);
    lobbyDemo.syncSettings();
  },
});

const portraitGate = document.createElement('div');
portraitGate.className = 'portrait-gate';
portraitGate.setAttribute('role', 'status');
portraitGate.innerHTML = `
  <div class="portrait-gate-card">
    <div class="portrait-gate-icon" aria-hidden="true">↻</div>
    <h2>ROTATE TO LANDSCAPE</h2>
    <p>PARADOX is built for landscape play. Turn your device sideways to enter the arena.</p>
  </div>
`;

root.append(screens.hud, controls.root, screens.overlay, hudEditor.root, portraitGate);

// Prevent accidental scrolling, pull-to-refresh, or pinch-zoom during gameplay or HUD editing
const preventGesture = (e: Event) => {
  if (engine.sim.screen === 'playing' || hudEditor.isOpen()) {
    e.preventDefault();
  }
};
document.addEventListener('touchmove', preventGesture, { passive: false });
document.addEventListener('gesturestart', preventGesture, { passive: false });
document.addEventListener('contextmenu', (e) => {
  if (engine.sim.screen === 'playing' || hudEditor.isOpen()) e.preventDefault();
});

let lastIsLandscape = window.innerWidth >= window.innerHeight;
let settleResizeTimer: number | null = null;

const onResize = () => {
  const nowLandscape = window.innerWidth >= window.innerHeight;
  if (nowLandscape !== lastIsLandscape) {
    lastIsLandscape = nowLandscape;
    // Clear stale touch/keyboard pointers when orientation flips without touching HP, timer, or replay data
    controls.resetPointers();
    // Auto-pause active gameplay on portrait rotation; player must confirm RESUME after returning to landscape
    if (!nowLandscape && window.innerWidth <= 900 && engine.sim.screen === 'playing') {
      engine.pause();
    }
  }
  engine.resize();
  controls.refreshLayout();
  hudEditor.handleResize();
  lobbyDemo.syncSettings();
};

const onOrientationChange = () => {
  controls.resetPointers();
  onResize();
  // Mobile browsers often report final viewport dimensions slightly after orientationchange fires
  if (settleResizeTimer !== null) window.clearTimeout(settleResizeTimer);
  settleResizeTimer = window.setTimeout(() => {
    settleResizeTimer = null;
    controls.resetPointers();
    engine.resize();
    controls.refreshLayout();
    hudEditor.handleResize();
    lobbyDemo.syncSettings();
  }, 160);
};

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onOrientationChange);
window.screen?.orientation?.addEventListener?.('change', onOrientationChange);

window.addEventListener('keydown', (e) => {
  if (engine.sim.screen !== 'playing' || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 't') {
    engine.triggerTimeDebt();
  } else if (k === 'c') {
    engine.triggerCursedAbility();
  }
});

window.addEventListener(
  'pointermove',
  (e) => {
    if (engine.sim.screen === 'menu') {
      lobbyDemo.setPointer(e.clientX, e.clientY);
    }
  },
  { passive: true }
);

// Pause both real gameplay and lobby background animations when tab/app is hidden
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (engine.sim.screen === 'playing') engine.pause();
    lobbyDemo.stop();
  } else if (engine.sim.screen === 'menu') {
    lobbyDemo.start();
  }
});

if (fullscreenSupported) {
  subscribeFullscreenChange((active) => {
    screens.syncFullscreenState(active);
    controls.resetPointers();
    engine.resize();
    controls.refreshLayout();
    hudEditor.handleResize();
    lobbyDemo.syncSettings();
    if (settleResizeTimer !== null) window.clearTimeout(settleResizeTimer);
    settleResizeTimer = window.setTimeout(() => {
      settleResizeTimer = null;
      controls.resetPointers();
      engine.resize();
      controls.refreshLayout();
      hudEditor.handleResize();
      lobbyDemo.syncSettings();
    }, 140);
  });
}

// Keep PWA service worker and native Capacitor OTA strictly separate.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeCapacitor) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

engine.start();

// Non-blocking startup health check + background hybrid (native + OTA) update check.
// Runs after engine.start() mounts the game loop so broken bundles auto-roll back safely.
const maybeShowOnboarding = () => {
  if (engine.sim.screen !== 'menu') return;
  if (!shouldShowOnboarding()) return;
  if (document.querySelector('[data-web-apk-prompt]')) return;
  showOnboardingOverlay({
    onStartCampaign: () => {
      const campBtn = document.querySelector<HTMLButtonElement>('[data-lobby-mode="campaign"]');
      campBtn?.click();
      const playBtn = document.querySelector<HTMLButtonElement>('[data-action="play"]');
      playBtn?.click();
    },
  });
};

if (isNativeCapacitor) {
  nativeCoordinator = new HybridUpdateCoordinator({
    isNative: true,
    bridge: getNativeUpdaterBridge(),
    onNativeState: (next) => {
      if (activeUpdateModal) {
        activeUpdateModal.updateState(next);
      }
    },
  });
  void otaManager.confirmAppReady();
  otaManager.scheduleStartupCheck(1500);
  window.setTimeout(() => {
    void runNativeUpdateCheck(false);
  }, 1800);
  window.setTimeout(() => {
    maybeShowOnboarding();
  }, 550);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void nativeCoordinator?.recheckPermissionOnResume();
    }
  });
} else {
  showWebApkPrompt(undefined, () => {
    maybeShowOnboarding();
  });
}
