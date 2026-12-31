import { loadUnifiedSave } from '../game/persistence/schema.ts';
import { UI_ICONS } from './icons.ts';

export const ONBOARDING_SEEN_KEY = 'paradox.onboarding.seen.v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface OnboardingStepDef {
  readonly id: string;
  readonly kicker: string;
  readonly title: string;
  readonly body: string;
  readonly tip: string;
  readonly accent: string;
  readonly svg: string;
}

function getSafeStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function hasReturningPlayerProgress(): boolean {
  try {
    const save = loadUnifiedSave();
    return (
      save.progression.profile.runsPlayed > 0 ||
      save.progression.completedLevelIds.length > 0 ||
      save.progression.classicRecord.attempts > 0
    );
  } catch {
    return false;
  }
}

export function shouldShowOnboarding(
  storage?: StorageLike | null,
  hasExistingProgress?: boolean
): boolean {
  const s = getSafeStorage(storage);
  try {
    if (s?.getItem(ONBOARDING_SEEN_KEY) === '1') return false;
  } catch {
    return false;
  }
  const returning =
    hasExistingProgress !== undefined ? hasExistingProgress : hasReturningPlayerProgress();
  return !returning;
}

export function markOnboardingSeen(storage?: StorageLike | null): void {
  const s = getSafeStorage(storage);
  try {
    s?.setItem(ONBOARDING_SEEN_KEY, '1');
  } catch {
    // Ignore storage quota/privacy failures.
  }
}

