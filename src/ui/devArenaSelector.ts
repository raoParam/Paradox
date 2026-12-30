import type { ArenaShape } from '../game/arena.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from '../game/content/levels.ts';

export const DEV_PREVIEW_CHAPTER_ID = 'dev-arena-preview';

export function isDevArenaPreviewLevel(level: LevelConfig): boolean {
  return level.chapterId === DEV_PREVIEW_CHAPTER_ID;
}

export function createDevArenaLevel(shape: ArenaShape): LevelConfig {
  const label = shape.toUpperCase();
  const isRect = shape === 'rect';
  return {
    ...BASELINE_LEVEL_CONFIG,
    id: `dev-preview-${shape}`,
    chapterId: DEV_PREVIEW_CHAPTER_ID,
    name: `Arena Test · ${label}`,
    subtitle: 'Temporary dev/preview sandbox (no campaign progression or rewards)',
    isCampaign: false,
    arena: {
      ...BASELINE_LEVEL_CONFIG.arena,
      shape,
      width: isRect ? 960 : 860,
      height: isRect ? 620 : 860,
      radius: shape === 'circle' || shape === 'hex' ? 390 : undefined,
      hexOrientation: shape === 'hex' ? 'pointy' : undefined,
      displayLabel: `DEV · ${label}`,
    },
  };
}

export interface DevArenaSelectorHandle {
  element: HTMLElement;
  setVisible: (visible: boolean) => void;
}

const SHAPES: readonly { shape: ArenaShape; label: string }[] = [
  { shape: 'square', label: 'SQUARE' },
  { shape: 'rect', label: 'RECT' },
  { shape: 'circle', label: 'CIRCLE' },
  { shape: 'hex', label: 'HEX' },
];

/**
 * Temporary development/preview-only bar allowing manual gameplay testing of
 * all four arena geometries without modifying campaign progression or rewards.
 * Excluded from production builds unless VERCEL_ENV === 'preview'.
 */
export function createDevArenaSelector(
  onSelectArena: (level: LevelConfig) => void
): DevArenaSelectorHandle {
  const bar = document.createElement('div');
  bar.setAttribute('data-dev-arena-bar', '');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Dev Arena Geometry Preview');
  bar.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:10px',
    'transform:translateX(-50%)',
    'z-index:9999',
    'display:flex',
    'align-items:center',
    'gap:6px',
    'padding:5px 8px',
    'border-radius:999px',
    'background:rgba(5,7,10,0.86)',
    'border:1px solid rgba(0,245,160,0.4)',
    'backdrop-filter:blur(6px)',
    'font-family:"Space Mono",ui-monospace,monospace',
    'font-size:10px',
    'letter-spacing:0.08em',
    'color:#94a3b8',
    'pointer-events:auto',
  ].join(';');

  const tag = document.createElement('span');
  tag.textContent = 'DEV ARENA:';
  tag.style.cssText = 'color:#00f5a0;font-weight:700;padding:0 4px;white-space:nowrap;';
  bar.appendChild(tag);

  for (const { shape, label } of SHAPES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.setAttribute('data-dev-arena', shape);
    btn.style.cssText = [
      'appearance:none',
      'cursor:pointer',
      'padding:4px 9px',
      'border-radius:999px',
      'border:1px solid rgba(148,163,184,0.35)',
      'background:rgba(15,23,42,0.85)',
      'color:#e2e8f0',
      'font:inherit',
      'font-weight:700',
      'line-height:1.1',
      'white-space:nowrap',
    ].join(';');
    btn.addEventListener('click', () => {
      onSelectArena(createDevArenaLevel(shape));
    });
    bar.appendChild(btn);
  }

  return {
    element: bar,
    setVisible: (visible: boolean) => {
      bar.style.display = visible ? 'flex' : 'none';
    },
  };
}
