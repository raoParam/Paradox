/**
 * Data-driven visual environment registry for Campaign chapters.
 * Future seasonal or expansion chapters can register their own theme entry
 * without changing campaign map rendering code.
 */
export interface ChapterWorldTheme {
  readonly id: string;
  readonly accent: string;
  readonly accentSecondary: string;
  readonly pathDone: string;
  readonly pathOpen: string;
  readonly pathLocked: string;
  readonly backdropCss: string;
  readonly ambientEffect: 'motes' | 'shards' | 'embers' | 'snow';
  readonly fogColor: string;
  readonly portalColorA: string;
  readonly portalColorB: string;
  readonly nodeSurface: string;
  readonly nodeBorderOpen: string;
  readonly tagline: string;
}

export const DEFAULT_CHAPTER_THEME: ChapterWorldTheme = Object.freeze({
  id: 'default',
  accent: '#00f5a0',
  accentSecondary: '#38bdf8',
  pathDone: '#fbbf24',
  pathOpen: '#00f5a0',
  pathLocked: 'rgba(148, 163, 184, 0.34)',
  backdropCss:
    'radial-gradient(ellipse 65% 58% at 28% 72%, rgba(0, 245, 160, 0.14), transparent 68%), radial-gradient(ellipse 55% 48% at 72% 28%, rgba(56, 189, 248, 0.12), transparent 68%), linear-gradient(180deg, #060d18 0%, #091722 52%, #050c14 100%)',
  ambientEffect: 'motes',
  fogColor: 'rgba(7, 13, 22, 0.72)',
  portalColorA: '#00f5a0',
  portalColorB: '#38bdf8',
  nodeSurface: 'linear-gradient(180deg, rgba(12, 34, 34, 0.96), rgba(6, 14, 18, 0.98))',
  nodeBorderOpen: 'rgba(0, 245, 160, 0.8)',
  tagline: 'Enter the anomaly',
});

export const CHAPTER_WORLD_THEMES: Readonly<Record<string, ChapterWorldTheme>> = Object.freeze({
  awakening: Object.freeze({
    id: 'awakening',
    accent: '#00f5a0',
    accentSecondary: '#38bdf8',
    pathDone: '#fbbf24',
    pathOpen: '#00f5a0',
    pathLocked: 'rgba(148, 163, 184, 0.34)',
    backdropCss:
      'radial-gradient(ellipse 55% 60% at 22% 76%, rgba(0, 245, 160, 0.2), transparent 66%), radial-gradient(ellipse 48% 52% at 58% 26%, rgba(56, 189, 248, 0.16), transparent 64%), radial-gradient(ellipse 45% 46% at 88% 70%, rgba(16, 185, 129, 0.14), transparent 66%), linear-gradient(180deg, #040c16 0%, #081e28 50%, #040e16 100%)',
    ambientEffect: 'motes',
    fogColor: 'rgba(6, 16, 22, 0.62)',
    portalColorA: '#00f5a0',
    portalColorB: '#38bdf8',
    nodeSurface: 'linear-gradient(180deg, rgba(10, 42, 38, 0.96), rgba(6, 18, 22, 0.98))',
    nodeBorderOpen: 'rgba(0, 245, 160, 0.82)',
    tagline: 'Master your first echoes',
  }),
  'reality-fracture': Object.freeze({
    id: 'reality-fracture',
    accent: '#c084fc',
    accentSecondary: '#fb7185',
    pathDone: '#fbbf24',
    pathOpen: '#c084fc',
    pathLocked: 'rgba(192, 132, 252, 0.28)',
    backdropCss:
      'radial-gradient(ellipse 56% 62% at 26% 32%, rgba(192, 132, 252, 0.22), transparent 64%), radial-gradient(ellipse 50% 56% at 68% 74%, rgba(244, 63, 94, 0.18), transparent 64%), radial-gradient(ellipse 44% 48% at 92% 30%, rgba(99, 102, 241, 0.18), transparent 66%), linear-gradient(180deg, #090514 0%, #1a0d2e 52%, #0e0614 100%)',
    ambientEffect: 'shards',
    fogColor: 'rgba(14, 7, 26, 0.72)',
    portalColorA: '#c084fc',
    portalColorB: '#fb7185',
    nodeSurface: 'linear-gradient(180deg, rgba(42, 18, 64, 0.96), rgba(14, 8, 26, 0.98))',
    nodeBorderOpen: 'rgba(192, 132, 252, 0.86)',
    tagline: 'Shatter the paradox',
  }),
});

export function getChapterWorldTheme(chapterId: string): ChapterWorldTheme {
  return CHAPTER_WORLD_THEMES[chapterId] ?? DEFAULT_CHAPTER_THEME;
}
