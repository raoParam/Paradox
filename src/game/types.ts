export type GameScreen = 'menu' | 'playing' | 'paused' | 'victory' | 'gameover';

export type EndReason = 'survived' | 'hp_depleted' | 'missed_shards' | null;

export interface Vec2 {
  x: number;
  y: number;
}

export interface PlayerInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  attackPressed: boolean; // edge-triggered or held trigger consumed per tick
  dashPressed: boolean;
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
}

export interface TimelineRecording {
  timeline: number; // 1-indexed
  frames: RecordedFrame[];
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
  invulnTicks: number;
  spawnShieldTicks: number;
  hitFlashTicks: number;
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

export interface GameSettings {
  soundEnabled: boolean;
  volume: number; // 0..1
  screenShake: boolean;
  reducedMotion: boolean;
  leftHandedControls: boolean;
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
}

export interface GameStats {
  score: number;
  timelinesSurvived: number;
  currentTimeline: number;
  totalTimeSec: number;
  shardsCollectedTotal: number;
  shardsCollectedInTimeline: number;
  clonesDisabled: number;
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
  activeClones: number;
  disabledClones: number;
  spawnShieldActive: boolean;
  inTransition: boolean;
  score: number;
  stats: GameStats;
}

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
  transitionDurationTicks: 66, // 1.1s dramatic timeline shift
  maxFrameDt: 0.1, // spiral-of-death clamp

  // Objective
  shardsPerTimeline: 3,
  shardRadius: 15,
  shardPickupBonus: 8, // forgiving hitbox padding for crisp mobile feel

  // Player
  playerRadius: 18,
  playerMaxHp: 100,
  playerSpeed: 290,
  dashSpeed: 760,
  dashDurationTicks: 11,     // ~0.18s
  dashCooldownTicks: 78,     // 1.3s
  attackRadius: 132,
  attackDurationTicks: 16,   // ~0.27s
  attackCooldownTicks: 48,   // 0.8s
  hitInvulnTicks: 42,        // 0.7s
  spawnShieldTicks: 96,      // 1.6s

  // Clones
  cloneRadius: 18,
  cloneContactDamage: 15,
  cloneAttackDamage: 22,
  cloneStunTicks: 138,       // 2.3s disabled damage without stopping replay
  cloneTrailLength: 10,

  // Scoring
  scorePerShard: 150,
  scorePerCloneStun: 100,
  scorePerTimelineClear: 400,
  scorePerVictoryHpBonus: 10,
} as const;
