import fs from 'node:fs';
import path from 'node:path';
import type { CapacitorConfig } from '@capacitor/cli';

// Ensure TypeScript plugin config augmentation from @capawesome/capacitor-live-update is loaded
import type {} from '@capawesome/capacitor-live-update';

function resolveOtaPublicKey(): string | undefined {
  const fromEnv = process.env.OTA_PUBLIC_KEY?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();
  }
  const keyFile = path.resolve(process.cwd(), 'config', 'ota-public.pem');
  if (fs.existsSync(keyFile)) {
    const content = fs.readFileSync(keyFile, 'utf8').replace(/\r\n?/g, '\n').trim();
    if (content.includes('BEGIN PUBLIC KEY')) {
      return content;
    }
  }
  return undefined;
}

const publicKey = resolveOtaPublicKey();

const config: CapacitorConfig = {
  appId: 'com.raoparam.paradox',
  appName: 'PARADOX',
  webDir: 'dist',
  backgroundColor: '#05070a',
  android: {
    backgroundColor: '#05070a',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    LiveUpdate: {
      // Self-hosted OTA on Vercel: never call Capawesome Cloud automatically.
      autoUpdateStrategy: 'none',
      // Wait up to 10s for startup health check ready(); otherwise roll back to bundled APK assets.
      readyTimeout: 10000,
      // Persist rolled-back bundle IDs so broken updates are never re-applied automatically.
      autoBlockRolledBackBundles: true,
      // Remove superseded bundles after a healthy startup.
      autoDeleteBundles: true,
      // Keep network requests bounded on slow mobile connections.
      httpTimeout: 20000,
      // RSA public key (SPKI PEM) enforced natively via SHA256withRSA on every downloaded zip bundle.
      ...(publicKey ? { publicKey } : {}),
    },
  },
};

export default config;
