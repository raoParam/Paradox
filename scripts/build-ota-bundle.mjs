import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildDeterministicZip, collectDistFiles } from './zip-util.mjs';

const DEFAULT_ORIGIN = 'https://paraadox.vercel.app';
const DEFAULT_CHANNEL = 'production';

function getArg(flag, fallback = undefined) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1] !== undefined) return process.argv[idx + 1];
  return fallback;
}

function loadPrivateKey() {
  const envVal = process.env.OTA_PRIVATE_KEY?.trim();
  if (envVal) return envVal.replace(/\\n/g, '\n');
  const keyPath = getArg('--private-key', path.resolve(process.cwd(), 'secrets', 'ota-private.pem'));
  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `Missing RSA private key. Set OTA_PRIVATE_KEY env var or pass --private-key <path> (expected ${keyPath}).`
    );
  }
  return fs.readFileSync(keyPath, 'utf8').trim();
}

function loadOptionalPublicKey() {
  const envVal = process.env.OTA_PUBLIC_KEY?.trim();
  if (envVal) return envVal.replace(/\\n/g, '\n');
  const keyPath = getArg('--public-key', path.resolve(process.cwd(), 'config', 'ota-public.pem'));
  if (fs.existsSync(keyPath)) return fs.readFileSync(keyPath, 'utf8').trim();
  return null;
}

function main() {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const distDir = path.resolve(root, getArg('--dist', 'dist'));
  const outDir = path.resolve(root, getArg('--out', 'ota-out'));
  const origin = (getArg('--origin', process.env.OTA_ORIGIN || DEFAULT_ORIGIN)).replace(/\/+$/, '');
  const channel = getArg('--channel', process.env.OTA_CHANNEL || DEFAULT_CHANNEL);
  const version = getArg('--version', pkg.version);
  const minNativeVersionCode = Number.parseInt(
    getArg('--min-native-version-code', process.env.MIN_NATIVE_VERSION_CODE || '1'),
    10
  );
  const maxNativeRaw = getArg('--max-native-version-code', process.env.MAX_NATIVE_VERSION_CODE || '');
  const maxNativeVersionCode = maxNativeRaw ? Number.parseInt(maxNativeRaw, 10) : null;
  const notes = getArg('--notes', process.env.OTA_RELEASE_NOTES || '');

  if (!origin.startsWith('https://')) {
    throw new Error(`OTA origin must use HTTPS: ${origin}`);
  }
  if (!Number.isInteger(minNativeVersionCode) || minNativeVersionCode < 1) {
    throw new Error(`Invalid minNativeVersionCode: ${minNativeVersionCode}`);
  }
  if (maxNativeVersionCode !== null && (!Number.isInteger(maxNativeVersionCode) || maxNativeVersionCode < minNativeVersionCode)) {
    throw new Error(`Invalid maxNativeVersionCode: ${maxNativeVersionCode}`);
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`Missing ${path.join(distDir, 'index.html')}. Run npm run build first.`);
  }

  const distFiles = collectDistFiles(distDir, new Set(['ota', 'sw.js']));
  if (distFiles.length === 0) {
    throw new Error('No distributable files found in dist/.');
  }

  const zipBuf = buildDeterministicZip(
    distFiles.map((f) => ({ name: f.rel, data: fs.readFileSync(f.full) }))
  );

  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const shortHash = sha256.slice(0, 12);
  const bundleId = getArg(
    '--bundle-id',
    process.env.PARADOX_BUNDLE_ID?.trim() || `${version}-${shortHash}`
  );

  if (!/^[a-zA-Z0-9._-]{3,80}$/.test(bundleId) || bundleId === 'public') {
    throw new Error(`Invalid bundleId: ${bundleId}`);
  }

  // Sign raw zip bytes with SHA256withRSA (exact format verified by LiveUpdate.java)
  const privateKeyPem = loadPrivateKey();
  const signature = crypto.sign('RSA-SHA256', zipBuf, privateKeyPem).toString('base64');

  // Self-verify immediately if matching public key is available
  const publicKeyPem = loadOptionalPublicKey();
  if (publicKeyPem) {
    const ok = crypto.verify('RSA-SHA256', zipBuf, publicKeyPem, Buffer.from(signature, 'base64'));
    if (!ok) {
      throw new Error('Self-verification failed: OTA_PRIVATE_KEY does not match OTA_PUBLIC_KEY!');
    }
  }

  const otaDir = path.join(outDir, 'ota');
  const bundlesDir = path.join(otaDir, 'bundles');
  fs.mkdirSync(bundlesDir, { recursive: true });

  const zipFileName = `${bundleId}.zip`;
  const zipOutPath = path.join(bundlesDir, zipFileName);
  fs.writeFileSync(zipOutPath, zipBuf);

  const manifest = {
    schemaVersion: 1,
    bundleId,
    version,
    channel,
    minNativeVersionCode,
    ...(maxNativeVersionCode !== null ? { maxNativeVersionCode } : {}),
    url: `${origin}/ota/bundles/${zipFileName}`,
    sha256,
    signature,
    releasedAt: new Date().toISOString(),
    sizeBytes: zipBuf.length,
    ...(notes ? { notes } : {}),
  };

  const manifestPath = path.join(otaDir, 'latest.json');
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  console.log('Built signed OTA bundle:');
  console.log(`  bundleId: ${bundleId}`);
  console.log(`  files:    ${distFiles.length}`);
  console.log(`  size:     ${zipBuf.length} bytes`);
  console.log(`  sha256:   ${sha256}`);
  console.log(`  verified: ${publicKeyPem ? 'YES (public key match)' : 'SKIPPED (no public key found)'}`);
  console.log(`  zip:      ${path.relative(root, zipOutPath)}`);
  console.log(`  manifest: ${path.relative(root, manifestPath)}`);
}

main();
