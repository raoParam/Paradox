export type GameScreen =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'ability_choice'
  | 'victory'
  | 'gameover';

export type EndReason = 'survived' | 'hp_depleted' | 'missed_shards' | null;

export type AbilityId =
  | 'rewind'
  | 'time_freeze'
  | 'ghost_mode'
  | 'magnetic_field'
  | 'laser_beam'
  | 'time_bomb'
  | 'teleport'
  | 'reflect';

export type OffensiveAbilityId = 'laser_beam' | 'time_bomb';

export type AnomalyId =
  | 'black_hole'
  | 'darkness'
  | 'shrinking_arena'
  | 'frozen_ground'
  | 'meteor_shower'
  | 'glitch_portals';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PlayerInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  attackPressed: boolean;
  dashPressed: boolean;
  abilityPressed?: boolean;
}

/**
 * Snapshot of an offensive ability event captured at record time.
 * Past clones ALWAYS replay these exact historical parameters instead of current upgrades.
 */
export interface RecordedAbilityEvent {
  abilityId: OffensiveAbilityId;
  x: number;
  y: number;
  angle: number;
  range?: number;
  width?: number;
  durationTicks?: number;
  fuseTicks?: number;
  blastRadius?: number;
  damage: number;
  stunTicks: number;
}

export interface RecordedFrame {
  tick: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  isDashing: boolean;
  dashTriggered: boolean;
  attackTriggered: boolean;
  abilityEvent?: RecordedAbilityEvent;
}

export interface TimelineRecording {
  timeline: number; // 1-indexed
  frames: RecordedFrame[];
}

export interface PlayerHistoryPoint {
  x: number;
  y: number;
  angle: number;
  hp: number;
}

export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  dashTicks: number;
  dashCooldownTicks: number;
  dashDirX: number;
  dashDirY: number;
  attackCooldownTicks: number;
  abilityCooldownTicks: number;
  abilityCooldownMaxTicks: number;
  invulnTicks: number;
  spawnShieldTicks: number;
  hitFlashTicks: number;
  ghostTicks: number;
  reflectCooldownTicks: number;
  reflectReady: boolean;
}

export interface CloneEntity {
  id: number;
  sourceTimeline: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  isDashing: boolean;
  stunTicks: number;
  hitFlashTicks: number;
  active: boolean;
  trail: Vec2[];
  nearMissCooldownTicks: number;
  color: string;
}

export interface EnergyWave {
  id: number;
  owner: 'player' | 'clone';
  sourceCloneId?: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  ageTicks: number;
  durationTicks: number;
  hitIds: Set<number>;
  suppressed: boolean;
  reflected?: boolean;
}

export interface LaserBeamEntity {
  id: number;
  owner: 'player' | 'clone';
  sourceCloneId?: number;
  x: number;
  y: number;
  angle: number;
  range: number;
  width: number;
  damage: number;
  stunTicks: number;
  ageTicks: number;
  durationTicks: number;
  hitIds: Set<number>;
  suppressed: boolean;
}

export interface TimeBombEntity {
  id: number;
  owner: 'player' | 'clone';
  sourceCloneId?: number;
  x: number;
  y: number;
  blastRadius: number;
  fuseTicks: number;
  maxFuseTicks: number;
  detonated: boolean;
  blastAgeTicks: number;
  blastDurationTicks: number;
  damage: number;
  stunTicks: number;
  hitIds: Set<number>;
  suppressed: boolean;
}

export interface MeteorStrike {
  id: number;
  x: number;
  y: number;
  radius: number;
  warnTicks: number;
  maxWarnTicks: number;
  impacted: boolean;
  impactAgeTicks: number;
  impactDurationTicks: number;
  hitPlayer: boolean;
}

export interface GlitchPortalPair {
  a: Vec2;
  b: Vec2;
  radius: number;
  cooldownTicks: number;
}

