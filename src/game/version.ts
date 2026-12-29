// Fallbacks keep Vitest / non-Vite environments working without needing define globals.
export const APP_VERSION: string =
  typeof __PARADOX_APP_VERSION__ !== 'undefined' ? __PARADOX_APP_VERSION__ : '1.1.4';

export const WEB_BUILD_ID: string =
  typeof __PARADOX_WEB_BUILD_ID__ !== 'undefined' ? __PARADOX_WEB_BUILD_ID__ : 'bundled';

export const UPDATE_LABEL: string =
  typeof __PARADOX_UPDATE_LABEL__ !== 'undefined' ? __PARADOX_UPDATE_LABEL__ : '';

export const OTA_ORIGIN = 'https://paraadox.vercel.app';
export const OTA_MANIFEST_URL = `${OTA_ORIGIN}/ota/latest.json`;
export const OTA_BUNDLE_PATH_PREFIX = '/ota/bundles/';
export const OTA_CHANNEL = 'production';
