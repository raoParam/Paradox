import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const privateDir = path.join(root, 'secrets');
const publicDir = path.join(root, 'config');
const privatePath = path.join(privateDir, 'ota-private.pem');
const publicPath = path.join(publicDir, 'ota-public.pem');

const force = process.argv.includes('--force');
if ((fs.existsSync(privatePath) || fs.existsSync(publicPath)) && !force) {
  console.error('OTA key files already exist. Pass --force to overwrite (breaks older APKs!).');
  process.exit(1);
}

fs.mkdirSync(privateDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

fs.writeFileSync(privatePath, privateKey, { mode: 0o600 });
fs.writeFileSync(publicPath, publicKey, { mode: 0o644 });

console.log('Generated RSA-2048 OTA keypair:');
console.log(`  Public key (safe to commit):  ${path.relative(root, publicPath)}`);
console.log(`  Private key (DO NOT COMMIT):  ${path.relative(root, privatePath)}`);
console.log('');
console.log('Next steps:');
console.log('  1. Save contents of secrets/ota-private.pem to GitHub Actions secret: OTA_PRIVATE_KEY');
console.log('  2. Commit config/ota-public.pem (or save it to GitHub Actions secret: OTA_PUBLIC_KEY)');
console.log('  3. Back up secrets/ota-private.pem securely offline, then remove it if not needed locally.');
