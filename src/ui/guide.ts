import { ABILITY_REGISTRY, ALL_ABILITY_IDS, type AbilityDefinition } from '../game/abilities.ts';
import { ANOMALY_REGISTRY, ALL_ANOMALY_IDS, type AnomalyDefinition } from '../game/anomalies.ts';
import { CURSED_ABILITIES, FRACTURE_MECHANICS } from '../game/content/fracture.ts';
import { GAME_CONFIG, type AbilityId, type AnomalyId } from '../game/types.ts';
import { ABILITY_ICONS, ANOMALY_ICONS, UI_ICONS } from './icons.ts';

export type GuideTabId = 'basics' | 'controls' | 'abilities' | 'anomalies';

const STRATEGY_TIPS: Readonly<Record<AnomalyId, string>> = {
  black_hole: 'Orbit diagonally around the outer rim and save Dash to snap away if pulled inward while grabbing central shards.',
  darkness: 'Track the faint amber shard pulse outside your light beam and keep Pulse ready to blind close echoes you hear/spot late.',
  shrinking_arena: 'Collect edge shards first before walls compress space, then use Teleport or Ghost Mode to escape tight corners.',
  frozen_ground: 'Release movement slightly early before turns and use Dash to cancel unwanted slide momentum cleanly.',
  meteor_shower: 'Never stop inside red warning rings; bait echoes through incoming strikes while keeping steady circular footing.',
  glitch_portals: 'Note both portal positions at timeline start — portals give an instant escape when multiple echoes pin you on one side.',
};

const ABILITY_STRATEGY: Readonly<Record<AbilityId, string>> = {
  rewind: 'Trigger right after tanking a hit or diving deep for a risky third shard to snap out and heal up to 12 HP.',
  time_freeze: 'Ideal for dense Timelines 4–6 — pop it when pinned by multiple echoes or meteors to grab shards safely.',
  ghost_mode: 'Use the phase window to cross right through crimson echoes and hazards, keeping your Pulse ready for after phase ends.',
  magnetic_field: 'Passive stacker that drastically speeds up shard combos; compensate for the slightly slower Pulse with spacing.',
  laser_beam: 'Aim cleanly down long sightlines, but remember your next timeline echo will fire that exact beam with identical range and stun.',
  time_bomb: 'Drop mines on contested shard lanes; avoid placing them in paths you plan to camp in future timelines.',
  teleport: 'Face open floor before blinking — the arrival shield lets you slip cleanly past clustered echoes.',
  reflect: 'Passive safety net for surprise clone beams, bombs, or waves. Worth the slightly tighter Pulse radius in late runs.',
};

