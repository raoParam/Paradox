import type { AbilityId, AnomalyId } from '../game/types.ts';

const svg = (paths: string, size = 18, cls = '') =>
  `<svg class="px-icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${paths}</svg>`;

export const UI_ICONS = {
  play: (size = 18) =>
    svg('<polygon points="7,4 20,12 7,20" fill="currentColor" stroke="none"/>', size),
  pause: (size = 18) =>
    svg('<line x1="8" y1="5" x2="8" y2="19" stroke-width="2.4"/><line x1="16" y1="5" x2="16" y2="19" stroke-width="2.4"/>', size),
  guide: (size = 16) =>
    svg('<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><circle cx="12" cy="7.5" r="0.8" fill="currentColor"/>', size),
  scores: (size = 16) =>
    svg('<polyline points="4,18 9,12 13,15 20,6"/><polyline points="15,6 20,6 20,11"/>', size),
  settings: (size = 16) =>
    svg('<line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2" fill="#05070a"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="15" cy="17" r="2" fill="#05070a"/>', size),
  back: (size = 16) =>
    svg('<polyline points="14,6 8,12 14,18"/><line x1="8" y1="12" x2="20" y2="12"/>', size),
  replay: (size = 14) =>
    svg('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><polyline points="4,4 4,9 9,9"/>', size),
  restart: (size = 16) =>
    svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><polyline points="20,4 20,9 15,9"/>', size),
  shard: (size = 14) =>
    svg('<polygon points="12,2 20,12 12,22 4,12" fill="currentColor" stroke="none"/>', size),
  echo: (size = 16) =>
    svg('<polygon points="20,12 6,5 10,12 6,19"/>', size),
  shield: (size = 16) =>
    svg('<polygon points="12,2 20,6 19,15 12,22 5,15 4,6"/>', size),
  bolt: (size = 16) =>
    svg('<polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/>', size),
  warning: (size = 16) =>
    svg('<polygon points="12,3 22,20 2,20"/><line x1="12" y1="10" x2="12" y2="14"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/>', size),
  rotatePhone: (size = 15) =>
    svg('<rect x="7" y="4" width="10" height="16" rx="1.5"/><line x1="11" y1="17" x2="13" y2="17"/>', size, 'rotate-phone-ico'),
  sliders: (size = 15) =>
    svg('<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="8" cy="6" r="2" fill="#05070a"/><circle cx="15" cy="12" r="2" fill="#05070a"/><circle cx="10" cy="18" r="2" fill="#05070a"/>', size),
  fullscreenEnter: (size = 15) =>
    svg('<polyline points="4,9 4,4 9,4"/><polyline points="15,4 20,4 20,9"/><polyline points="20,15 20,20 15,20"/><polyline points="9,20 4,20 4,15"/>', size),
  fullscreenExit: (size = 15) =>
    svg('<polyline points="9,4 9,9 4,9"/><polyline points="15,9 20,9"/><line x1="15" y1="4" x2="15" y2="9"/><polyline points="15,20 15,15 20,15"/><polyline points="9,15 4,15"/><line x1="9" y1="20" x2="9" y2="15"/>', size),
  audio: (size = 15) =>
    svg('<polygon points="11,5 6,9 2,9 2,15 6,15 11,19" fill="currentColor" opacity="0.2"/><polygon points="11,5 6,9 2,9 2,15 6,15 11,19"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9 9 0 0 1 0 13.6"/>', size),
  graphics: (size = 15) =>
    svg('<polygon points="12,2 22,8.5 22,15.5 12,22 2,15.5 2,8.5"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>', size),
  controls: (size = 15) =>
    svg('<rect x="2" y="7" width="20" height="10" rx="3"/><line x1="7" y1="10" x2="7" y2="14"/><line x1="5" y1="12" x2="9" y2="12"/><circle cx="15.5" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="18" cy="13" r="1" fill="currentColor" stroke="none"/>', size),
  updates: (size = 15) =>
    svg('<path d="M12 3v12"/><polyline points="7,10 12,15 17,10"/><path d="M4 19h16"/>', size),
  compass: (size = 14) =>
    svg('<circle cx="12" cy="12" r="9"/><polygon points="16,8 13.8,13.8 8,16 10.2,10.2" fill="currentColor" opacity="0.35"/>', size),
  lock: (size = 13) =>
    svg('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', size),
  check: (size = 14) =>
    svg('<polyline points="4,12.5 9.5,18 20,6.5" stroke-width="2.4"/>', size),
  star: (size = 14) =>
    svg('<polygon points="12,2 15.1,8.3 22,9.3 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.3 8.9,8.3" fill="currentColor" stroke="none"/>', size),
  flame: (size = 14) =>
    svg('<path d="M12 2c1 4 6 6.2 6 11a6 6 0 1 1-12 0c0-2.5 1.4-4.5 2.5-5.7 0 2 1.2 3 2 3C10.5 7 11 4.2 12 2z" fill="currentColor" opacity="0.28"/>', size),
  crown: (size = 14) =>
    svg('<polygon points="3,18 5,7 10,12 12,5 14,12 19,7 21,18" fill="currentColor" opacity="0.24"/>', size),
};

