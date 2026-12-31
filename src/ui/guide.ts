import { ABILITY_REGISTRY, ALL_ABILITY_IDS, type AbilityDefinition } from '../game/abilities.ts';
import { ANOMALY_REGISTRY, ALL_ANOMALY_IDS, type AnomalyDefinition } from '../game/anomalies.ts';
import { CURSED_ABILITIES, FRACTURE_MECHANICS } from '../game/content/fracture.ts';
import { GAME_CONFIG, type AbilityId, type AnomalyId } from '../game/types.ts';
import { ABILITY_ICONS, ANOMALY_ICONS, UI_ICONS } from './icons.ts';

export type GuideTabId = 'basics' | 'controls' | 'abilities' | 'anomalies';

const STRATEGY_TIPS: Readonly<Record<AnomalyId, string>> = {
  black_hole: 'Circle around the outer edge and save Dash to break free if the center starts pulling you in.',
  darkness: 'Watch for the warm shard glow outside your light beam and keep Pulse ready for close echoes.',
  shrinking_arena: 'Grab edge shards early before the walls close in, then save escape tools for tight corners.',
  frozen_ground: 'Ease off turns a moment early and tap Dash to snap cleanly out of a slide.',
  meteor_shower: 'Keep moving out of red warning rings and lure chasing echoes straight into incoming strikes.',
  glitch_portals: 'Spot both portals right away — they give you an instant escape when echoes trap you.',
};

const ABILITY_STRATEGY: Readonly<Record<AbilityId, string>> = {
  rewind: 'Trigger right after taking a hit or diving for a risky shard to snap back to safety and recover HP.',
  time_freeze: 'Save for busy later timelines — freeze echoes and meteors to grab final shards cleanly.',
  ghost_mode: 'Slip straight through echoes and hazards, then keep Pulse ready for when you turn solid again.',
  magnetic_field: 'Collect shards effortlessly while moving fast; keep a little extra space since Pulse cools slower.',
  laser_beam: 'Line up long shots carefully — your future echo will fire that same beam right back at you.',
  time_bomb: 'Drop mines in crowded lanes, not in safe spots you plan to visit on the next timeline.',
  teleport: 'Aim toward open floor before blinking so you arrive past clustered echoes with brief protection.',
  reflect: 'Great insurance against surprise beams, blasts, and waves in tense late timelines.',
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
  if (def.cooldownTicks > 0) pills.push(`Cooldown ${fmtSec(def.cooldownTicks)}`);
  if (def.reflectCooldownTicks) pills.push(`Cooldown ${fmtSec(def.reflectCooldownTicks)}`);
  if (def.durationTicks > 0) pills.push(`Lasts ${fmtSec(def.durationTicks)}`);
  if (def.beamDurationTicks) pills.push(`Beam ${fmtSec(def.beamDurationTicks)}`);
  if (def.fuseTicks) pills.push(`Fuse ${fmtSec(def.fuseTicks)}`);
  if (def.stunTicks) pills.push(`Stuns ${fmtSec(def.stunTicks)}`);
  if (def.rewindTicks) pills.push(`Rewinds ${fmtSec(def.rewindTicks)}`);
  if (def.rewindHeal) pills.push(`Heals +${def.rewindHeal} HP`);
  if (def.magnetRange) pills.push('Auto-pull');
  if (def.damage) pills.push(`${def.damage} damage`);
  return pills;
}

