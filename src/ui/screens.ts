import { clearHighScores, loadHighScores, saveSettings } from '../game/state.ts';
import type { LobbyDemoMode } from '../game/lobbyDemo.ts';
import type {
  AbilityId,
  GameScreen,
  GameSettings,
  HighScoreEntry,
  HudSnapshot,
} from '../game/types.ts';

export interface ScreensActions {
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onChooseAbility: (abilityId: AbilityId) => void;
  onSettingsChange: (next: GameSettings) => void;
  getSettings: () => GameSettings;
  getLobbyDemoState: () => { mode: LobbyDemoMode; hasSaved: boolean };
  onToggleLobbyDemoMode: () => void;
  onLobbyBackdropTap: (clientX: number, clientY: number) => void;
}

export interface ScreensView {
  hud: HTMLElement;
  overlay: HTMLElement;
  updateHud: (snapshot: HudSnapshot) => void;
  showScreen: (screen: GameScreen, snapshot: HudSnapshot) => void;
  syncLobbyDemoChip: (mode: LobbyDemoMode, hasSaved: boolean) => void;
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

export function createScreens(actions: ScreensActions): ScreensView {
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
  const pipEls = Array.from(hud.querySelectorAll<HTMLElement>('[data-pip]'));
  hud.querySelector<HTMLButtonElement>('[data-pause]')!.addEventListener('click', actions.onPause);

  const overlay = document.createElement('div');
  overlay.className = 'overlay lobby-mode';

  // Tapping empty lobby background fires decorative energy pulse without blocking controls
  overlay.addEventListener('pointerdown', (e) => {
    if (!overlay.classList.contains('lobby-mode')) return;
    if (e.target === overlay || (e.target instanceof HTMLElement && e.target.dataset.tapPass === '1')) {
      actions.onLobbyBackdropTap(e.clientX, e.clientY);
    }
  });

  let currentModal: 'main' | 'howto' | 'scores' | 'settings' = 'main';
  let lastSnapshot: HudSnapshot | null = null;
  let demoChipEl: HTMLButtonElement | null = null;

  const updateDemoChip = (mode: LobbyDemoMode, hasSaved: boolean) => {
    if (!demoChipEl) return;
    if (!hasSaved) {
      demoChipEl.textContent = 'LIVE DEMO';
      demoChipEl.classList.remove('interactive');
      demoChipEl.setAttribute('disabled', 'true');
    } else {
      demoChipEl.removeAttribute('disabled');
      demoChipEl.classList.add('interactive');
      demoChipEl.textContent = mode === 'replay' ? '↺ YOUR LAST RUN · SWITCH' : 'LIVE DEMO · LAST RUN';
    }
  };

  const renderMainMenu = () => {
    overlay.className = 'overlay lobby-mode';
    const scores = loadHighScores();
    const bestScore = scores.length > 0 ? scores[0].score : 0;
    const demoState = actions.getLobbyDemoState();

    overlay.innerHTML = `
      <div class="lobby-artwork" aria-hidden="true"></div>
      <div class="lobby-layout" data-tap-pass="1">
        <div class="lobby-dock">
          <div class="lobby-brand lobby-anim-1">
            <div class="lobby-eyebrow">
              <span class="pulse-dot" aria-hidden="true"></span>
              <span>POWER &amp; CHAOS</span>
            </div>
            <h1 class="lobby-title" data-text="PARADOX">PARADOX</h1>
            <p class="lobby-tagline">FIGHT YOUR PAST</p>
          </div>

          <div class="lobby-meta-row lobby-anim-2">
            <div class="meta-item">
              <strong class="emerald">06</strong>
              <span>TIMELINES</span>
            </div>
            <span class="meta-sep" aria-hidden="true"></span>
            <div class="meta-item">
              <strong class="amber">90s</strong>
              <span>SURVIVE</span>
            </div>
            <span class="meta-sep" aria-hidden="true"></span>
            <div class="meta-item">
              <strong class="crimson">${bestScore}</strong>
              <span>BEST</span>
            </div>
          </div>

          <div class="lobby-actions lobby-anim-3">
            <button class="play-cta" type="button" data-action="play">
              <span class="play-cta-border" aria-hidden="true"></span>
              <span class="play-cta-inner">
                <span class="play-cta-label">PLAY</span>
                <span class="play-cta-arrow" aria-hidden="true">▸</span>
              </span>
            </button>

            <nav class="lobby-nav" aria-label="Game Menu">
              <button class="lobby-link" type="button" data-action="howto">HOW TO PLAY</button>
              <button class="lobby-link" type="button" data-action="scores">HIGH SCORES</button>
              <button class="lobby-link" type="button" data-action="settings">SETTINGS</button>
            </nav>
          </div>
        </div>

        <div class="lobby-stage-hint" data-tap-pass="1">
          <button class="demo-chip" type="button" data-action="toggle-demo"></button>
        </div>
      </div>
    `;

    demoChipEl = overlay.querySelector<HTMLButtonElement>('[data-action="toggle-demo"]');
    updateDemoChip(demoState.mode, demoState.hasSaved);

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
    demoChipEl?.addEventListener('click', () => {
      if (actions.getLobbyDemoState().hasSaved) {
        actions.onToggleLobbyDemoMode();
      }
    });
  };

  const renderHowTo = () => {
    overlay.className = 'overlay modal-mode';
    demoChipEl = null;
    overlay.innerHTML = `
      <div class="panel panel-enter">
        <div class="panel-heading">
          <h2>How To Play</h2>
          <span class="tag">POWER &amp; CHAOS</span>
        </div>
        <ul class="howto-list">
          <li><span class="dot amber"></span><span>Collect <strong>3 amber shards</strong> before each 15-second timeline ends. Chain pickups quickly for score combos.</span></li>
          <li><span class="dot crimson"></span><span>Each new timeline adds a distinct <strong>past clone</strong> replaying your exact movements, dashes, pulses, lasers, and bombs.</span></li>
          <li><span class="dot emerald"></span><span>Between timelines, choose <strong>1 of 3 ability cards</strong>. Offensive abilities are recorded and replayed by future clones with original stats.</span></li>
          <li><span class="dot slate"></span><span>After Timeline 1, a random <strong>timeline anomaly</strong> warps the arena — Black Hole, Darkness, Shrinking Arena, Frozen Ground, Meteors, or Glitch Portals.</span></li>
          <li><span class="dot emerald"></span><span>Brush past active clones for <strong>Near-Miss bonuses</strong>. Survive all 6 timelines (90s) to win.</span></li>
        </ul>
        <div class="key-legend">
          <span><span class="kbd">WASD</span>Move</span>
          <span><span class="kbd">SPACE</span>Pulse</span>
          <span><span class="kbd">SHIFT</span>Dash</span>
          <span><span class="kbd">E</span>Ability</span>
          <span><span class="kbd">1-3</span>Card</span>
          <span><span class="kbd">ESC</span>Pause</span>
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
    overlay.className = 'overlay modal-mode';
    demoChipEl = null;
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
      <div class="panel panel-enter">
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
    overlay.className = 'overlay modal-mode';
    demoChipEl = null;
    const s = actions.getSettings();
    overlay.innerHTML = `
      <div class="panel panel-enter">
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
            <label for="opt-vibe">Vibration<small>Subtle haptic feedback on mobile</small></label>
            <input id="opt-vibe" class="toggle" type="checkbox" ${s.vibrationEnabled ? 'checked' : ''} />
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
            <label for="opt-lowfx">Low Effects<small>Lighter visuals for older devices</small></label>
            <input id="opt-lowfx" class="toggle" type="checkbox" ${s.lowEffects ? 'checked' : ''} />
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
    overlay.querySelector<HTMLInputElement>('#opt-vibe')?.addEventListener('change', (e) => {
      commit({ vibrationEnabled: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-shake')?.addEventListener('change', (e) => {
      commit({ screenShake: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-reduced')?.addEventListener('change', (e) => {
      commit({ reducedMotion: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-lowfx')?.addEventListener('change', (e) => {
      commit({ lowEffects: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector<HTMLInputElement>('#opt-left')?.addEventListener('change', (e) => {
      commit({ leftHandedControls: (e.target as HTMLInputElement).checked });
    });
    overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      currentModal = 'main';
      renderMainMenu();
    });
  };

  const renderAbilityChoice = (snap: HudSnapshot) => {
    overlay.className = 'overlay modal-mode';
    demoChipEl = null;
    const cardsHtml = snap.abilityChoices
      .map(
        (card, i) => `
      <button
        class="ability-card"
        type="button"
        data-ability="${escapeHtml(card.id)}"
        style="--card-accent: ${escapeHtml(card.accent)}"
      >
        <div class="ability-card-top">
          <span class="ability-icon">${escapeHtml(card.icon)}</span>
          <span class="ability-tag">${escapeHtml(card.tag)}</span>
        </div>
        <div class="ability-name">${escapeHtml(card.name)}</div>
        <p class="ability-desc">${escapeHtml(card.description)}</p>
        <div class="ability-foot">
          <span class="ability-tradeoff">${escapeHtml(card.tradeoff)}</span>
          <span class="ability-key">${i + 1}</span>
        </div>
      </button>`
      )
      .join('');

    const slotNote = snap.activeAbilityName
      ? `Equipped active: <strong>${escapeHtml(snap.activeAbilityName)}</strong> (picking a new ACTIVE replaces it)`
      : 'Choose an upgrade before Timeline 0' + (snap.timeline + 1) + ' begins';

    overlay.innerHTML = `
      <div class="panel ability-panel panel-enter">
        <div class="panel-heading">
          <h2>Timeline 0${snap.timeline} Cleared</h2>
          <span class="tag">CHOOSE ONE</span>
        </div>
        <p class="end-reason">${slotNote}</p>
        <div class="ability-grid">${cardsHtml}</div>
      </div>
    `;

    overlay.querySelectorAll<HTMLButtonElement>('[data-ability]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ability as AbilityId;
        if (id) actions.onChooseAbility(id);
      });
    });
  };

  const renderPause = (snap: HudSnapshot) => {
    overlay.className = 'overlay modal-mode';
    demoChipEl = null;
    overlay.innerHTML = `
      <div class="panel panel-enter">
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
    overlay.className = 'overlay modal-mode';
    demoChipEl = null;
    const st = snap.stats;
    const reasonText = victory
      ? 'Loop severed. You survived all six timelines against your past selves.'
      : st.endReason === 'missed_shards'
        ? `Timeline collapsed — collected ${st.shardsCollectedInTimeline}/${snap.shardsRequired} shards before time expired.`
        : 'Signal lost — your HP reached 0.';

    overlay.innerHTML = `
      <div class="panel panel-enter">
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
            <span>Shards</span>
            <strong>${st.shardsCollectedTotal}</strong>
          </div>
          <div class="stat-box">
            <span>HP Left</span>
            <strong>${st.hpRemaining}</strong>
          </div>
          <div class="stat-box">
            <span>Near Misses</span>
            <strong>${st.nearMisses}</strong>
          </div>
          <div class="stat-box">
            <span>Max Combo</span>
            <strong>x${Math.max(1, st.maxCombo)}</strong>
          </div>
          <div class="stat-box">
            <span>Echoes Stunned</span>
            <strong>${st.clonesDisabled}</strong>
          </div>
          <div class="stat-box">
            <span>Abilities Used</span>
            <strong>${st.abilitiesUsed}</strong>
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
    syncLobbyDemoChip: updateDemoChip,
    playLaunchExit() {
      overlay.classList.add('launching');
    },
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

      if (snap.activeAnomaly) {
        anomalyEl.classList.remove('hidden');
        anomalyEl.textContent = `${snap.activeAnomaly.icon} ${snap.activeAnomaly.name}`;
        anomalyEl.style.borderColor = snap.activeAnomaly.accent;
        anomalyEl.style.color = snap.activeAnomaly.accent;
      } else {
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
      const isHudVisible = screen === 'playing' || screen === 'paused' || screen === 'ability_choice';
      hud.classList.toggle('hidden', !isHudVisible);
      overlay.classList.toggle('hidden', screen === 'playing');

      if (screen === 'menu') {
        if (currentModal === 'howto') renderHowTo();
        else if (currentModal === 'scores') renderHighScores();
        else if (currentModal === 'settings') renderSettings();
        else renderMainMenu();
      } else if (screen === 'paused') {
        renderPause(lastSnapshot);
      } else if (screen === 'ability_choice') {
        renderAbilityChoice(lastSnapshot);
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
