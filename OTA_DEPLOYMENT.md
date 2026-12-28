# PARADOX — Self-Hosted OTA Update Deployment Guide

PARADOX uses **`@capawesome/capacitor-live-update@8.10.0`** (Capacitor 8.x compatible) for self-hosted Over-the-Air (OTA) web bundle updates served from Vercel (`https://paraadox.vercel.app`).

- **No `server.url`**: The APK always ships with the full bundled offline game inside `android/app/src/main/assets/public/`.
- **No paid cloud services**: Signed ZIP bundles and `latest.json` are served directly from Vercel static hosting.
- **Stable origin**: Both bundled and OTA assets load under `https://localhost`, preserving `localStorage` (`paradox.settings.v1`, `paradox.highscores.v1`, `paradox.last_recording.v1`).
- **PWA separation**: `public/sw.js` skips `/ota/*` paths and is never registered inside the native Capacitor WebView.
- **Safe application**: Downloads happen non-blockingly in the background (never during active gameplay unless manually triggered in Settings). Updates are staged with `setNextBundle()` and apply on the **next cold restart** — never mid-game.
- **Rollback protection**: `readyTimeout: 10000`, `autoBlockRolledBackBundles: true`, and `autoDeleteBundles: true` automatically revert to the bundled APK assets if a broken bundle fails to complete startup `ready()`, and block that bundle from reinstalling.

---

## 1. One-Time RSA-2048 Key Generation

Run locally from the repository root:

```bash
npm run ota:keygen
```

This creates:
- `config/ota-public.pem` — **safe to commit** (SPKI RSA-2048 public key baked into the APK).
- `secrets/ota-private.pem` — **NEVER commit** (PKCS#8 private key, gitignored, mode `0600`).

Back up `secrets/ota-private.pem` securely offline (e.g. a password manager).

---

## 2. Required GitHub Actions Secrets

Configure under **GitHub Repo → Settings → Secrets and variables → Actions**:

| Secret Name | Required For | Value |
|---|---|---|
| `OTA_PRIVATE_KEY` | `publish-ota.yml` | Full contents of `secrets/ota-private.pem` (`-----BEGIN PRIVATE KEY-----...`) |
| `OTA_PUBLIC_KEY` | `build-android-apk.yml` & `publish-ota.yml` | Full contents of `config/ota-public.pem` (optional if `config/ota-public.pem` is committed) |
| `VERCEL_TOKEN` | `publish-ota.yml` | Vercel personal/project token (`vercel.com/account/tokens`) |
| `VERCEL_ORG_ID` | `publish-ota.yml` | Vercel team/org ID (from `.vercel/project.json` or Vercel settings) |
| `VERCEL_PROJECT_ID` | `publish-ota.yml` | Vercel project ID for `paraadox` |

> **Important Vercel note:** Because signed `/ota/latest.json` and `/ota/bundles/*.zip` are produced in GitHub Actions (not during un-signed Git builds), **disable Vercel's automatic Git deployment for `main`** (Vercel Project → Settings → Git → Ignored Build Step: `exit 0` or disconnect auto-prod deploys). Otherwise a Git-triggered Vercel build will overwrite `/ota/latest.json` with a deployment missing `/ota/`.

---

## 3. Build the OTA-Enabled Android APK (Manual Only)

`Build Android APK` runs **only** via `workflow_dispatch`:

1. Open **GitHub → Actions → Build Android APK → Run workflow**.
2. Leave optional inputs blank for the baseline production APK (`versionName "1.0"`, `versionCode 1`).
3. Download the `PARADOX-debug-apk` artifact and install it on a physical Android device.
4. Open **CONFIG** (Settings) in the app — verify the minimal footer shows:
   - `v1.0.0 (APK 1) · bundled-xxxxxxxx`
   - `Bundled fallback` (or `Offline — using local build` when airplane mode is on)

The Android portrait lock (`android:screenOrientation="portrait"`) has been removed from `AndroidManifest.xml` in preparation for future landscape work.

---

## 4. Publish a Production OTA Bundle (Automated)

Every push to `main` (ignoring `android/**`, `**.md`, and `build-android-apk.yml`) triggers **`Publish Signed OTA Update`**, which:
1. Runs `npm ci`, `npm run typecheck`, and `npm run build`.
2. Creates a deterministic ZIP from `dist/` (excluding `ota/`, `sw.js`, sourcemaps).
3. Computes SHA-256 hex digest and signs the raw ZIP bytes with **`SHA256withRSA`**.
4. Verifies schema, HTTPS origin (`https://paraadox.vercel.app`), zip-slip safety, SHA-256, and RSA signature (`scripts/verify-ota-bundle.mjs`).
5. Uploads `PARADOX-ota-bundle` as a GitHub Actions artifact.
6. Deploys combined `dist/` + `ota/latest.json` + `ota/bundles/<bundleId>.zip` + `vercel.json` to Vercel Production (`--prod`).

---

## 5. Prepare & Verify the Separate Minimal Test Update

Before shipping UI/gameplay updates, verify OTA end-to-end on a physical Android device:

1. Open **GitHub → Actions → Publish Signed OTA Update → Run workflow**.
2. Fill in:
   - `bundle_id`: `1.0.0-ota-test-1`
   - `update_label`: `OTA-TEST-1`
   - `min_native_version_code`: `1`
   - `notes`: `Minimal physical-device OTA verification`
   - `dry_run`: `false` (or `true` first to inspect the signed artifact without deploying)
3. Launch the installed PARADOX APK on the physical Android device (with internet).
   - Game starts immediately without blocking.
   - Wait ~3–5 seconds (or open **CONFIG** and tap **CHECK**).
   - Status updates to **`Update ready on next restart`**.
4. Force-close and reopen the app.
   - Open **CONFIG**: version indicator should now read **`v1.0.0 (APK 1) · 1.0.0-ota-test-1 · OTA-TEST-1`** with status **`OTA active`**.
   - Confirm existing high scores, settings, and recordings are intact.
5. Enable Airplane Mode, force-close and reopen again.
   - Confirm the app boots straight into the active `OTA-TEST-1` bundle offline.

---

## 6. Local Verification Commands

```bash
npm run typecheck
npm test
npm run build
npm run ota:build -- --bundle-id 1.0.0-ota-test-1 --notes "Local dry run"
npm run ota:verify
```

---

## 7. Security & Rollback Guarantees

- **HTTPS + Origin Lock**: Client rejects any non-`https://` URL, non-`https://paraadox.vercel.app` origin, or path outside `/ota/bundles/*.zip`.
- **RSA Signature Enforcement**: Native `LiveUpdate.java` verifies `SHA256withRSA` against `publicKey` baked into `capacitor.config.ts`. Tampered/unsigned ZIPs are rejected and deleted.
- **Native Version Compatibility**: Manifest `minNativeVersionCode` / `maxNativeVersionCode` are checked against Android `versionCode` before downloading.
- **Automatic Rollback & Blocking**: If a bundle fails to execute `confirmAppReady()` within 10s, the plugin rolls back to the bundled APK assets and adds the bundle ID to both native `getBlockedBundles()` and local `paradox.ota_state.v1` so it is never repeatedly reinstalled.
- **Manual Rollback**: Re-run `Publish Signed OTA Update` from a known-good commit with a new `bundle_id` (always monotonically fresh so devices pick it up).