function buildAnomalyStats(def: AnomalyDefinition): string[] {
  const pills: string[] = [];
  if (def.blackHolePullSpeed) pills.push('Inward pull');
  if (def.darknessRadius) pills.push('Limited vision');
  if (def.shrinkMaxInset) pills.push('Closing walls');
  if (def.iceDrag) pills.push('Slippery turns');
  if (def.meteorIntervalTicks) pills.push(`Every ${fmtSec(def.meteorIntervalTicks)}`);
  if (def.meteorWarnTicks) pills.push(`Warning ${fmtSec(def.meteorWarnTicks)}`);
  if (def.meteorDamage) pills.push(`${def.meteorDamage} damage`);
  if (def.portalCooldownTicks) pills.push(`Reuse ${fmtSec(def.portalCooldownTicks)}`);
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
  const s = level.timeline.shardsPerTimeline;
  return `
    <div class="guide-section">
      <div class="guide-block">
        <h3>HOW TO WIN</h3>
        <p>Outlast <strong>${level.timeline.totalTimelines} timelines</strong> in a row. Each timeline gives you <strong>${level.timeline.durationSec}s</strong> to grab all <strong>${s} energy shard${s === 1 ? '' : 's'}</strong>. Every timeline you finish becomes a new challenge: your past run comes back to hunt you as a glowing echo.</p>
        <p style="margin-top:8px;opacity:0.86"><strong>Campaign</strong> takes you through 20 handcrafted stages across Awakening and Reality Fracture. <strong>Classic</strong> drops you straight into the signature 6-timeline arcade showdown.</p>
      </div>

      <div class="guide-grid-2">
        <div class="guide-stat-box">
          <span class="g-lbl t-em">TO VICTORY</span>
          <p>Collect every shard in all ${level.timeline.totalTimelines} timelines with HP left. Extra HP turns into bonus score at the finish.</p>
        </div>
        <div class="guide-stat-box danger">
          <span class="g-lbl t-cr">DEFEAT</span>
          <p>Running out of <strong>HP</strong> or letting the timer hit zero before grabbing the final shard ends the run.</p>
        </div>
      </div>

      <div class="guide-block">
        <h3>WHAT TO KNOW</h3>
        <ul class="brief-list">
          <li><span class="brief-ico t-em">${UI_ICONS.shield(14)}</span><span><strong>Your HP Carries Over:</strong> Damage stays with you across timelines, so play clean early. You get a brief safety shield at the start of each timeline and right after taking a hit.</span></li>
          <li><span class="brief-ico t-cr">${UI_ICONS.echo(15)}</span><span><strong>You Fight Your Past Self:</strong> Every echo repeats your exact moves, dashes, pulses, and offensive abilities from that timeline. Clean routes make later rounds much easier to read.</span></li>
          <li><span class="brief-ico t-am">${UI_ICONS.bolt(14)}</span><span><strong>Stun to Create Space:</strong> Bumping an echo hurts, and echo attacks hit even harder. Landing a Pulse briefly stuns an echo so you can dash straight past it safely.</span></li>
        </ul>
      </div>

      <div class="guide-block">
        <h3>SCORING &amp; COMBOS</h3>
        <div class="guide-score-table">
          <div><span>Grab a Shard</span><strong class="t-am">+${level.scoring.perShard}</strong></div>
          <div><span>Quick Chain Bonus</span><strong class="t-am">+${level.scoring.perComboBonus}</strong></div>
          <div><span>Close Call (Near-Miss)</span><strong class="t-em">+${level.scoring.perNearMiss}</strong></div>
          <div><span>Stun an Echo</span><strong class="t-em">+${level.scoring.perCloneStun}</strong></div>
          <div><span>Clear a Timeline</span><strong class="t-em">+${level.scoring.perTimelineClear}</strong></div>
          <div><span>Remaining HP Bonus</span><strong class="t-em">+${level.scoring.perVictoryHpBonus}/HP</strong></div>
        </div>
      </div>

      <div class="guide-block">
        <h3>CHAPTER 2 TWISTS</h3>
        <ul class="brief-list">
          ${FRACTURE_MECHANICS.map(
            (m) => `<li><span class="brief-ico" style="color:${m.accent}">◆</span><span><strong>${m.name}:</strong> ${m.id === 'paradox_boss' ? 'A three-phase boss built from your own past runs.' : m.description}</span></li>`
          ).join('')}
        </ul>
      </div>

      <div class="guide-block">
        <h3>HIGH-RISK CURSED POWERS</h3>
        <ul class="brief-list">
          ${CURSED_ABILITIES.map(
            (c) => `<li><span class="brief-ico" style="color:${c.accent}">✦</span><span><strong>${c.name} (${c.kind.toUpperCase()}):</strong> ${c.effectText} <em style="color:#fb7185">Cost: ${c.drawbackText}</em></span></li>`
          ).join('')}
        </ul>
      </div>

      <div class="guide-block">
        <h3>SURVIVAL STRATEGY</h3>
        <ul class="brief-list">
          <li><span class="brief-ico t-em">${UI_ICONS.play(13)}</span><span><strong>Think one timeline ahead:</strong> Smooth, wide loops early on mean predictable echoes you can easily outmaneuver later.</span></li>
          <li><span class="brief-ico t-am">${UI_ICONS.shard(13)}</span><span><strong>Chain shards together:</strong> Grabbing the next shard quickly builds your combo and beats the clock with time to spare.</span></li>
          <li><span class="brief-ico t-cr">${UI_ICONS.warning(13)}</span><span><strong>Stun and run:</strong> You don't need to fight every echo — Pulse opens a safe lane so you can steal the final shard and escape.</span></li>
        </ul>
      </div>
    </div>
  `;
}

