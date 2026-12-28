# PARADOX — Fight Your Past

A minimalist neon arcade survival game where you fight your own past selves across six 15-second timelines. Every timeline spawns a hostile echo that deterministically replays your exact recorded movements, dashes, attacks, and offensive abilities.

- **Web / PWA:** https://paraadox.vercel.app
- **Android APK (Pre-Release):** [GitHub Releases (`v1.0.0-ota`)](https://github.com/raoParam/Paradox/releases/tag/v1.0.0-ota)
- **Source & CI:** https://github.com/raoParam/Paradox

---

## Gameplay

- **Survive 6 timelines (90s):** Collect 3 amber energy shards before each 15-second timer expires.
- **Persistent HP (100):** Damage carries across timelines; brief spawn protection applies on transitions.
- **Deterministic echoes:** Past selves replay recorded frame-by-frame trajectories and offensive abilities with their original historical parameters.
- **Power & Chaos expansion:**
  - **8 roguelike abilities** drafted between timelines (`Rewind`, `Time Freeze`, `Ghost Mode`, `Magnetic Field`, `Laser Beam`, `Time Bomb`, `Teleport`, `Reflect`).
  - **6 timeline anomalies** (`Black Hole`, `Darkness`, `Shrinking Arena`, `Frozen Ground`, `Meteor Shower`, `Glitch Portals`).
  - Shard collection combos, near-miss bonuses, ready countdown, optional haptics, and distinct clone palettes.

### Controls

- **Desktop:** `WASD` Move · `Space` Pulse · `Shift` Dash · `E` Active Ability · `1-3` Draft Card · `Esc` Pause
- **Mobile:** Multitouch virtual joystick + circular cooldown buttons (`PULSE`, `DASH`, optional active `ABILITY`) with left-handed option in **CONFIG**.

---

## Tech Stack

- **TypeScript + Vite + HTML5 Canvas + Web Audio API** (zero external runtime dependencies, fully client-side)
- **PWA:** Offline service worker (`public/sw.js`), isolated from `/ota/*` paths
- **Android:** **Capacitor 8** (`com.raoparam.paradox`) with hardware acceleration, sticky immersive mode, and no portrait orientation lock
- **Self-Hosted OTA:** **`@capawesome/capacitor-live-update@8.10.0`** serving RSA-SHA256 signed bundles from Vercel

---

## Self-Hosted OTA Updates

PARADOX Android ships with the full offline game bundled inside the APK (no `server.url`). Background updates are fetched from `https://paraadox.vercel.app/ota/latest.json`, verified natively with **`SHA256withRSA`** and **`SHA-256`**, checked against Android `versionCode`, and staged for the **next cold restart** (never mid-gameplay). Broken bundles auto-roll back after `10s` and are blocked from reinstalling.

- **Manual APK builds:** GitHub Actions → **Build Android APK** (`workflow_dispatch` only)
- **Automated signed OTA publishes:** GitHub Actions → **Publish Signed OTA Update** (builds, signs, verifies, and deploys prebuilt static output to Vercel)
- **Full setup & secret docs:** [OTA_DEPLOYMENT.md](./OTA_DEPLOYMENT.md)

---

## Local Development

```bash
npm install
npm run dev        # local dev server
npm run typecheck  # TypeScript check
npm run build      # production build to dist/
npm run cap:build  # build + sync Capacitor Android project
```

### OTA Scripts

```bash
npm run ota:keygen  # generate RSA-2048 keypair (secrets/ is gitignored)
npm run ota:build   # build deterministic ZIP, SHA-256 & RSA-SHA256 latest.json
npm run ota:verify  # verify schema, HTTPS origin, zip-slip, SHA-256 & signature
```