export function getRankInsigniaSvg(rankIndex: number, accent: string, size = 34): string {
  const chevrons = (() => {
    if (rankIndex <= 1) {
      return `<polygon points="16,6 25,11 25,21 16,26 7,21 7,11" fill="${accent}1a" stroke="${accent}" stroke-width="1.6"/>
              <polygon points="16,12 20,16 16,20 12,16" fill="${accent}"/>`;
    }
    if (rankIndex === 2) {
      return `<polygon points="16,4 27,10.5 27,21.5 16,28 5,21.5 5,10.5" fill="${accent}1c" stroke="${accent}" stroke-width="1.6"/>
              <polyline points="11,17 16,12 21,17" fill="none" stroke="${accent}" stroke-width="2.1"/>
              <polyline points="11,22 16,17 21,22" fill="none" stroke="${accent}" stroke-width="1.6" opacity="0.7"/>`;
    }
    if (rankIndex === 3) {
      return `<polygon points="16,3 28,10 28,22 16,29 4,22 4,10" fill="${accent}22" stroke="${accent}" stroke-width="1.6"/>
              <polygon points="16,8 22,16 16,24 10,16" fill="${accent}44" stroke="${accent}" stroke-width="1.4"/>
              <circle cx="16" cy="16" r="2.6" fill="${accent}"/>`;
    }
    if (rankIndex === 4) {
      return `<polygon points="16,2 29,9.5 29,22.5 16,30 3,22.5 3,9.5" fill="${accent}26" stroke="${accent}" stroke-width="1.6"/>
              <polyline points="9,15 16,8 23,15" fill="none" stroke="${accent}" stroke-width="2"/>
              <polyline points="9,21 16,14 23,21" fill="none" stroke="${accent}" stroke-width="2"/>
              <circle cx="16" cy="23.5" r="2" fill="${accent}"/>`;
    }
    if (rankIndex === 5) {
      return `<polygon points="16,2 29,9 29,23 16,30 3,23 3,9" fill="${accent}28" stroke="${accent}" stroke-width="1.8"/>
              <polygon points="16,6 19,13 26,13.5 20.6,18 22.4,25 16,21.2 9.6,25 11.4,18 6,13.5 13,13" fill="${accent}55" stroke="${accent}" stroke-width="1.2"/>`;
    }
    return `<polygon points="16,2 29,9 29,23 16,30 3,23 3,9" fill="${accent}2e" stroke="${accent}" stroke-width="1.8"/>
            <polygon points="16,5 25,16 16,27 7,16" fill="${accent}33" stroke="${accent}" stroke-width="1.4"/>
            <circle cx="16" cy="16" r="4" fill="${accent}"/>
            <path d="M9,8 L23,24 M23,8 L9,24" stroke="${accent}" stroke-width="1" opacity="0.6"/>`;
  })();
  return `<svg class="rank-insignia-svg" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">${chevrons}</svg>`;
}

