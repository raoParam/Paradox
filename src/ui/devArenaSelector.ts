import type { ArenaShape } from '../game/arena.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from '../game/content/levels.ts';
import type { ArenaObstacle } from '../game/obstacles.ts';

export const DEV_PREVIEW_CHAPTER_ID = 'dev-arena-preview';

export type DevObstacleScenario = 'none' | 'static' | 'orbit' | 'patrol' | 'shrink';

export function isDevArenaPreviewLevel(level: LevelConfig): boolean {
  return level.chapterId === DEV_PREVIEW_CHAPTER_ID;
}

function buildScenarioObstacles(
  shape: ArenaShape,
  scenario: DevObstacleScenario
): readonly ArenaObstacle[] | undefined {
  const isRect = shape === 'rect';
  const cx = (isRect ? 960 : 860) * 0.5;
  const cy = (isRect ? 620 : 860) * 0.5;

  if (scenario === 'static') {
    return [
      { id: 's-nw', x: cx - 150, y: cy - 110, radius: 26 },
      { id: 's-se', x: cx + 150, y: cy + 110, radius: 26 },
      { id: 's-ne', x: cx + 150, y: cy - 110, radius: 22 },
      { id: 's-sw', x: cx - 150, y: cy + 110, radius: 22 },
    ];
  }
  if (scenario === 'orbit') {
    return [
      {
        id: 'orb-1',
        x: cx + 170,
        y: cy,
        radius: 24,
        accent: '#f59e0b',
        motion: {
          type: 'orbit',
          centerX: cx,
          centerY: cy,
          orbitRadius: 170,
          periodTicks: 300,
          phase: 0,
          direction: 1,
        },
      },
      {
        id: 'orb-2',
        x: cx - 170,
        y: cy,
        radius: 24,
        accent: '#a78bfa',
        motion: {
          type: 'orbit',
          centerX: cx,
          centerY: cy,
          orbitRadius: 170,
          periodTicks: 300,
          phase: 0.5,
          direction: 1,
        },
      },
    ];
  }
  if (scenario === 'patrol') {
    return [
      {
        id: 'pat-top',
        x: cx - 140,
        y: cy - 120,
        radius: 24,
        accent: '#38bdf8',
        motion: {
          type: 'linear',
          toX: cx + 140,
          toY: cy - 120,
          periodTicks: 240,
          easing: 'sine',
        },
      },
      {
        id: 'pat-bot',
        x: cx + 140,
        y: cy + 120,
        radius: 24,
        accent: '#fb4567',
        motion: {
          type: 'linear',
          toX: cx - 140,
          toY: cy + 120,
          periodTicks: 240,
          easing: 'sine',
        },
      },
    ];
  }
  if (scenario === 'shrink') {
    return [
      { id: 'sh-l', x: cx - 135, y: cy, radius: 24 },
      { id: 'sh-r', x: cx + 135, y: cy, radius: 24 },
    ];
  }
  return undefined;
}