function renderControlsSection(): string {
  return `
    <div class="guide-section">
      <div class="guide-block">
        <h3>KEYBOARD CONTROLS</h3>
        <div class="guide-key-grid">
          <div><kbd>WASD</kbd> / <kbd>ARROWS</kbd><span>Steer your ship</span></div>
          <div><kbd>SPACE</kbd> / <kbd>F</kbd> / <kbd>J</kbd><span>Pulse (${fmtSec(GAME_CONFIG.attackCooldownTicks)} cooldown)</span></div>
          <div><kbd>SHIFT</kbd> / <kbd>K</kbd><span>Dash (${fmtSec(GAME_CONFIG.dashCooldownTicks)} cooldown)</span></div>
          <div><kbd>E</kbd> / <kbd>Q</kbd> / <kbd>L</kbd><span>Use active ability</span></div>
          <div><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd><span>Pick ability card</span></div>
          <div><kbd>ESC</kbd> / <kbd>P</kbd><span>Pause / resume</span></div>
        </div>
      </div>

      <div class="guide-block">
        <h3>TOUCH &amp; MOBILE</h3>
        <ul class="brief-list">
          <li><span class="brief-ico t-em">${UI_ICONS.rotatePhone(14)}</span><span><strong>Play Your Way:</strong> Use landscape for the widest view with the joystick on one side and action buttons on the other. Rotating mid-run pauses cleanly so you never lose progress.</span></li>
          <li><span class="brief-ico t-am">${UI_ICONS.sliders(14)}</span><span><strong>Move Buttons Anywhere:</strong> Open <strong>Settings → Customize Controls</strong> to reposition and resize the joystick, Pulse, Dash, and Ability buttons to fit your hands.</span></li>
          <li><span class="brief-ico t-em">${UI_ICONS.play(13)}</span><span><strong>Watch the Rings:</strong> Steer with your thumb while tapping Pulse, Dash, and Ability freely. Each button shows a glowing ring as it recharges.</span></li>
          <li><span class="brief-ico t-sl">${UI_ICONS.settings(13)}</span><span><strong>Left-Handed Option:</strong> Flip the entire control layout effortlessly in Settings.</span></li>
        </ul>
      </div>

      <div class="guide-block">
        <h3>ABILITY SLOTS</h3>
        <div class="guide-grid-2">
          <div class="guide-stat-box">
            <span class="g-lbl t-em">ACTIVE SLOT (1)</span>
            <p>Triggered with the <strong>ABILITY</strong> button or <kbd>E</kbd>. Picking a new active power replaces your current one to keep controls crisp.</p>
          </div>
          <div class="guide-stat-box">
            <span class="g-lbl t-am">PASSIVE SLOTS</span>
            <p><strong>Magnetic Field</strong> and <strong>Reflect</strong> work automatically alongside your active ability, and Magnetic Field stacks even stronger.</p>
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
          <span><strong>How to use:</strong> ${escapeHtml(ABILITY_STRATEGY[id])}</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <div class="guide-section">
      <p class="guide-intro">Pick 1 of 3 powers between timelines to shape your run. Offensive powers make you deadlier — and your future echoes deadlier too.</p>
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
            <span class="guide-entry-kind">ARENA HAZARD</span>
          </div>
        </div>
        <div class="guide-demo">${renderAnomalyDemo(id, def.accent)}</div>
        <p class="guide-entry-desc">${escapeHtml(def.description)}</p>
        <div class="guide-pills">${stats}</div>
        <div class="guide-entry-meta">
          <span><strong>How to survive:</strong> ${escapeHtml(STRATEGY_TIPS[id])}</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <div class="guide-section">
      <p class="guide-intro">After Timeline 1, the arena twists with a hazard each round. Shards always stay reachable — read the threat and adapt your route.</p>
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
  const tabs: { id: GuideTabId; label: string; icon: string }[] = [
    { id: 'basics', label: 'BASICS', icon: UI_ICONS.compass(13) },
    { id: 'controls', label: 'CONTROLS', icon: UI_ICONS.controls(13) },
    { id: 'abilities', label: 'ABILITIES', icon: UI_ICONS.bolt(13) },
    { id: 'anomalies', label: 'HAZARDS', icon: UI_ICONS.warning(13) },
  ];
  const tabsHtml = tabs
    .map(
      (t) =>
        `<button class="guide-tab${t.id === activeTab ? ' active' : ''}" type="button" role="tab" aria-selected="${t.id === activeTab}" data-guide-tab="${t.id}">${t.icon}<span>${t.label}</span></button>`
    )
    .join('');

  return `
    <div class="blade guide-blade guide-compact panel-enter">
      <div class="guide-topbar">
        <div class="guide-brand">
          <h2>GUIDE</h2>
        </div>
        <div class="guide-tabs" role="tablist" aria-label="Guide Sections">${tabsHtml}</div>
        <button class="guide-intro-btn" type="button" data-guide-replay-intro aria-label="Replay quick intro">${UI_ICONS.play(11)}<span>INTRO</span></button>
        <button class="icon-close guide-close-btn" type="button" data-action="back" aria-label="Back to Lobby">${UI_ICONS.back(16)}</button>
      </div>
      <div class="guide-scroll" data-guide-scroll role="tabpanel">
        ${renderGuideSection(activeTab)}
      </div>
    </div>
  `;
}
