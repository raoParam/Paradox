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
};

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