function fmtSec(ticks: number): string {
  const s = ticks / GAME_CONFIG.ticksPerSecond;
  return Number.isInteger(s) ? `${s.toFixed(0)}s` : `${s.toFixed(1)}s`;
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

function renderAbilityDemo(id: AbilityId, accent: string): string {
  const c = escapeHtml(accent);
  switch (id) {
    case 'rewind':
      return `<svg class="demo-svg demo-rewind" viewBox="0 0 120 48" aria-hidden="true">
        <path class="d-dash" d="M22 30 C44 10, 76 38, 98 20" fill="none" stroke="${c}" stroke-width="1.5" stroke-dasharray="4 4" opacity=".65"/>
        <circle cx="22" cy="30" r="4" fill="none" stroke="${c}" stroke-width="1.5" opacity=".7"/>
        <circle class="d-rewind-dot" cx="98" cy="20" r="5" fill="${c}"/>
        <circle class="d-rewind-ring" cx="22" cy="30" r="5" fill="none" stroke="#00f5a0" stroke-width="1.6"/>
      </svg>`;
    case 'time_freeze':
      return `<svg class="demo-svg demo-freeze" viewBox="0 0 120 48" aria-hidden="true">
        <rect x="10" y="6" width="100" height="36" rx="4" fill="none" stroke="${c}" stroke-width="1" opacity=".35"/>
        <polygon class="d-freeze-echo" points="42,16 36,30 48,30" fill="none" stroke="#ff2e55" stroke-width="1.8"/>
        <polygon class="d-freeze-echo" points="78,18 72,32 84,32" fill="none" stroke="#ff6b35" stroke-width="1.8"/>
        <circle class="d-freeze-wave" cx="60" cy="24" r="8" fill="none" stroke="${c}" stroke-width="1.8"/>
        <circle cx="60" cy="24" r="3" fill="#00f5a0"/>
      </svg>`;
    case 'ghost_mode':
      return `<svg class="demo-svg demo-ghost" viewBox="0 0 120 48" aria-hidden="true">
        <line x1="60" y1="8" x2="60" y2="40" stroke="#ff2e55" stroke-width="3" opacity=".55"/>
        <circle cx="60" cy="24" r="8" fill="#ff2e55" opacity=".25"/>
        <circle class="d-ghost-ship" cx="24" cy="24" r="6" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="3 2"/>
      </svg>`;
    case 'magnetic_field':
      return `<svg class="demo-svg demo-magnet" viewBox="0 0 120 48" aria-hidden="true">
        <circle class="d-mag-ring" cx="60" cy="24" r="16" fill="none" stroke="${c}" stroke-width="1.4" stroke-dasharray="4 4"/>
        <circle cx="60" cy="24" r="5" fill="#00f5a0"/>
        <rect class="d-mag-s1" x="22" y="21" width="6" height="6" transform="rotate(45 25 24)" fill="${c}"/>
        <rect class="d-mag-s2" x="92" y="21" width="6" height="6" transform="rotate(45 95 24)" fill="${c}"/>
      </svg>`;
    case 'laser_beam':
      return `<svg class="demo-svg demo-laser" viewBox="0 0 120 48" aria-hidden="true">
        <circle cx="20" cy="24" r="5" fill="#00f5a0"/>
        <line class="d-beam" x1="25" y1="24" x2="106" y2="24" stroke="${c}" stroke-width="4" stroke-linecap="round"/>
        <line class="d-beam-core" x1="25" y1="24" x2="106" y2="24" stroke="#e6fff5" stroke-width="1.4" stroke-linecap="round"/>
        <polygon class="d-beam-hit" points="92,16 86,28 98,28" fill="none" stroke="#ff2e55" stroke-width="1.6"/>
      </svg>`;
    case 'time_bomb':
      return `<svg class="demo-svg demo-bomb" viewBox="0 0 120 48" aria-hidden="true">
        <circle class="d-bomb-blast" cx="60" cy="24" r="18" fill="none" stroke="${c}" stroke-width="2"/>
        <circle class="d-bomb-core" cx="60" cy="24" r="5.5" fill="${c}"/>
        <circle cx="60" cy="24" r="9" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="3 3" opacity=".7"/>
      </svg>`;
    case 'teleport':
      return `<svg class="demo-svg demo-teleport" viewBox="0 0 120 48" aria-hidden="true">
        <line x1="28" y1="24" x2="92" y2="24" stroke="${c}" stroke-width="1.2" stroke-dasharray="3 4" opacity=".5"/>
        <circle class="d-tp-out" cx="28" cy="24" r="6" fill="none" stroke="${c}" stroke-width="1.6"/>
        <circle class="d-tp-in" cx="92" cy="24" r="6" fill="${c}"/>
      </svg>`;
    case 'reflect':
      return `<svg class="demo-svg demo-reflect" viewBox="0 0 120 48" aria-hidden="true">
        <polygon class="d-ref-hex" points="60,10 73,17 73,31 60,38 47,31 47,17" fill="none" stroke="${c}" stroke-width="1.6"/>
        <circle class="d-ref-shot" cx="24" cy="24" r="3.5" fill="#ff2e55"/>
        <circle cx="60" cy="24" r="4" fill="#00f5a0"/>
      </svg>`;
  }
}

function renderAnomalyDemo(id: AnomalyId, accent: string): string {
  const c = escapeHtml(accent);
  switch (id) {
    case 'black_hole':
      return `<svg class="demo-svg demo-bh" viewBox="0 0 120 48" aria-hidden="true">
        <circle class="d-bh-ring" cx="60" cy="24" r="18" fill="none" stroke="${c}" stroke-width="1.3" stroke-dasharray="8 6"/>
        <circle class="d-bh-ring2" cx="60" cy="24" r="12" fill="none" stroke="${c}" stroke-width="1.3" stroke-dasharray="4 5" opacity=".75"/>
        <circle cx="60" cy="24" r="6.5" fill="#020305" stroke="${c}" stroke-width="1.4"/>
      </svg>`;
    case 'darkness':
      return `<svg class="demo-svg demo-dark" viewBox="0 0 120 48" aria-hidden="true">
        <rect x="8" y="6" width="104" height="36" rx="4" fill="#020305" stroke="#334155" stroke-width="1"/>
        <circle class="d-dark-beam" cx="48" cy="24" r="15" fill="rgba(226,232,240,.14)" stroke="${c}" stroke-width="1" stroke-dasharray="3 3"/>
        <circle cx="48" cy="24" r="3.5" fill="#00f5a0"/>
        <rect class="d-dark-shard" x="88" y="21" width="6" height="6" transform="rotate(45 91 24)" fill="#fbbf24"/>
      </svg>`;
    case 'shrinking_arena':
      return `<svg class="demo-svg demo-shrink" viewBox="0 0 120 48" aria-hidden="true">
        <rect x="18" y="6" width="84" height="36" fill="none" stroke="#334155" stroke-width="1" stroke-dasharray="3 3"/>
        <rect class="d-shrink-box" x="26" y="10" width="68" height="28" fill="none" stroke="${c}" stroke-width="1.8"/>
        <circle cx="60" cy="24" r="3.5" fill="#00f5a0"/>
      </svg>`;
    case 'frozen_ground':
      return `<svg class="demo-svg demo-ice" viewBox="0 0 120 48" aria-hidden="true">
        <line x1="16" y1="32" x2="104" y2="32" stroke="${c}" stroke-width="1.4" opacity=".55"/>
        <path class="d-ice-glint" d="M30 22 L42 14 M78 24 L90 16" stroke="${c}" stroke-width="1.2" opacity=".6"/>
        <circle class="d-ice-puck" cx="30" cy="26" r="5" fill="#00f5a0" stroke="${c}" stroke-width="1.4"/>
      </svg>`;
    case 'meteor_shower':
      return `<svg class="demo-svg demo-meteor" viewBox="0 0 120 48" aria-hidden="true">
        <circle class="d-met-warn" cx="60" cy="28" r="14" fill="none" stroke="${c}" stroke-width="1.4" stroke-dasharray="4 3"/>
        <line class="d-met-streak" x1="80" y1="4" x2="62" y2="26" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/>
        <circle class="d-met-hit" cx="60" cy="28" r="5" fill="${c}"/>
      </svg>`;
    case 'glitch_portals':
      return `<svg class="demo-svg demo-portal" viewBox="0 0 120 48" aria-hidden="true">
        <line x1="28" y1="24" x2="92" y2="24" stroke="${c}" stroke-width="1" stroke-dasharray="3 4" opacity=".45"/>
        <ellipse class="d-port-a" cx="28" cy="24" rx="7" ry="12" fill="none" stroke="${c}" stroke-width="1.8"/>
        <ellipse class="d-port-b" cx="92" cy="24" rx="7" ry="12" fill="none" stroke="#a855f7" stroke-width="1.8"/>
        <circle class="d-port-dot" cx="28" cy="24" r="3" fill="#00f5a0"/>
      </svg>`;
  }
}

function buildAbilityStats(def: AbilityDefinition): string[] {
  const pills: string[] = [];
  if (def.cooldownTicks > 0) pills.push(`CD ${fmtSec(def.cooldownTicks)}`);
  if (def.reflectCooldownTicks) pills.push(`CD ${fmtSec(def.reflectCooldownTicks)}`);
  if (def.durationTicks > 0) pills.push(`DUR ${fmtSec(def.durationTicks)}`);
  if (def.beamDurationTicks) pills.push(`BEAM ${fmtSec(def.beamDurationTicks)}`);
  if (def.fuseTicks) pills.push(`FUSE ${fmtSec(def.fuseTicks)}`);
  if (def.stunTicks) pills.push(`STUN ${fmtSec(def.stunTicks)}`);
  if (def.range) pills.push(`RNG ${def.range}px`);
  if (def.blastRadius) pills.push(`RAD ${def.blastRadius}px`);
  if (def.teleportDistance) pills.push(`BLINK ${def.teleportDistance}px`);
  if (def.rewindTicks) pills.push(`BACK ${fmtSec(def.rewindTicks)}`);
  if (def.rewindHeal) pills.push(`+${def.rewindHeal} HP`);
  if (def.magnetRange) pills.push(`PULL ${def.magnetRange}px`);
  if (def.damage) pills.push(`${def.damage} DMG`);
  return pills;
}

function buildAnomalyStats(def: AnomalyDefinition): string[] {
  const pills: string[] = [];
  if (def.blackHolePullRadius) pills.push(`RADIUS ${def.blackHolePullRadius}px`);
  if (def.blackHolePullSpeed) pills.push(`PULL ${def.blackHolePullSpeed}/s`);
  if (def.darknessRadius) pills.push(`BEAM ${def.darknessRadius}px`);
  if (def.shrinkMaxInset) pills.push(`INSET ${def.shrinkMaxInset}px`);
  if (def.iceDrag) pills.push(`DRAG ${def.iceDrag}`);
  if (def.meteorIntervalTicks) pills.push(`EVERY ${fmtSec(def.meteorIntervalTicks)}`);
  if (def.meteorWarnTicks) pills.push(`WARN ${fmtSec(def.meteorWarnTicks)}`);
  if (def.meteorDamage) pills.push(`${def.meteorDamage} DMG`);
  if (def.portalRadius) pills.push(`GATE ${def.portalRadius}px`);
  if (def.portalCooldownTicks) pills.push(`REUSE ${fmtSec(def.portalCooldownTicks)}`);
  return pills;
}

function renderBasicsSection(level: {
  name: string;
  isCampaign?: boolean;
  player: { maxHp: number; spawnShieldTicks: number; hitInvulnTicks: number };
  timeline: { totalTimelines: number; durationSec: number; shardsPerTimeline: number; comboWindowTicks: number };
  echo: { contactDamage: number; attackDamage: number; stunTicks: number; nearMissCooldownTicks: number };
  scoring: { perShard: number; perComboBonus: number; perNearMiss: number; perCloneStun: number; perTimelineClear: number; perVictoryHpBonus: number };
} = {
  name: 'Classic',
  isCampaign: false,
  player: { maxHp: GAME_CONFIG.playerMaxHp, spawnShieldTicks: GAME_CONFIG.spawnShieldTicks, hitInvulnTicks: GAME_CONFIG.hitInvulnTicks },
  timeline: { totalTimelines: GAME_CONFIG.totalTimelines, durationSec: GAME_CONFIG.timelineDurationSec, shardsPerTimeline: GAME_CONFIG.shardsPerTimeline, comboWindowTicks: GAME_CONFIG.comboWindowTicks },
  echo: { contactDamage: GAME_CONFIG.cloneContactDamage, attackDamage: GAME_CONFIG.cloneAttackDamage, stunTicks: GAME_CONFIG.cloneStunTicks, nearMissCooldownTicks: GAME_CONFIG.nearMissCooldownTicks },
  scoring: { perShard: GAME_CONFIG.scorePerShard, perComboBonus: GAME_CONFIG.scorePerComboBonus, perNearMiss: GAME_CONFIG.scorePerNearMiss, perCloneStun: GAME_CONFIG.scorePerCloneStun, perTimelineClear: GAME_CONFIG.scorePerTimelineClear, perVictoryHpBonus: GAME_CONFIG.scorePerVictoryHpBonus },
}): string {
  const totalSec = level.timeline.durationSec * level.timeline.totalTimelines;
  const s = level.timeline.shardsPerTimeline;
  return `
    <div class="guide-section">
      <div class="guide-block">
        <h3>CORE LOOP — ${level.name.toUpperCase()}</h3>
        <p>Survive <strong>${level.timeline.totalTimelines} timelines</strong> (${totalSec}s total). Each timeline lasts <strong>${level.timeline.durationSec}s</strong> and spawns <strong>${s} energy shard${s === 1 ? '' : 's'}</strong>. Collect all ${s} before the timer hits zero to clear the timeline${level.isCampaign ? '' : ' and draft 1 of 3 ability cards'}.</p>
        <p style="margin-top:8px;opacity:0.86"><strong>Campaign (Chapter 1: Awakening)</strong> introduces timelines, shards, abilities, rectangular arenas, and anomalies progressively across 10 stages. <strong>Classic Mode</strong> preserves the original full-arena run.</p>
      </div>

      <div class="guide-grid-2">
        <div class="guide-stat-box">
          <span class="g-lbl t-em">VICTORY</span>
          <p>Clear all ${level.timeline.totalTimelines} timelines with HP remaining. Remaining HP earns <strong>+${level.scoring.perVictoryHpBonus} PTS/HP</strong>.</p>
        </div>
        <div class="guide-stat-box danger">
          <span class="g-lbl t-cr">DEFEAT</span>
          <p>Lose all <strong>${level.player.maxHp} HP</strong> or fail to collect <strong>${s} shard${s === 1 ? '' : 's'}</strong> before the ${level.timeline.durationSec}s clock expires.</p>
        </div>
      </div>

      <div class="guide-block">
        <h3>HP, ECHOES &amp; HISTORICAL REPLAYS</h3>
        <ul class="brief-list">
          <li><span class="brief-ico t-em">${UI_ICONS.shield(14)}</span><span><strong>Persistent ${level.player.maxHp} HP:</strong> Damage carries between timelines. Brief spawn protection (${fmtSec(level.player.spawnShieldTicks)}) applies on every timeline start, plus ${fmtSec(level.player.hitInvulnTicks)} invulnerability after taking a hit.</span></li>
          <li><span class="brief-ico t-cr">${UI_ICONS.echo(15)}</span><span><strong>Deterministic Past Selves:</strong> Each echo replays your exact recorded path, dashes, pulses, and offensive abilities (Laser Beam / Time Bomb) using the <strong>original historical parameters</strong> captured when you fired them — never your newer upgrades.</span></li>
          <li><span class="brief-ico t-am">${UI_ICONS.bolt(14)}</span><span><strong>Echo Damage &amp; Stuns:</strong> Contact deals <strong>${level.echo.contactDamage} DMG</strong> and echo attacks deal <strong>${level.echo.attackDamage} DMG</strong>. Hitting an echo disables its damage for <strong>${fmtSec(level.echo.stunTicks)}</strong> without interrupting its recorded movement.</span></li>
        </ul>
      </div>

      <div class="guide-block">
        <h3>SCORING &amp; COMBOS</h3>
        <div class="guide-score-table">
          <div><span>Shard Pickup</span><strong class="t-am">+${level.scoring.perShard}</strong></div>
          <div><span>Combo Bonus (${fmtSec(level.timeline.comboWindowTicks)} window)</span><strong class="t-am">+${level.scoring.perComboBonus}</strong></div>
          <div><span>Near-Miss (${fmtSec(level.echo.nearMissCooldownTicks)} CD/echo)</span><strong class="t-em">+${level.scoring.perNearMiss}</strong></div>
          <div><span>Echo Stunned</span><strong class="t-em">+${level.scoring.perCloneStun}</strong></div>
          <div><span>Timeline Clear</span><strong class="t-em">+${level.scoring.perTimelineClear}</strong></div>
          <div><span>Victory HP Bonus</span><strong class="t-em">+${level.scoring.perVictoryHpBonus}/HP</strong></div>
        </div>
      </div>

      <div class="guide-block">
        <h3>REALITY FRACTURE (CHAPTER 2)</h3>
        <ul class="brief-list">
          ${FRACTURE_MECHANICS.map(
            (m) => `<li><span class="brief-ico" style="color:${m.accent}">◆</span><span><strong>${m.name}:</strong> ${m.description}</span></li>`
          ).join('')}
        </ul>
      </div>

      <div class="guide-block">
        <h3>CURSED ABILITIES</h3>
        <ul class="brief-list">
          ${CURSED_ABILITIES.map(
            (c) => `<li><span class="brief-ico" style="color:${c.accent}">✦</span><span><strong>${c.name} (${c.kind.toUpperCase()}):</strong> ${c.effectText} <em style="color:#fb7185">Drawback: ${c.drawbackText}</em></span></li>`
          ).join('')}
        </ul>
      </div>

      <div class="guide-block">
        <h3>SURVIVAL STRATEGY</h3>
        <ul class="brief-list">
          <li><span class="brief-ico t-em">${UI_ICONS.play(13)}</span><span><strong>Plan for your future self:</strong> Clean, predictable loops in Timeline 1–2 create safer echoes to dodge in Timelines 4–6.</span></li>
          <li><span class="brief-ico t-am">${UI_ICONS.shard(13)}</span><span><strong>Chain shards fast:</strong> Grabbing the next shard within ${fmtSec(GAME_CONFIG.comboWindowTicks)} stacks your combo multiplier and clears the clock early.</span></li>
          <li><span class="brief-ico t-cr">${UI_ICONS.warning(13)}</span><span><strong>Stun lanes, don't fight everything:</strong> Pulse (${fmtSec(GAME_CONFIG.attackCooldownTicks)} CD) lets you safely pass through stunned echoes while rushing the final shard.</span></li>
        </ul>
      </div>
    </div>
  `;
}

function renderControlsSection(): string {
  return `
    <div class="guide-section">
      <div class="guide-block">
        <h3>DESKTOP KEYBOARD</h3>
        <div class="guide-key-grid">
          <div><kbd>WASD</kbd> / <kbd>ARROWS</kbd><span>Move ship</span></div>
          <div><kbd>SPACE</kbd> / <kbd>F</kbd> / <kbd>J</kbd><span>Radial Pulse (${fmtSec(GAME_CONFIG.attackCooldownTicks)} CD)</span></div>
          <div><kbd>SHIFT</kbd> / <kbd>K</kbd><span>Dash burst (${fmtSec(GAME_CONFIG.dashCooldownTicks)} CD)</span></div>
          <div><kbd>E</kbd> / <kbd>Q</kbd> / <kbd>L</kbd><span>Active Ability</span></div>
          <div><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd><span>Draft ability card</span></div>
          <div><kbd>ESC</kbd> / <kbd>P</kbd><span>Pause / resume</span></div>
        </div>
      </div>

      <div class="guide-block">
        <h3>PORTRAIT &amp; LANDSCAPE SUPPORT</h3>
        <ul class="brief-list">
          <li><span class="brief-ico t-em">${UI_ICONS.rotatePhone(14)}</span><span><strong>Two Full Orientations:</strong> Play in <strong>Portrait</strong> (big arena above stacked 2-tier thumb controls) or rotate to <strong>Landscape</strong> (centered square arena with Joystick and action cluster on opposite sides).</span></li>
          <li><span class="brief-ico t-am">${UI_ICONS.sliders(14)}</span><span><strong>Custom HUD Editor:</strong> Open <strong>CONFIG → Customize Controls</strong> to drag Joystick, Pulse, Dash, and Ability anywhere (over or outside the arena), tune size &amp; opacity, test multitouch live, and save separate <strong>Portrait</strong> and <strong>Landscape</strong> profiles.</span></li>
          <li><span class="brief-ico t-em">${UI_ICONS.play(13)}</span><span><strong>Simultaneous Input &amp; Cooldown Rings:</strong> Move with the circular joystick while tapping <strong>PULSE</strong>, <strong>DASH</strong>, and your active <strong>ABILITY</strong> independently. Circular SVG arcs track cooldown recovery live.</span></li>
          <li><span class="brief-ico t-sl">${UI_ICONS.settings(13)}</span><span><strong>Safe Areas &amp; Left-Handed:</strong> Layouts store normalized coordinates so they adapt across screen sizes, stay inside safe areas, warn on overlapping targets, and mirror cleanly with <strong>Left-Handed</strong> mode.</span></li>
          <li><span class="brief-ico t-em">${UI_ICONS.shield(13)}</span><span><strong>Orientation Safety:</strong> Rotating mid-run resizes the arena and clears stale touch pointers without restarting, losing HP, resetting timers, or corrupting replay data.</span></li>
        </ul>
      </div>

      <div class="guide-block">
        <h3>ABILITY SLOTS</h3>
        <div class="guide-grid-2">
          <div class="guide-stat-box">
            <span class="g-lbl t-em">ACTIVE SLOT (MAX 1)</span>
            <p>Bound to the extra <strong>ABILITY</strong> button / <kbd>E</kbd>. Picking another active ability replaces the current one so mobile controls stay uncluttered.</p>
          </div>
          <div class="guide-stat-box">
            <span class="g-lbl t-am">PASSIVE SLOTS (STACK)</span>
            <p><strong>Magnetic Field</strong> and <strong>Reflect</strong> trigger automatically alongside your active ability. Magnetic Field stacks pull range.</p>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderAbilitiesSection(): string {
  const cards = ALL_ABILITY_IDS.map((id) => {
    const def = ABILITY_REGISTRY[id];
    const stats = buildAbilityStats(def)
      .map((s) => `<span class="guide-pill">${escapeHtml(s)}</span>`)
      .join('');
    const replayBadge = def.offensive
      ? `<span class="guide-replay-tag">REPLAYED BY ECHOES</span>`
      : '';
    return `
      <article class="guide-entry" style="--entry-accent: ${escapeHtml(def.accent)}">
        <div class="guide-entry-head">
          <span class="guide-entry-ico">${ABILITY_ICONS[id](18)}</span>
          <div class="guide-entry-title">
            <strong>${escapeHtml(def.name)}</strong>
            <span class="guide-entry-kind">${escapeHtml(def.tag)}</span>
          </div>
          ${replayBadge}
        </div>
        <div class="guide-demo">${renderAbilityDemo(id, def.accent)}</div>
        <p class="guide-entry-desc">${escapeHtml(def.description)}</p>
        <div class="guide-pills">${stats}</div>
        <div class="guide-entry-meta">
          <span><strong>Trade-off:</strong> ${escapeHtml(def.tradeoff)}</span>
          <span><strong>Tip:</strong> ${escapeHtml(ABILITY_STRATEGY[id])}</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <div class="guide-section">
      <p class="guide-intro">All <strong>${ALL_ABILITY_IDS.length}</strong> abilities generated directly from <code>ABILITY_REGISTRY</code>. Draft 1 of 3 after clearing each timeline.</p>
      <div class="guide-card-grid">${cards}</div>
    </div>
  `;
}

function renderAnomaliesSection(): string {
  const cards = ALL_ANOMALY_IDS.map((id) => {
    const def = ANOMALY_REGISTRY[id];
    const stats = buildAnomalyStats(def)
      .map((s) => `<span class="guide-pill">${escapeHtml(s)}</span>`)
      .join('');
    return `
      <article class="guide-entry" style="--entry-accent: ${escapeHtml(def.accent)}">
        <div class="guide-entry-head">
          <span class="guide-entry-ico">${ANOMALY_ICONS[id](18)}</span>
          <div class="guide-entry-title">
            <strong>${escapeHtml(def.name)}</strong>
            <span class="guide-entry-kind">TIMELINE 2–6</span>
          </div>
        </div>
        <div class="guide-demo">${renderAnomalyDemo(id, def.accent)}</div>
        <p class="guide-entry-desc">${escapeHtml(def.description)}</p>
        <div class="guide-pills">${stats}</div>
        <div class="guide-entry-meta">
          <span><strong>Counter:</strong> ${escapeHtml(STRATEGY_TIPS[id])}</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <div class="guide-section">
      <p class="guide-intro">All <strong>${ALL_ANOMALY_IDS.length}</strong> anomalies generated directly from <code>ANOMALY_REGISTRY</code>. One random anomaly activates on every timeline after Timeline 1; shards always remain reachable.</p>
      <div class="guide-card-grid">${cards}</div>
    </div>
  `;
}

export function renderGuideSection(tab: GuideTabId): string {
  switch (tab) {
    case 'basics': return renderBasicsSection();
    case 'controls': return renderControlsSection();
    case 'abilities': return renderAbilitiesSection();
    case 'anomalies': return renderAnomaliesSection();
  }
}

export function renderGuideMarkup(activeTab: GuideTabId): string {
  const tabs: { id: GuideTabId; label: string }[] = [
    { id: 'basics', label: 'BASICS' },
    { id: 'controls', label: 'CONTROLS' },
    { id: 'abilities', label: 'ABILITIES' },
    { id: 'anomalies', label: 'ANOMALIES' },
  ];
  const tabsHtml = tabs
    .map(
      (t) =>
        `<button class="guide-tab${t.id === activeTab ? ' active' : ''}" type="button" role="tab" aria-selected="${t.id === activeTab}" data-guide-tab="${t.id}">${t.label}</button>`
    )
    .join('');

  return `
    <div class="blade guide-blade panel-enter">
      <div class="blade-head guide-head">
        <div>
          <span class="blade-kicker">CODEX // FIELD MANUAL</span>
          <h2>GUIDE</h2>
        </div>
        <button class="icon-close" type="button" data-action="back" aria-label="Back">${UI_ICONS.back(18)}</button>
      </div>
      <div class="guide-tabs" role="tablist" aria-label="Guide Sections">${tabsHtml}</div>
      <div class="guide-scroll" data-guide-scroll role="tabpanel">
        ${renderGuideSection(activeTab)}
      </div>
      <div class="guide-footer">
        <button class="blade-cta" type="button" data-action="back">RETURN TO LOBBY</button>
      </div>
    </div>
  `;
}
