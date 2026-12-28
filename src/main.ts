import './styles.css';
import { ParadoxEngine } from './game/engine.ts';
import { LobbyDemoController } from './game/lobbyDemo.ts';
import { createTouchControls } from './ui/controls.ts';
import { createScreens } from './ui/screens.ts';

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
let lobbyDemo: LobbyDemoController;
let launchTimer: number | null = null;

const syncBodyEffectClasses = (lowEffects: boolean, reducedMotion: boolean) => {
  root.classList.toggle('low-effects', lowEffects);
  root.classList.toggle('reduced-motion', reducedMotion);
};

const engine = new ParadoxEngine(canvas, {
  onHudUpdate: (snap) => {
    screens.updateHud(snap);
    controls.updateCooldowns(snap);
  },
  onScreenChange: (screen, snap) => {
    screens.showScreen(screen, snap);
    controls.setVisible(screen === 'playing');
    if (screen === 'menu') {
      if (!document.hidden) lobbyDemo.start();
    } else {
      lobbyDemo.stop();
    }
  },
});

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
syncBodyEffectClasses(initialSettings.lowEffects, initialSettings.reducedMotion);

controls = createTouchControls(engine.input, () => engine.audio.unlock());
controls.setLeftHanded(initialSettings.leftHandedControls);

const launchWithTransition = () => {
  if (launchTimer !== null) return;
  engine.audio.unlock();
  engine.audio.playGameEnter();
  lobbyDemo.startLaunchZoom();
  screens.playLaunchExit();
  const delay = initialSettings.reducedMotion || engine.getSettings().reducedMotion ? 40 : 280;
  launchTimer = window.setTimeout(() => {
    launchTimer = null;
    lobbyDemo.stop();
    engine.startGame();
  }, delay);
};

screens = createScreens({
  onPlay: launchWithTransition,
  onPause: () => engine.pause(),
  onResume: () => engine.resume(),
  onRestart: () => engine.startGame(),
  onMenu: () => engine.returnToMenu(),
  onChooseAbility: (abilityId) => engine.chooseAbility(abilityId),
  getSettings: () => engine.getSettings(),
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
    controls.setLeftHanded(next.leftHandedControls);
    syncBodyEffectClasses(next.lowEffects, next.reducedMotion);
    lobbyDemo.syncSettings();
  },
});

root.append(screens.hud, controls.root, screens.overlay);

// Prevent accidental scrolling, pull-to-refresh, or pinch-zoom during gameplay
const preventGesture = (e: Event) => {
  if (engine.sim.screen === 'playing') {
    e.preventDefault();
  }
};
document.addEventListener('touchmove', preventGesture, { passive: false });
document.addEventListener('gesturestart', preventGesture, { passive: false });
document.addEventListener('contextmenu', (e) => {
  if (engine.sim.screen === 'playing') e.preventDefault();
});

const onResize = () => {
  engine.resize();
  lobbyDemo.syncSettings();
};
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);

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

// Register offline service worker (web PWA only; native Capacitor bundles assets locally)
const isNativeCapacitor = Boolean(
  (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
);
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeCapacitor) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

engine.start();