export function getAchievementIconSvg(id: string, unlocked: boolean, size = 18): string {
  const cls = unlocked ? 'ach-svg unlocked' : 'ach-svg locked';
  switch (id) {
    case 'ach-first-clear':
      return svg('<polygon points="12,3 21,12 12,21 3,12"/><polygon points="12,8 16,12 12,16 8,12" fill="currentColor" stroke="none"/>', size, cls);
    case 'ach-three-star':
      return svg('<polygon points="12,2 15.1,8.3 22,9.3 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.3 8.9,8.3" fill="currentColor" opacity="0.28"/><polygon points="12,2 15.1,8.3 22,9.3 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.3 8.9,8.3"/>', size, cls);
    case 'ach-classic-win':
      return svg('<path d="M6 4h12v5a6 6 0 0 1-12 0z"/><path d="M6 6H3v2a3 3 0 0 0 3 3"/><path d="M18 6h3v2a3 3 0 0 1-3 3"/><line x1="12" y1="15" x2="12" y2="19"/><line x1="8" y1="20" x2="16" y2="20"/>', size, cls);
    case 'ach-shards-50':
      return svg('<polygon points="12,2 19,10 12,22 5,10" fill="currentColor" opacity="0.25"/><polygon points="12,2 19,10 12,22 5,10"/><line x1="5" y1="10" x2="19" y2="10"/>', size, cls);
    case 'ach-stuns-20':
      return svg('<polygon points="13,2 4,14 11,14 10,22 20,10 13,10" fill="currentColor" opacity="0.25"/><polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/>', size, cls);
    case 'ach-near-miss-15':
      return svg('<path d="M4 18 L12 6 L20 18"/><circle cx="12" cy="15" r="2.2" fill="currentColor" stroke="none"/>', size, cls);
    case 'ach-streak-7':
      return svg('<path d="M12 2c1 4 6 6.2 6 11a6 6 0 1 1-12 0c0-2.5 1.4-4.5 2.5-5.7 0 2 1.2 3 2 3C10.5 7 11 4.2 12 2z" fill="currentColor" opacity="0.25"/><path d="M12 2c1 4 6 6.2 6 11a6 6 0 1 1-12 0c0-2.5 1.4-4.5 2.5-5.7 0 2 1.2 3 2 3C10.5 7 11 4.2 12 2z"/>', size, cls);
    case 'ach-chapter-1':
      return svg('<polygon points="3,18 5,7 10,12 12,5 14,12 19,7 21,18" fill="currentColor" opacity="0.28"/><polygon points="3,18 5,7 10,12 12,5 14,12 19,7 21,18"/>', size, cls);
    default:
      return svg('<circle cx="12" cy="12" r="8"/><polyline points="8.5,12.5 11,15 16,9.5"/>', size, cls);
  }
}

export const ABILITY_ICONS: Record<AbilityId, (size?: number) => string> = {
  rewind: (size = 24) =>
    svg('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><polyline points="4,4 4,9 9,9"/><polyline points="12,8 12,12 15,14"/>', size),
  time_freeze: (size = 24) =>
    svg('<line x1="12" y1="2" x2="12" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><polyline points="8,5 12,9 16,5"/><polyline points="8,19 12,15 16,19"/><polyline points="5,8 9,12 5,16"/><polyline points="19,8 15,12 19,16"/>', size),
  ghost_mode: (size = 24) =>
    svg('<polygon points="12,2 20,12 12,22 4,12" stroke-dasharray="3 2"/><polygon points="12,7 16,12 12,17 8,12" fill="currentColor" stroke="none" opacity="0.5"/>', size),
  magnetic_field: (size = 24) =>
    svg('<path d="M5 4v8a7 7 0 0 0 14 0V4"/><line x1="2" y1="8" x2="8" y2="8"/><line x1="16" y1="8" x2="22" y2="8"/>', size),
  laser_beam: (size = 24) =>
    svg('<line x1="2" y1="12" x2="22" y2="12" stroke-width="3"/><polyline points="6,6 2,12 6,18"/><polyline points="18,6 22,12 18,18"/>', size),
  time_bomb: (size = 24) =>
    svg('<circle cx="12" cy="13" r="7"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="17" y1="5" x2="19.5" y2="3"/><circle cx="12" cy="13" r="2.2" fill="currentColor" stroke="none"/>', size),
  teleport: (size = 24) =>
    svg('<polygon points="12,2 14.5,9.5 22,12 14.5,14.5 12,22 9.5,14.5 2,12 9.5,9.5"/>', size),
  reflect: (size = 24) =>
    svg('<polygon points="12,2 20,6.5 20,17.5 12,22 4,17.5 4,6.5"/><polyline points="8,14 12,8 16,14"/>', size),
};

export const ANOMALY_ICONS: Record<AnomalyId, (size?: number) => string> = {
  black_hole: (size = 14) =>
    svg('<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9" stroke-dasharray="4 3"/>', size),
  darkness: (size = 14) =>
    svg('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>', size),
  shrinking_arena: (size = 14) =>
    svg('<rect x="3" y="3" width="18" height="18" stroke-dasharray="3 2"/><rect x="8" y="8" width="8" height="8"/>', size),
  frozen_ground: (size = 14) =>
    svg('<polygon points="12,2 21,12 12,22 3,12"/><line x1="12" y1="6" x2="12" y2="18"/>', size),
  meteor_shower: (size = 14) =>
    svg('<line x1="20" y1="4" x2="10" y2="14"/><circle cx="8" cy="16" r="4" fill="currentColor" stroke="none"/>', size),
  glitch_portals: (size = 14) =>
    svg('<circle cx="8" cy="12" r="5"/><circle cx="16" cy="12" r="5" stroke-dasharray="3 2"/>', size),
};
