import { createRegistry } from './content/registry.ts';
import type { AbilityCardOption, AbilityId, OffensiveAbilityId } from './types.ts';

export interface AbilityDefinition extends AbilityCardOption {
  cooldownTicks: number;
  durationTicks: number;
  offensive?: boolean;
  // Default offensive parameters captured into RecordedAbilityEvent for historical replay accuracy
  range?: number;
  width?: number;
  beamDurationTicks?: number;
  fuseTicks?: number;
  blastRadius?: number;
  damage?: number;
  stunTicks?: number;
  teleportDistance?: number;
  rewindTicks?: number;
  rewindHeal?: number;
  magnetRange?: number;
  magnetPull?: number;
  reflectCooldownTicks?: number;
  weight: number;
}

export const ABILITY_REGISTRY: Readonly<Record<AbilityId, AbilityDefinition>> = {
  rewind: {
    id: 'rewind',
    name: 'Rewind',
    kind: 'active',
    icon: '↺',
    tag: 'ACTIVE',
    description: 'Snap back to your position from 1.8s ago and recover up to 12 HP.',
    tradeoff: '6.5s cooldown',
    accent: '#38bdf8',
    cooldownLabel: '6.5s CD',
    cooldownTicks: 390,
    durationTicks: 0,
    rewindTicks: 108,
    rewindHeal: 12,
    weight: 1.0,
  },
  time_freeze: {
    id: 'time_freeze',
    name: 'Time Freeze',
    kind: 'active',
    icon: '❄',
    tag: 'ACTIVE',
    description: 'Pause all clone replays & meteors for 2.4s while you move freely.',
    tradeoff: '7.5s cooldown',
    accent: '#67e8f9',
    cooldownLabel: '7.5s CD',
    cooldownTicks: 450,
    durationTicks: 144,
    weight: 1.0,
  },
  ghost_mode: {
    id: 'ghost_mode',
    name: 'Ghost Mode',
    kind: 'active',
    icon: '◈',
    tag: 'ACTIVE',
    description: 'Phase through clones & hazards for 2.0s with +12% speed.',
    tradeoff: 'Cannot stun while phased',
    accent: '#c4b5fd',
    cooldownLabel: '6.0s CD',
    cooldownTicks: 360,
    durationTicks: 120,
    weight: 1.0,
  },
  magnetic_field: {
    id: 'magnetic_field',
    name: 'Magnetic Field',
    kind: 'passive',
    icon: '◎',
    tag: 'PASSIVE',
    description: 'Pulls amber shards within 220px toward you. Stacks range.',
    tradeoff: '+10% Pulse cooldown',
    accent: '#fbbf24',
    cooldownTicks: 0,
    durationTicks: 0,
    magnetRange: 220,
    magnetPull: 210,
    weight: 1.15,
  },
  laser_beam: {
    id: 'laser_beam',
    name: 'Laser Beam',
    kind: 'active',
    icon: '━',
    tag: 'OFFENSIVE',
    description: 'Fire a piercing beam that stuns clones along its path for 2.8s.',
    tradeoff: 'Replayed by past selves',
    accent: '#00f5a0',
    cooldownLabel: '3.4s CD',
    cooldownTicks: 204,
    durationTicks: 0,
    offensive: true,
    range: 370,
    width: 24,
    beamDurationTicks: 18,
    damage: 20,
    stunTicks: 168,
    weight: 1.1,
  },
  time_bomb: {
    id: 'time_bomb',
    name: 'Time Bomb',
    kind: 'active',
    icon: '◉',
    tag: 'OFFENSIVE',
    description: 'Drop a chrono-mine that blasts after 1.2s, stunning clones for 3.0s.',
    tradeoff: 'Replayed by past selves',
    accent: '#fb7185',
    cooldownLabel: '4.8s CD',
    cooldownTicks: 288,
    durationTicks: 0,
    offensive: true,
    fuseTicks: 72,
    blastRadius: 148,
    damage: 24,
    stunTicks: 180,
    weight: 1.05,
  },
  teleport: {
    id: 'teleport',
    name: 'Teleport',
    kind: 'active',
    icon: '✦',
    tag: 'ACTIVE',
    description: 'Blink 215px in your facing direction with brief arrival protection.',
    tradeoff: '4.2s cooldown',
    accent: '#22d3ee',
    cooldownLabel: '4.2s CD',
    cooldownTicks: 252,
    durationTicks: 0,
    teleportDistance: 215,
    weight: 1.0,
  },
  reflect: {
    id: 'reflect',
    name: 'Reflect',
    kind: 'passive',
    icon: '⬡',
    tag: 'PASSIVE',
    description: 'Auto-reflects a clone wave, beam, or bomb every 4.5s to stun its caster.',
    tradeoff: '-12% Pulse radius',
    accent: '#a7f3d0',
    cooldownTicks: 0,
    durationTicks: 0,
    reflectCooldownTicks: 270,
    weight: 1.1,
  },
};

export const abilityRegistry = createRegistry<AbilityId, AbilityDefinition>(
  'abilities',
  Object.values(ABILITY_REGISTRY)
);

export const ALL_ABILITY_IDS: readonly AbilityId[] = abilityRegistry.ids();

export function getAbilityDefinition(id: AbilityId): AbilityDefinition {
  return abilityRegistry.get(id);
}

export function isOffensiveAbility(id: AbilityId): id is OffensiveAbilityId {
  return id === 'laser_beam' || id === 'time_bomb';
}

export function pickRandomAbilityCards(
  count: number,
  rng: () => number,
  hasActiveAbility: boolean,
  allowedPool?: readonly AbilityId[]
): AbilityCardOption[] {
  if (allowedPool !== undefined && allowedPool.length === 0) return [];
  const pool = allowedPool !== undefined ? [...allowedPool] : [...ALL_ABILITY_IDS];
  const picked: AbilityDefinition[] = [];

  while (picked.length < count && pool.length > 0) {
    // Slightly boost active abilities if player has none equipped yet
    const weights = pool.map((id) => {
      const def = ABILITY_REGISTRY[id];
      const boost = !hasActiveAbility && def.kind === 'active' && picked.length === 0 ? 1.8 : 1;
      return def.weight * boost;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) {
      r -= weights[idx];
      if (r <= 0) break;
    }
    const chosenId = pool.splice(idx, 1)[0];
    picked.push(ABILITY_REGISTRY[chosenId]);
  }

  return picked.map((d) => ({
    id: d.id,
    name: d.name,
    kind: d.kind,
    icon: d.icon,
    tag: d.tag,
    description: d.description,
    tradeoff: d.tradeoff,
    accent: d.accent,
    cooldownLabel: d.cooldownLabel,
  }));
}
