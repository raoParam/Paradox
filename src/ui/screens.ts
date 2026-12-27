import { clearHighScores, loadHighScores, saveSettings } from '../game/state.ts';
import type { GameScreen, GameSettings, HighScoreEntry, HudSnapshot } from '../game/types.ts';

export interface ScreensActions {
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onSettingsChange: (next: GameSettings) => void;
  getSettings: () => GameSettings;
}

export interface ScreensView {
  hud: HTMLElement;
  overlay: HTMLElement;
  updateHud: (snapshot: HudSnapshot) => void;
  showScreen: (screen: GameScreen, snapshot: HudSnapshot) => void;
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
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

export function createScreens(actions: ScreensActions): ScreensView {
  // HUD
  const hud = document.createElement('header');
  hud.className = 'hud hidden';
  hud.innerHTML = `
    <div class="hud-row">
      <div class="hud-group">
        <div class="hud-chip hud-hp">
          <div class="hud-hp-meta" data-hp-meta>
            <span>HP</span>
            <span data-hp-text>100</span>
          </div>
          <div class="hp-track"><div class="hp-fill" data-hp-fill></div></div>
        </div>
        <div class="hud-chip hud-timeline" data-timeline>T01/06</div>
      </div>

      <div class="hud-chip hud-timer" data-timer>15.0</div>

      <div class="hud-group">
        <div class="hud-chip hud-shards" aria-label="Collected Shards">
          <span class="shard-pip" data-pip="0"></span>
          <span class="shard-pip" data-pip="1"></span>
          <span class="shard-pip" data-pip="2"></span>
        </div>
        <button class="hud-pause-btn" type="button" aria-label="Pause" data-pause>II</button>
      </div>
    </div>
    <div class="hud-row">
      <div class="hud-cooldowns">
        <div class="cd-pill"><div class="cd-pill-fill" data-atk-cd></div><span class="cd-pill-label">PULSE</span></div>
        <div class="cd-pill dash"><div class="cd-pill-fill" data-dash-cd></div><span class="cd-pill-label">DASH</span></div>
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
  const atkCdEl = hud.querySelector<HTMLElement>('[data-atk-cd]')!;
  const dashCdEl = hud.querySelector<HTMLElement>('[data-dash-cd]')!;
  const pipEls = Array.from(hud.querySelectorAll<HTMLElement>('[data-pip]'));
  hud.querySelector<HTMLButtonElement>('[data-pause]')!.addEventListener('click', actions.onPause);

  // Modal Overlay
  const overlay = document.createElement('div');
  overlay.className = 'overlay';

  let currentModal: 'main' | 'howto' | 'scores' | 'settings' = 'main';
  let lastSnapshot: HudSnapshot | null = null;

  const renderMainMenu = () => {
    const scores = loadHighScores();
    const bestScore = scores.length > 0 ? scores[0].score : 0;
    overlay.innerHTML = `
      <div class="panel menu-panel">
        <div class="brand-mark">
          <span class="brand-kicker">6 TIMELINES · 90 SECONDS</span>
          <h1 class="brand-title">PARADOX</h1>
          <p class="brand-sub">Fight Your Past</p>
        </div>
        <div class="brand-rules">
          <div class="rule-stat emerald">
            <strong>100 HP</strong>
            <span>Persistent</span>
          </div>
          <div class="rule-stat amber">
            <strong>3 SHARDS</strong>
            <span>Per 15s</span>
          </div>
          <div class="rule-stat crimson">
            <strong>${bestScore}</strong>
            <span>Best Score</span>
          </div>
        </div>
        <div class="btn-stack">
          <button class="btn btn-primary" type="button" data-action="play">PLAY</button>
          <div class="btn-grid">
            <button class="btn" type="button" data-action="howto">HOW TO PLAY</button>
            <button class="btn" type="button" data-action="scores">HIGH SCORES</button>
          </div>
          <button class="btn" type="button" data-action="settings">SETTINGS</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="play"]')?.addEventListener('click', actions.onPlay);
    overlay.querySelector('[data-action="howto"]')?.addEventListener('click', () => {
      currentModal = 'howto';
      renderHowTo();
    });
    overlay.querySelector('[data-action="scores"]')?.addEventListener('click', () => {
      currentModal = 'scores';
      renderHighScores();
    });
    overlay.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
      currentModal = 'settings';
      renderSettings();
    });
  };

  const renderHowTo = () => {
    overlay.innerHTML = `
      <div class="panel">
        <div class="panel-heading">
          <h2>How To Play</h2>
          <span class="tag">BRIEFING</span>
        </div>
        <ul class="howto-list">
          <li><span class="dot amber"></span><span>Collect all <strong>3 amber shards</strong> before each 15-second timeline expires. Missing one ends the run.</span></li>
          <li><span class="dot crimson"></span><span>Every new timeline spawns a <strong>crimson clone</strong> replaying your exact movements, dashes, and attacks from earlier timelines — all simultaneously.</span></li>
          <li><span class="dot emerald"></span><span>Your <strong>radial pulse</strong> temporarily disables clone damage without stopping their recorded movement.</span></li>
          <li><span class="dot slate"></span><span><strong>Dash</strong> grants brief invulnerability and crosses tight gaps. You also get brief spawn protection at every timeline shift.</span></li>
          <li><span class="dot emerald"></span><span>Your <strong>100 HP</strong> persists across all 6 timelines. Survive <strong>90 seconds</strong> to break the loop.</span></li>
        </ul>
        <div class="key-legend">
          <span><span class="kbd">WASD</span>Move</span>
          <span><span class="kbd">SPACE</span>Pulse</span>
          <span><span class="kbd">SHIFT</span>Dash</span>
          <span><span class="kbd">ESC/P</span>Pause</span>
        </div>
        <button class="btn" type="button" data-action="back">BACK</button>
      </div>
    `;
    overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      currentModal = 'main';
      renderMainMenu();
    });
  };

  const renderHighScores = () => {
    const scores: HighScoreEntry[] = loadHighScores();
    const listHtml =
      scores.length === 0
        ? `<p class="end-reason">No timelines recorded yet. Complete a run to set the first score.</p>`
        : scores
            .map(
              (entry, idx) => `
          <div class="score-row">
            <span class="rank">#${idx + 1}</span>
            <div class="meta">
              <strong>${entry.score} PTS</strong>
              <span>T${entry.timelinesSurvived}/6 · ${entry.totalTimeSec.toFixed(1)}s · ${entry.shardsCollected} shards · ${escapeHtml(formatDate(entry.dateIso))}</span>
            </div>
            <span class="badge ${entry.victory ? 'win' : ''}">${entry.victory ? 'WIN' : 'LOST'}</span>
          </div>`
            )
            .join('');

    overlay.innerHTML = `
      <div class="panel">
        <div class="panel-heading">
          <h2>High Scores</h2>
          <span class="tag">LOCAL</span>
        </div>
        <div class="scores-list">${listHtml}</div>
        <div class="btn-grid">
          <button class="btn btn-danger" type="button" data-action="clear" ${scores.length === 0 ? 'disabled' : ''}>CLEAR</button>
          <button class="btn" type="button" data-action="back">BACK</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="clear"]')?.addEventListener('click', () => {
      clearHighScores();
      renderHighScores();
    });
    overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      currentModal = 'main';
      renderMainMenu();
    });
  };

  const renderSettings = () => {
    const s = actions.getSettings();
    overlay.innerHTML = `
      <div class="panel">
        <div class="panel-heading">
          <h2>Settings</h2>
          <span class="tag">CONFIG</span>
        </div>
        <div>
          <div class="setting-row">
            <label for="opt-sound">Sound Effects<small>Procedural Web Audio cues</small></label>
            <input id="opt-sound" class="toggle" type="checkbox" ${s.soundEnabled ? 'checked' : ''} />
          </div>
          <div class="setting-row">
            <label for="opt-vol">Volume<small>${Math.round(s.volume * 100)}%</small></label>
            <input id="opt-vol" type="range" min="0" max="1" step="0.05" value="${s.volume}" />
          </div>
          <div class="setting-row">
            <label for="opt-shake">Screen Shake<small>Impact and shift feedback</small></label>
            <input id="opt-shake" class="toggle" type="checkbox" ${s.screenShake ? 'checked' : ''} />
          </div>
          <div class="setting-row">
            <label for="opt-reduced">Reduced Motion<small>Tone down flashes and pulses</small></label>
            <input id="opt-reduced" class="toggle" type="checkbox" ${s.reducedMotion ? 'checked' : ''} />
          </div>
          <div class="setting-row">
            <label for="opt-left">Left-Handed Controls<small>Swap joystick and buttons</small></label>
            <input id="opt-left" class="toggle" type="checkbox" ${s.leftHandedControls ? 'checked' : ''} />
          </div>
        </div>
        <button class="btn" type="button" data-action="back">DONE</button>
      </div>
    `;

    const commit = (patch: Partial<GameSettings>) => {
      const next = { ...actions.getSettings(), ...patch };
      saveSettings(next);
      actions.onSettingsChange(next);
    };

    const volLabel = overlay.querySelector('label[for="opt-vol"] small')!;
    overlay.querySelector<HTMLInputElement>('#opt-sound')?.addEventListener('change', (e) => {
      commit({ soundEnabled: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-vol')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      volLabel.textContent = `${Math.round(val * 100)}%`;
      commit({ volume: val });
    });
    overlay.querySelector<HTMLInputElement>('#opt-shake')?.addEventListener('change', (e) => {
      commit({ screenShake: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-reduced')?.addEventListener('change', (e) => {
      commit({ reducedMotion: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-left')?.addEventListener('change', (e) => {
      commit({ leftHandedControls: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      currentModal = 'main';
      renderMainMenu();
    });
  };

  const renderPause = (snap: HudSnapshot) => {
    overlay.innerHTML = `
      <div class="panel">
        <div class="panel-heading">
          <h2>Paused</h2>
          <span class="tag">T0${snap.timeline} · ${formatTime(snap.timeRemainingSec)}s</span>
        </div>
        <div class="btn-stack">
          <button class="btn btn-primary" type="button" data-action="resume">RESUME</button>
          <button class="btn" type="button" data-action="restart">RESTART</button>
          <button class="btn" type="button" data-action="menu">MAIN MENU</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="resume"]')?.addEventListener('click', actions.onResume);
    overlay.querySelector('[data-action="restart"]')?.addEventListener('click', actions.onRestart);
    overlay.querySelector('[data-action="menu"]')?.addEventListener('click', actions.onMenu);
  };

  const renderEndScreen = (victory: boolean, snap: HudSnapshot) => {
    const st = snap.stats;
    const reasonText = victory
      ? 'Loop severed. You survived all six timelines against your past selves.'
      : st.endReason === 'missed_shards'
        ? `Timeline collapsed — collected ${st.shardsCollectedInTimeline}/${snap.shardsRequired} shards before time expired.`
        : 'Signal lost — your HP reached 0.';

    overlay.innerHTML = `
      <div class="panel">
        <div class="panel-heading ${victory ? '' : 'crimson'}">
          <h2>${victory ? 'VICTORY' : 'PARADOX'}</h2>
          <span class="tag">${victory ? 'LOOP BROKEN' : 'GAME OVER'}</span>
        </div>
        ${st.newHighScore ? `<span class="new-best">NEW HIGH SCORE</span>` : ''}
        <p class="end-reason">${reasonText}</p>
        <div class="stats-grid">
          <div class="stat-box accent">
            <span>Score</span>
            <strong>${st.score}</strong>
          </div>
          <div class="stat-box">
            <span>Timelines</span>
            <strong>${st.timelinesSurvived} / ${snap.totalTimelines}</strong>
          </div>
          <div class="stat-box">
            <span>Survived</span>
            <strong>${st.totalTimeSec.toFixed(1)}s</strong>
          </div>
          <div class="stat-box">
            <span>HP Left</span>
            <strong>${st.hpRemaining}</strong>
          </div>
          <div class="stat-box">
            <span>Shards</span>
            <strong>${st.shardsCollectedTotal}</strong>
          </div>
          <div class="stat-box">
            <span>Echoes Stunned</span>
            <strong>${st.clonesDisabled}</strong>
          </div>
        </div>
        <div class="btn-grid">
          <button class="btn btn-primary" type="button" data-action="restart">PLAY AGAIN</button>
          <button class="btn" type="button" data-action="menu">MAIN MENU</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="restart"]')?.addEventListener('click', actions.onRestart);
    overlay.querySelector('[data-action="menu"]')?.addEventListener('click', actions.onMenu);
  };

  return {
    hud,
    overlay,
    updateHud(snap: HudSnapshot) {
      lastSnapshot = snap;
      const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
      const lowHp = snap.hp <= 30;
      hpFill.style.width = `${hpPct}%`;
      hpFill.classList.toggle('low', lowHp);
      hpMeta.classList.toggle('low', lowHp);
      hpText.textContent = `${snap.hp}`;

      timelineEl.textContent = `T0${snap.timeline}/0${snap.totalTimelines}`;
      timerEl.textContent = formatTime(snap.timeRemainingSec);
      timerEl.classList.toggle('urgent', snap.timeRemainingSec <= 4 && snap.screen === 'playing');
      scoreEl.textContent = `${snap.score}`;

      for (let i = 0; i < pipEls.length; i++) {
        pipEls[i].classList.toggle('filled', i < snap.shardsCollected);
      }

      atkCdEl.style.transform = `scaleX(${Math.max(0, 1 - snap.attackCooldownRatio)})`;
      dashCdEl.style.transform = `scaleX(${Math.max(0, 1 - snap.dashCooldownRatio)})`;

      const totalEchoes = snap.activeClones + snap.disabledClones;
      echoesEl.textContent =
        totalEchoes === 0
          ? ''
          : snap.disabledClones > 0
            ? `${snap.activeClones} ECHO · ${snap.disabledClones} STUN`
            : `${totalEchoes} ECHO${totalEchoes > 1 ? 'ES' : ''}`;
    },
    showScreen(screen: GameScreen, snap: HudSnapshot) {
      lastSnapshot = snap;
      const isPlaying = screen === 'playing';
      hud.classList.toggle('hidden', !isPlaying && screen !== 'paused');
      overlay.classList.toggle('hidden', isPlaying);

      if (screen === 'menu') {
        if (currentModal === 'howto') renderHowTo();
        else if (currentModal === 'scores') renderHighScores();
        else if (currentModal === 'settings') renderSettings();
        else renderMainMenu();
      } else if (screen === 'paused') {
        renderPause(lastSnapshot);
      } else if (screen === 'victory') {
        currentModal = 'main';
        renderEndScreen(true, lastSnapshot);
      } else if (screen === 'gameover') {
        currentModal = 'main';
        renderEndScreen(false, lastSnapshot);
      }
    },
  };
}
