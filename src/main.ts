import './styles.css';
import { ParadoxEngine } from './game/engine.ts';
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

const engine = new ParadoxEngine(canvas, {
  onHudUpdate: (snap) => {
    screens.updateHud(snap);
    controls.updateCooldowns(snap);
  },
  onScreenChange: (screen, snap) => {
    screens.showScreen(screen, snap);
    controls.setVisible(screen === 'playing');
  },
});

controls = createTouchControls(engine.input, () => engine.audio.unlock());
controls.setLeftHanded(engine.getSettings().leftHandedControls);

screens = createScreens({
  onPlay: () => engine.startGame(),
  onPause: () => engine.pause(),
  onResume: () => engine.resume(),
  onRestart: () => engine.startGame(),
  onMenu: () => engine.returnToMenu(),
  onChooseAbility: (abilityId) => engine.chooseAbility(abilityId),
  getSettings: () => engine.getSettings(),
  onSettingsChange: (next) => {
    engine.updateSettings(next);
    controls.setLeftHanded(next.leftHandedControls);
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

const onResize = () => engine.resize();
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);

// Auto-pause when tab/app goes into background on mobile
document.addEventListener('visibilitychange', () => {
  if (document.hidden && engine.sim.screen === 'playing') {
    engine.pause();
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
