import fs from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const webBuildId =
  process.env.PARADOX_BUNDLE_ID?.trim() ||
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) ||
  'bundled';

const updateLabel = process.env.PARADOX_UPDATE_LABEL?.trim() || '';
const isPreviewArenaEnabled = process.env.VERCEL_ENV === 'preview';

export default defineConfig({
  base: './',
  define: {
    __PARADOX_APP_VERSION__: JSON.stringify(pkg.version),
    __PARADOX_WEB_BUILD_ID__: JSON.stringify(webBuildId),
    __PARADOX_UPDATE_LABEL__: JSON.stringify(updateLabel),
    __PARADOX_ARENA_PREVIEW__: JSON.stringify(isPreviewArenaEnabled),
  },
  test: {
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