export const ONBOARDING_STEPS: readonly OnboardingStepDef[] = Object.freeze([
  {
    id: 'move',
    kicker: 'MOVE & COLLECT',
    title: 'Gather Energy Shards',
    body: 'Steer your ship across the arena and collect every glowing shard before the timeline timer runs out.',
    tip: 'Use the left joystick or WASD / Arrow keys.',
    accent: '#00e5a0',
    svg: `
      <svg class="ob-svg" viewBox="0 0 260 150" aria-hidden="true">
        <rect x="14" y="14" width="232" height="122" rx="10" fill="rgba(10,11,13,0.94)" stroke="rgba(0,229,160,0.38)" stroke-width="1.5"/>
        <line x1="72" y1="14" x2="72" y2="136" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
        <line x1="130" y1="14" x2="130" y2="136" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <line x1="188" y1="14" x2="188" y2="136" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
        <line x1="14" y1="75" x2="246" y2="75" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <path class="ob-anim-dash" d="M62 104 C96 104, 108 54, 152 54 C178 54, 186 78, 200 78" fill="none" stroke="#00e5a0" stroke-width="2" stroke-dasharray="5 5" opacity="0.72"/>
        <polygon class="ob-pulse-a" points="152,44 160,54 152,64 144,54" fill="#fbbf24"/>
        <polygon class="ob-pulse-b" points="204,68 212,78 204,88 196,78" fill="#fbbf24"/>
        <polygon points="62,95 70,111 62,107 54,111" fill="#00e5a0"/>
        <circle cx="62" cy="104" r="14" fill="none" stroke="#00e5a0" stroke-width="1" opacity="0.35"/>
      </svg>
    `,
  },
  {
    id: 'echoes',
    kicker: 'TIMELINES & ECHOES',
    title: 'Outrun Your Past Self',
    body: 'Each new timeline replays your previous movement as a crimson Echo. Do not collide with your own past path.',
    tip: 'Clean routes now make later timelines safer.',
    accent: '#fb4567',
    svg: `
      <svg class="ob-svg" viewBox="0 0 260 150" aria-hidden="true">
        <rect x="14" y="14" width="232" height="122" rx="10" fill="rgba(10,11,13,0.94)" stroke="rgba(251,69,103,0.38)" stroke-width="1.5"/>
        <path d="M52 106 C80 42, 146 42, 174 102" fill="none" stroke="#fb4567" stroke-width="2" stroke-dasharray="4 4" opacity="0.7"/>
        <polygon class="ob-echo-move" points="108,52 117,68 108,64 99,68" fill="#fb4567"/>
        <circle cx="108" cy="61" r="15" fill="rgba(251,69,103,0.14)" stroke="#fb4567" stroke-width="1" stroke-dasharray="3 3"/>
        <polygon points="196,56 205,72 196,68 187,72" fill="#00e5a0"/>
        <text x="108" y="92" text-anchor="middle" fill="#fb4567" font-family="monospace" font-size="9" letter-spacing="0.8">ECHO</text>
        <text x="196" y="92" text-anchor="middle" fill="#00e5a0" font-family="monospace" font-size="9" letter-spacing="0.8">YOU</text>
        <text x="30" y="34" fill="rgba(245,247,250,0.5)" font-family="monospace" font-size="9">T01 → T02</text>
      </svg>
    `,
  },
  {
    id: 'abilities',
    kicker: 'DASH & PULSE',
    title: 'Escape & Fight Back',
    body: 'Tap Dash to burst through danger unharmed. Trigger Pulse to stun nearby Echoes and open a clear lane to your shards.',
    tip: 'Watch cooldown rings on the right action buttons.',
    accent: '#38bdf8',
    svg: `
      <svg class="ob-svg" viewBox="0 0 260 150" aria-hidden="true">
        <rect x="14" y="14" width="232" height="122" rx="10" fill="rgba(10,11,13,0.94)" stroke="rgba(56,189,248,0.38)" stroke-width="1.5"/>
        <line x1="38" y1="75" x2="96" y2="75" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" opacity="0.75"/>
        <line x1="50" y1="68" x2="88" y2="68" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" opacity="0.45"/>
        <polygon points="108,65 117,83 108,78 99,83" fill="#00e5a0"/>
        <circle class="ob-ring-pulse" cx="108" cy="75" r="24" fill="none" stroke="#38bdf8" stroke-width="2" opacity="0.85"/>
        <circle cx="108" cy="75" r="38" fill="none" stroke="#38bdf8" stroke-width="1" stroke-dasharray="5 4" opacity="0.42"/>
        <polygon points="184,54 191,68 184,65 177,68" fill="#fb4567" opacity="0.5"/>
        <text x="184" y="84" text-anchor="middle" fill="#93a4b8" font-family="monospace" font-size="8.5">STUNNED</text>
        <text x="64" y="114" text-anchor="middle" fill="#38bdf8" font-family="monospace" font-size="9">DASH</text>
        <text x="134" y="114" text-anchor="middle" fill="#00e5a0" font-family="monospace" font-size="9">PULSE</text>
      </svg>
    `,
  },
  {
    id: 'campaign',
    kicker: 'READY TO LAUNCH',
    title: 'Begin the Campaign',
    body: 'Start at Chapter 01 to earn stars, Chronons, and new gear. You can replay this intro anytime from the Guide.',
    tip: 'Classic mode is also unlocked in the lobby.',
    accent: '#fbbf24',
    svg: `
      <svg class="ob-svg" viewBox="0 0 260 150" aria-hidden="true">
        <rect x="14" y="14" width="232" height="122" rx="10" fill="rgba(10,11,13,0.94)" stroke="rgba(251,191,36,0.38)" stroke-width="1.5"/>
        <path d="M52 94 C88 94, 92 56, 130 56 C168 56, 172 94, 208 94" fill="none" stroke="rgba(0,229,160,0.45)" stroke-width="3" stroke-linecap="round"/>
        <circle cx="52" cy="94" r="14" fill="#10221d" stroke="#00e5a0" stroke-width="2.2"/>
        <text x="52" y="98" text-anchor="middle" fill="#f5f7fa" font-family="monospace" font-size="10" font-weight="700">01</text>
        <circle cx="130" cy="56" r="14" fill="#18232e" stroke="#fbbf24" stroke-width="2"/>
        <text x="130" y="60" text-anchor="middle" fill="#fbbf24" font-family="monospace" font-size="10" font-weight="700">02</text>
        <circle cx="208" cy="94" r="14" fill="#131a24" stroke="rgba(255,255,255,0.2)" stroke-width="1.5"/>
        <text x="208" y="98" text-anchor="middle" fill="#93a4b8" font-family="monospace" font-size="10">03</text>
        <text x="52" y="120" text-anchor="middle" fill="#fbbf24" font-family="sans-serif" font-size="9">★★★</text>
        <text x="130" y="84" text-anchor="middle" fill="#00e5a0" font-family="monospace" font-size="8">READY</text>
      </svg>
    `,
  },
]);

export interface OnboardingOptions {
  onStartCampaign?: () => void;
  onComplete?: () => void;
}

export interface OnboardingHandle {
  close: () => void;
}

let activeCleanup: (() => void) | null = null;

export function isOnboardingOpen(): boolean {
  return activeCleanup !== null;
}

