import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listZipEntries } from './zip-util.mjs';

const DEFAULT_ORIGIN = 'https://paraadox.vercel.app';

function getArg(flag, fallback = undefined) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1] !== undefined) return process.argv[idx + 1];
  return fallback;
}

export function verifyOtaArtifacts({ manifestPath, zipPath, publicKeyPem, allowedOrigin = DEFAULT_ORIGIN, expectedChannel = 'production' }) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const zipBuf = fs.readFileSync(zipPath);

  if (manifest.schemaVersion !== 1) throw new Error('Invalid schemaVersion');
  if (!/^[a-zA-Z0-9._-]{3,80}$/.test(manifest.bundleId) || manifest.bundleId === 'public') {
    throw new Error(`Invalid bundleId: ${manifest.bundleId}`);
  }
  if (manifest.channel !== expectedChannel) {
    throw new Error(`Channel mismatch: ${manifest.channel}`);
  }
  const url = new URL(manifest.url);
  if (url.protocol !== 'https:' || url.origin !== allowedOrigin) {
    throw new Error(`Untrusted URL: ${manifest.url}`);
  }
  if (!url.pathname.startsWith('/ota/bundles/') || !url.pathname.endsWith('.zip') || url.pathname.includes('..')) {
    throw new Error(`Invalid bundle URL path: ${url.pathname}`);
  }

  const actualSha = crypto.createHash('sha256').update(zipBuf).digest('hex');
  if (actualSha !== manifest.sha256) {
    throw new Error(`SHA-256 mismatch: expected ${manifest.sha256}, got ${actualSha}`);
  }

  const sigBuf = Buffer.from(manifest.signature, 'base64');
  const sigOk = crypto.verify('RSA-SHA256', zipBuf, publicKeyPem, sigBuf);
  if (!sigOk) {
    throw new Error('RSA-SHA256 signature verification failed');
  }

  const entries = listZipEntries(zipBuf);
  if (!entries.includes('index.html')) {
    throw new Error('ZIP missing root index.html');
  }
  for (const name of entries) {
    if (name.startsWith('/') || name.includes('..') || name.includes('\\')) {
      throw new Error(`Unsafe ZIP entry detected: ${name}`);
    }
    if (name.startsWith('ota/')) {
      throw new Error(`Recursive ota/ directory found inside bundle: ${name}`);
    }
  }

  return { bundleId: manifest.bundleId, sha256: actualSha, entriesCount: entries.length, sizeBytes: zipBuf.length };
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const root = process.cwd();
  const otaDir = path.resolve(root, getArg('--dir', 'ota-out/ota'));
  const manifestPath = path.join(otaDir, 'latest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const zipPath = path.join(otaDir, 'bundles', `${manifest.bundleId}.zip`);

  const envKey = process.env.OTA_PUBLIC_KEY?.trim();
  const keyPath = getArg('--public-key', path.resolve(root, 'config', 'ota-public.pem'));
  const publicKeyPem = envKey ? envKey.replace(/\\n/g, '\n') : fs.readFileSync(keyPath, 'utf8').trim();
  const origin = getArg('--origin', process.env.OTA_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
  const channel = getArg('--channel', process.env.OTA_CHANNEL || 'production');

  const res = verifyOtaArtifacts({ manifestPath, zipPath, publicKeyPem, allowedOrigin: origin, expectedChannel: channel });
  console.log(`OTA verification PASSED: ${res.bundleId} (${res.entriesCount} files, ${res.sizeBytes} bytes, sha256=${res.sha256.slice(0, 12)}…)`);
}
