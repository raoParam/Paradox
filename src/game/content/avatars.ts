import { loadUnifiedSave, tryUpdateUnifiedSave } from '../persistence/schema.ts';

export interface ProfileAvatarDef {
  readonly id: string;
  readonly name: string;
  readonly accent: string;
  readonly bg: string;
  readonly svg: string;
}

/**
 * Lightweight, locally bundled, license-safe vector profile avatars
 * (completely independent of equipped gameplay ships).
 */
export const PROFILE_AVATARS: readonly ProfileAvatarDef[] = Object.freeze([
  {
    id: 'pilot-prime',
    name: 'Prime',
    accent: '#00f5a0',
    bg: '#071b18',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="20" stroke="#00f5a0" stroke-width="2" stroke-opacity="0.4"/><path d="M24 10L34 22L24 38L14 22L24 10Z" fill="#00f5a0" fill-opacity="0.22" stroke="#00f5a0" stroke-width="2"/><circle cx="24" cy="22" r="4" fill="#e6fff5"/></svg>',
  },
  {
    id: 'echo-sentinel',
    name: 'Sentinel',
    accent: '#ff2e55',
    bg: '#1c0910',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="28" height="28" rx="8" stroke="#ff2e55" stroke-width="2" stroke-opacity="0.45"/><path d="M16 19H32L29 27H19L16 19Z" fill="#ff2e55" fill-opacity="0.28" stroke="#ff2e55" stroke-width="2"/><circle cx="20" cy="23" r="1.8" fill="#ffe4e9"/><circle cx="28" cy="23" r="1.8" fill="#ffe4e9"/><path d="M19 32H29" stroke="#ff6b86" stroke-width="2" stroke-linecap="round"/></svg>',
  },
  {
    id: 'prism-nomad',
    name: 'Nomad',
    accent: '#38bdf8',
    bg: '#071624',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><polygon points="24,6 40,24 24,42 8,24" stroke="#38bdf8" stroke-width="2" stroke-opacity="0.45" fill="#38bdf8" fill-opacity="0.08"/><polygon points="24,13 33,24 24,35 15,24" stroke="#7dd3fc" stroke-width="2" fill="#38bdf8" fill-opacity="0.2"/><circle cx="24" cy="24" r="3" fill="#f0f9ff"/></svg>',
  },
  {
    id: 'solar-ace',
    name: 'Solar',
    accent: '#fbbf24',
    bg: '#1d1506',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="16" stroke="#fbbf24" stroke-width="2" stroke-dasharray="6 4"/><circle cx="24" cy="24" r="9" fill="#fbbf24" fill-opacity="0.28" stroke="#fbbf24" stroke-width="2"/><path d="M24 11V14M24 34V37M11 24H14M34 24H37" stroke="#fef08a" stroke-width="2" stroke-linecap="round"/></svg>',
  },
  {
    id: 'void-runner',
    name: 'Void',
    accent: '#a855f7',
    bg: '#140822',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="18" stroke="#a855f7" stroke-width="2" stroke-opacity="0.4"/><path d="M14 28C16 18 32 18 34 28" stroke="#c084fc" stroke-width="2.5" stroke-linecap="round"/><circle cx="24" cy="24" r="6" fill="#05020a" stroke="#e9d5ff" stroke-width="2"/><circle cx="24" cy="24" r="2" fill="#c084fc"/></svg>',
  },
  {
    id: 'cyber-tactician',
    name: 'Tactician',
    accent: '#22d3ee',
    bg: '#061a20',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M24 8L37 15.5V32.5L24 40L11 32.5V15.5L24 8Z" stroke="#22d3ee" stroke-width="2" fill="#22d3ee" fill-opacity="0.14"/><path d="M17 24H31M24 17V31" stroke="#67e8f9" stroke-width="2" stroke-linecap="round"/><circle cx="24" cy="24" r="3" fill="#ecfeff"/></svg>',
  },
  {
    id: 'nova-warden',
    name: 'Warden',
    accent: '#fb923c',
    bg: '#1f1006',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M24 8L36 14V26C36 33 30 37 24 40C18 37 12 33 12 26V14L24 8Z" stroke="#fb923c" stroke-width="2" fill="#fb923c" fill-opacity="0.18"/><path d="M19 23L22.5 26.5L29 19.5" stroke="#ffedd5" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  {
    id: 'glitch-phantom',
    name: 'Phantom',
    accent: '#e879f9',
    bg: '#1b0920',
    svg: '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M15 35V22C15 16.5 19 12 24 12C29 12 33 16.5 33 22V35L28 31L24 35L20 31L15 35Z" stroke="#e879f9" stroke-width="2" fill="#e879f9" fill-opacity="0.18"/><rect x="19" y="20" width="4" height="3" rx="1" fill="#fae8ff"/><rect x="26" y="20" width="4" height="3" rx="1" fill="#fae8ff"/></svg>',
  },
]);

export function getSelectedProfileAvatar(): ProfileAvatarDef {
  const id = loadUnifiedSave().progression.selectedAvatarId;
  return PROFILE_AVATARS.find((a) => a.id === id) ?? PROFILE_AVATARS[0];
}

export function setSelectedProfileAvatar(avatarId: string): boolean {
  if (!PROFILE_AVATARS.some((a) => a.id === avatarId)) return false;
  const res = tryUpdateUnifiedSave((cur) => {
    cur.progression.selectedAvatarId = avatarId;
    return cur;
  });
  return res.ok;
}