export function showOnboardingOverlay(options: OnboardingOptions = {}): OnboardingHandle {
  if (activeCleanup) {
    activeCleanup();
  }
  const existing = document.querySelector('[data-ob-backdrop]');
  if (existing) existing.remove();

  let stepIdx = 0;
  let closed = false;
  const backdrop = document.createElement('div');
  backdrop.className = 'ob-backdrop';
  backdrop.setAttribute('data-ob-backdrop', '1');

  const cleanup = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    if (activeCleanup === cleanup) {
      activeCleanup = null;
    }
  };
  activeCleanup = cleanup;

  const finish = (launchCampaign: boolean) => {
    if (closed) return;
    markOnboardingSeen();
    cleanup();
    if (launchCampaign && options.onStartCampaign) {
      options.onStartCampaign();
    } else {
      options.onComplete?.();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      finish(false);
    } else if (e.key === 'ArrowRight') {
      if (stepIdx < ONBOARDING_STEPS.length - 1) {
        stepIdx += 1;
        draw();
      }
    } else if (e.key === 'ArrowLeft') {
      if (stepIdx > 0) {
        stepIdx -= 1;
        draw();
      }
    }
  };

  const draw = () => {
    const step = ONBOARDING_STEPS[stepIdx];
    const isFirst = stepIdx === 0;
    const isLast = stepIdx === ONBOARDING_STEPS.length - 1;

    backdrop.innerHTML = `
      <div
        class="ob-card panel-enter"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ob-title"
        style="--ob-accent:${step.accent}"
      >
        <div class="ob-accent-bar" aria-hidden="true"></div>
        <header class="ob-head">
          <div class="ob-kicker-row">
            <span class="ob-kicker">${step.kicker}</span>
            <span class="ob-step-num">STEP ${stepIdx + 1} / ${ONBOARDING_STEPS.length}</span>
          </div>
          <div class="ob-head-right">
            <button type="button" class="ob-skip-btn" data-ob-skip>SKIP</button>
            <button type="button" class="cmp-modal-x" data-ob-skip aria-label="Close intro">×</button>
          </div>
        </header>

        <div class="ob-body">
          <div class="ob-art">${step.svg}</div>
          <div class="ob-copy">
            <h2 id="ob-title" class="ob-title">${step.title}</h2>
            <p class="ob-desc">${step.body}</p>
            <div class="ob-tip">${step.tip}</div>
          </div>
        </div>

        <footer class="ob-foot">
          <div class="ob-dots" role="tablist" aria-label="Intro steps">
            ${ONBOARDING_STEPS.map(
              (s, i) =>
                `<button
                  type="button"
                  role="tab"
                  aria-selected="${i === stepIdx ? 'true' : 'false'}"
                  aria-label="Step ${i + 1}: ${s.title}"
                  class="ob-dot${i === stepIdx ? ' active' : i < stepIdx ? ' done' : ''}"
                  data-ob-dot="${i}"
                ></button>`
            ).join('')}
          </div>

          <div class="ob-actions">
            ${
              isFirst
                ? ''
                : `<button type="button" class="ob-btn" data-ob-prev>${UI_ICONS.back(13)}<span>BACK</span></button>`
            }
            ${
              isLast
                ? `<button type="button" class="arcade-play compact ob-btn-primary" type="button" data-ob-launch>
                    <span class="arcade-play-glow" aria-hidden="true"></span>
                    <span class="arcade-play-core">${UI_ICONS.play(13)}<span>PLAY CAMPAIGN</span></span>
                  </button>`
                : `<button type="button" class="arcade-play compact ob-btn-primary" type="button" data-ob-next>
                    <span class="arcade-play-glow" aria-hidden="true"></span>
                    <span class="arcade-play-core"><span>NEXT</span></span>
                  </button>`
            }
          </div>
        </footer>
      </div>
    `;

    backdrop.querySelectorAll('[data-ob-skip]').forEach((el) =>
      el.addEventListener('click', () => finish(false))
    );
    backdrop.querySelector('[data-ob-prev]')?.addEventListener('click', () => {
      if (stepIdx > 0) {
        stepIdx -= 1;
        draw();
      }
    });
    backdrop.querySelector('[data-ob-next]')?.addEventListener('click', () => {
      if (stepIdx < ONBOARDING_STEPS.length - 1) {
        stepIdx += 1;
        draw();
      }
    });
    backdrop.querySelector('[data-ob-launch]')?.addEventListener('click', () => finish(true));
    backdrop.querySelectorAll<HTMLButtonElement>('[data-ob-dot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.obDot);
        if (Number.isInteger(idx) && idx >= 0 && idx < ONBOARDING_STEPS.length) {
          stepIdx = idx;
          draw();
        }
      });
    });
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) finish(false);
  });

  window.addEventListener('keydown', onKeyDown);
  document.body.appendChild(backdrop);
  draw();

  return {
    close: () => finish(false),
  };
}