export interface EnergyShard {
  id: number;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  pulseOffset: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface AbilityCardOption {
  id: AbilityId;
  name: string;
  kind: 'active' | 'passive';
  icon: string;
  tag: string;
  description: string;
  tradeoff: string;
  accent: string;
  cooldownLabel?: string;
}

export interface AnomalyAnnouncement {
  id: AnomalyId;
  name: string;
  description: string;
  accent: string;
  icon: string;
}

export interface GameSettings {
  soundEnabled: boolean;
  volume: number; // 0..1
  screenShake: boolean;
  reducedMotion: boolean;
  leftHandedControls: boolean;
  vibrationEnabled: boolean;
  lowEffects: boolean;
}

export interface HighScoreEntry {
  id: string;
  score: number;
  timelinesSurvived: number;
  totalTimeSec: number;
  shardsCollected: number;
  clonesDisabled: number;
  victory: boolean;
  dateIso: string;
  levelId?: string;
  levelName?: string;
  totalTimelines?: number;
}

export interface GameStats {
  score: number;
  timelinesSurvived: number;
  currentTimeline: number;
  totalTimeSec: number;
  shardsCollectedTotal: number;
  shardsCollectedInTimeline: number;
  clonesDisabled: number;
  nearMisses: number;
  maxCombo: number;
  abilitiesUsed: number;
  damageTaken: number;
  dashesUsed: number;
  attacksUsed: number;
  hpRemaining: number;
  endReason: EndReason;
  newHighScore: boolean;
}

export interface HudSnapshot {
  screen: GameScreen;
  hp: number;
  maxHp: number;
  timeline: number;
  totalTimelines: number;
  timeRemainingSec: number;
  timelineDurationSec: number;
  totalElapsedSec: number;
  shardsCollected: number;
  shardsRequired: number;
  attackCooldownRatio: number; // 0 ready, 1 full cooldown
  dashCooldownRatio: number;   // 0 ready, 1 full cooldown
  activeAbilityId: AbilityId | null;
  activeAbilityName: string;
  activeAbilityIcon: string;
  activeAbilityAccent: string;
  activeAbilityCooldownRatio: number;
  activeAbilityDurationRatio: number;
  passiveAbilities: AbilityId[];
  reflectReady: boolean;
  activeAnomaly: AnomalyAnnouncement | null;
  abilityChoices: AbilityCardOption[];
  cursedChoices?: Array<{
    id: string;
    name: string;
    kind: 'active' | 'passive';
    accent: string;
    effectText: string;
    drawbackText: string;
  }>;
  cursedAbilityId?: string | null;
  cursedAbilityName?: string;
  cursedAbilityAccent?: string;
  cursedCooldownRatio?: number;
  cursedVulnerable?: boolean;
  timeDebtAvailable?: boolean;
  timeDebtUsesLeft?: number;
  timeDebtHpCost?: number;
  timeDebtBonusSec?: number;
  lastChanceSecRemaining?: number;
  bossActive?: boolean;
  bossHp?: number;
  bossMaxHp?: number;
  bossPhase?: number;
  combo: number;
  activeClones: number;
  disabledClones: number;
  spawnShieldActive: boolean;
  timeFrozen: boolean;
  ghostActive: boolean;
  inTransition: boolean;
  countdownValue: number; // 3, 2, 1, or 0 when live
  score: number;
  levelId?: string;
  levelName?: string;
  isCampaign?: boolean;
  stats: GameStats;
}

export const CLONE_PALETTE = [
  '#ff2e55', // T1 — Crimson
  '#ff6b35', // T2 — Vermilion
  '#f43f5e', // T3 — Rose Red
  '#e879f9', // T4 — Magenta Pulse
  '#fb7185', // T5 — Coral Echo
] as const;

export const GAME_CONFIG = {
  // Arena logical dimensions (square maximizes both mobile portrait and desktop landscape)
  arenaWidth: 860,
  arenaHeight: 860,
  arenaMargin: 28,

  // Timing
  fixedDt: 1 / 60,
  ticksPerSecond: 60,
  timelineDurationSec: 15,
  ticksPerTimeline: 15 * 60, // 900 ticks
  totalTimelines: 6,
  transitionDurationTicks: 66, // 1.1s anomaly/timeline banner
  countdownTicksPerBeat: 26,   // ~0.43s per 3-2-1 beat (~1.3s total)
  maxFrameDt: 0.1,

  // Objective
  shardsPerTimeline: 3,
  shardRadius: 15,
  shardPickupBonus: 9,
  comboWindowTicks: 210, // 3.5s combo window

  // Player
  playerRadius: 18,
  playerMaxHp: 100,
  playerSpeed: 290,
  dashSpeed: 760,
  dashDurationTicks: 11,
  dashCooldownTicks: 78, // 1.3s
  attackRadius: 132,
  attackDurationTicks: 16,
  attackCooldownTicks: 48, // 0.8s
  hitInvulnTicks: 42,      // 0.7s
  spawnShieldTicks: 96,    // 1.6s

  // Clones
  cloneRadius: 18,
  cloneContactDamage: 15,
  cloneAttackDamage: 22,
  cloneStunTicks: 138, // 2.3s disabled damage without stopping replay
  cloneTrailLength: 10,

  // Near miss
  nearMissPadding: 26,
  nearMissCooldownTicks: 84, // 1.4s per clone

  // Scoring
  scorePerShard: 150,
  scorePerComboBonus: 75,
  scorePerNearMiss: 50,
  scorePerCloneStun: 100,
  scorePerTimelineClear: 400,
  scorePerVictoryHpBonus: 10,

  // Low-end Android particle budget
  maxParticles: 150,
} as const;