export function createDevArenaLevel(
  shape: ArenaShape,
  scenario: DevObstacleScenario = 'none'
): LevelConfig {
  const label = shape.toUpperCase();
  const isRect = shape === 'rect';
  const obstacles = buildScenarioObstacles(shape, scenario);
  const tag = scenario === 'none' ? label : `${label} · ${scenario.toUpperCase()}`;

  return {
    ...BASELINE_LEVEL_CONFIG,
    id: `dev-preview-${shape}-${scenario}`,
    chapterId: DEV_PREVIEW_CHAPTER_ID,
    name: `Arena Test · ${tag}`,
    subtitle: 'Temporary dev/preview sandbox (no campaign progression or rewards)',
    isCampaign: false,
    timeline: {
      ...BASELINE_LEVEL_CONFIG.timeline,
      anomaliesStartAtTimeline: scenario === 'shrink' ? 1 : BASELINE_LEVEL_CONFIG.timeline.anomaliesStartAtTimeline,
    },
    pools: {
      ...BASELINE_LEVEL_CONFIG.pools,
      anomalies: scenario === 'shrink' ? ['shrinking_arena'] : BASELINE_LEVEL_CONFIG.pools.anomalies,
    },
    arena: {
      ...BASELINE_LEVEL_CONFIG.arena,
      shape,
      width: isRect ? 960 : 860,
      height: isRect ? 620 : 860,
      radius: shape === 'circle' || shape === 'hex' ? 390 : undefined,
      hexOrientation: shape === 'hex' ? 'pointy' : undefined,
      displayLabel: `DEV · ${tag}`,
    },
    fracture: obstacles ? { obstacles } : undefined,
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

const SCENARIOS: readonly { id: DevObstacleScenario; label: string }[] = [
  { id: 'none', label: 'NO OBS' },
  { id: 'static', label: 'STATIC' },
  { id: 'orbit', label: 'ORBIT' },
  { id: 'patrol', label: 'PATROL' },
  { id: 'shrink', label: 'SHRINK' },
];

/**
 * Temporary development/preview-only bar allowing manual gameplay testing of
 * all four arena geometries and Phase 7.2 obstacle scenarios without modifying
 * campaign progression or rewards. Excluded from production builds unless
 * VERCEL_ENV === 'preview'.
 */
export function createDevArenaSelector(
  onSelectArena: (level: LevelConfig) => void
): DevArenaSelectorHandle {
  let activeScenario: DevObstacleScenario = 'none';

  const bar = document.createElement('div');
  bar.setAttribute('data-dev-arena-bar', '');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Dev Arena Geometry Preview');
  // Positioned at bottom: 34px so it stays clear of the "Made by Param" footer link
  bar.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:34px',
    'transform:translateX(-50%)',
    'z-index:9999',
    'display:flex',
    'flex-wrap:wrap',
    'justify-content:center',
    'align-items:center',
    'gap:5px',
    'max-width:96vw',
    'padding:5px 8px',
    'border-radius:14px',
    'background:rgba(5,7,10,0.88)',
    'border:1px solid rgba(0,229,160,0.4)',
    'backdrop-filter:blur(6px)',
    'font-family:"Space Mono",ui-monospace,monospace',
    'font-size:10px',
    'letter-spacing:0.06em',
    'color:#94a3b8',
    'pointer-events:auto',
  ].join(';');

  const tag = document.createElement('span');
  tag.textContent = 'DEV:';
  tag.style.cssText = 'color:#00e5a0;font-weight:700;padding:0 3px;white-space:nowrap;';
  bar.appendChild(tag);

  const makeBtn = (label: string) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = [
      'appearance:none',
      'cursor:pointer',
      'padding:3px 8px',
      'border-radius:999px',
      'border:1px solid rgba(148,163,184,0.35)',
      'background:rgba(15,23,42,0.85)',
      'color:#e2e8f0',
      'font:inherit',
      'font-weight:700',
      'line-height:1.1',
      'white-space:nowrap',
    ].join(';');
    return btn;
  };

  for (const { shape, label } of SHAPES) {
    const btn = makeBtn(label);
    btn.setAttribute('data-dev-arena', shape);
    btn.addEventListener('click', () => {
      onSelectArena(createDevArenaLevel(shape, activeScenario));
    });
    bar.appendChild(btn);
  }

  const sep = document.createElement('span');
  sep.textContent = '|';
  sep.style.cssText = 'color:rgba(148,163,184,0.4);padding:0 2px;';
  bar.appendChild(sep);

  const scenarioBtns: HTMLButtonElement[] = [];
  const syncScenarioBtns = () => {
    for (const b of scenarioBtns) {
      const active = b.getAttribute('data-dev-scenario') === activeScenario;
      b.style.borderColor = active ? '#00e5a0' : 'rgba(148,163,184,0.35)';
      b.style.color = active ? '#00e5a0' : '#e2e8f0';
    }
  };

  for (const sc of SCENARIOS) {
    const btn = makeBtn(sc.label);
    btn.setAttribute('data-dev-scenario', sc.id);
    btn.addEventListener('click', () => {
      activeScenario = sc.id;
      syncScenarioBtns();
    });
    scenarioBtns.push(btn);
    bar.appendChild(btn);
  }
  syncScenarioBtns();

  return {
    element: bar,
    setVisible: (visible: boolean) => {
      bar.style.display = visible ? 'flex' : 'none';
    },
  };
}
