# PARADOX — Permanent Signed Native APK & Hybrid Updates

PARADOX uses a **hybrid update architecture**:

- **Web / UI / Gameplay updates (frequent)**: Delivered via RSA-2048 signed **OTA bundles** (`publish-ota.yml` → Vercel) using `@capawesome/capacitor-live-update`. Zero APK rebuilds required.
- **Native Android updates (rare, approved only)**: Delivered via **`NativeUpdaterPlugin.java`** inside PARADOX. Downloads the permanently signed APK from GitHub Releases, displays live progress, verifies **SHA-256**, **package identity**, **signing certificate SHA-256**, and **versionCode**, handles Android's install permission, and launches the system package installer after explicit user confirmation.

Both paths share **one unified update popup** (`src/ui/otaModal.ts`) showing version, release notes, download size, progress, **Update**, and **Later** — without redirecting players to GitHub during normal updates.

---

## 1. Signing Audit & One-Time Migration

Earlier APKs built with `assembleDebug` used an **ephemeral random debug keystore** created per GitHub Actions run. That key cannot be recovered or reused.

Because Android blocks installing a release-signed APK over a debug-signed APK (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`), players migrating from an older debug APK should follow this **one-time** flow:

1. Open **Settings → Updates → EXPORT** to save `paradox-backup-YYYY-MM-DD.json`.
2. Uninstall the old debug APK once.
3. Install the new permanently signed release APK.
4. Open **Settings → Updates → IMPORT** and select your backup file to restore all progress, cosmetics, Chronons, scores, and settings.

All future signed updates will install cleanly **in place** inside PARADOX with full save preservation.

---

## 2. One-Time Permanent Release Keystore Setup

Generate a permanent release keystore locally (never commit the `.jks` file):

```bash
keytool -genkeypair -v \
  -keystore paradox-release.jks \
  -alias paradox \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

Back up `paradox-release.jks` and its passwords safely offline (password manager).

Encode it to base64 and add these GitHub Actions secrets under **Repo → Settings → Secrets and variables → Actions**:

| Secret Name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Single-line base64 of `paradox-release.jks` (`base64 -w 0 paradox-release.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias (e.g. `paradox`) |
| `ANDROID_KEY_PASSWORD` | Key password |

---

## 3. Triggering an Approved Native Release

`build-android-apk.yml` **never runs on routine web pushes to `main`**.

Trigger it only when shipping a native change (like `AndroidManifest.xml` orientation or Capacitor plugin updates):

1. Push an approved tag `native-v1.1.3` **or** run **GitHub → Actions → Build & Publish Signed Native Android APK → Run workflow**.
2. Provide a strictly increasing `version_code` (e.g. `2`).
3. Toggle `publish_release: true` when ready to attach `PARADOX-vX.Y.Z-bN.apk` and `native-latest.json` to GitHub Releases.
