# PARADOX — Phases 1–6 Stabilization & Validation Report

**Branch:** `refactor/game-foundation`  
**Base Commit:** `0152a97`  
**Date:** 2026-12-28  
**Scope:** Final stabilization of Phases 1–6 (no Phase 7, no merge to `main`, no OTA publish, no APK rebuild).

---

## Automated Verification Summary

| Suite | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** — 0 errors |
| Unit & Integration (Vitest) | `npm test` (`vitest run`) | **PASS** — **11/11 test files, 98/98 tests** (`2.23s`) |
| Production Build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** — `dist/assets/index-DjwSrT2i.js` 294.12 kB (82.71 kB gzip), `index-c6oD3gDa.css` 60.06 kB (11.92 kB gzip) |
| Real Browser E2E (Production Preview) | `http://127.0.0.1:4173` (Chromium) | **PASS** — Desktop (`1280×800`), Mobile Portrait (`390×844`), Mobile Landscape (`844×390`), **0 console errors** |

### Vitest Test Files (11 committed suites, 98 tests)
1. `tests/foundation.test.ts` (11 tests)
2. `tests/game.test.ts` (17 tests)
3. `tests/campaign.test.ts` (6 tests)
4. `tests/economy.test.ts` (8 tests)
5. `tests/store.test.ts` (6 tests)
6. `tests/phase5.test.ts` (12 tests)
7. `tests/phase6.test.ts` (9 tests)
8. `tests/stabilization.test.ts` (8 tests) — **new**
9. `tests/ota.test.ts` (12 tests)
10. `tests/hudLayout.test.ts` (6 tests)
11. `tests/qol.test.ts` (3 tests)

---

## P0 & P1 Stabilization Fixes Applied

### P0 — Functional Blockers
1. **OTA Discovery vs. User-Approved Download (`src/game/ota.ts`, `src/main.ts`)**
   - Split `checkForUpdate()` (discovery-only, emits `update_available` with full `OtaManifest` metadata without downloading) from `approveAndDownloadUpdate()` (downloads and stages only after explicit user consent).
   - Added `dismissAvailableUpdate(bundleId?)` + `getDismissedBundleId()` so `Later` cleanly suppresses the prompt without downloading.
   - Incompatible native versions emit `incompatible` with verified GitHub Releases URL (`VERIFIED_RELEASES_PREFIX`).
   - Startup check (`scheduleStartupCheck`) and manual Settings check (`onCheckOtaUpdate`) both use discovery-only `checkForUpdate()`.
2. **Cursed Abilities Drafting & Lifecycle (`src/game/engine.ts`, `src/ui/screens.ts`, `src/game/types.ts`)**
   - Populated `cursedChoices` on `HudSnapshot` when `level.fracture?.cursedPool` is non-empty during `ability_choice`.
   - Rendered selectable cursed draft cards inside `renderAbilityChoice` with effect & drawback labels.
   - Added `selectCursedAbilityChoice(id)` on `ParadoxSimulation` and `chooseCursedAbility(id)` on `ParadoxEngine`, properly transitioning back to `playing` and resetting `cursedCooldownMaxTicks`.
   - Fixed `selectAbility()` to clear `cursedChoices`.
   - Expired `equippedCursed`, `cursedVulnerabilityTicks`, and `cursedCooldownTicks` on timeline clears when `abilityExhaustion.enabled` is true.
3. **Time Debt & Cursed Touch Controls (`src/ui/controls.ts`, `src/styles.css`, `src/main.ts`)**
   - Added conditional circular mobile touch buttons (`DEBT·N` and active cursed ability button with radial cooldown ring) in `.fracture-touch-strip`, wired to `engine.triggerTimeDebt()` and `engine.triggerCursedAbility()`.
   - Hidden automatically when unavailable so Classic & Chapter 1 HUD remain uncluttered.
4. **Paradox Boss Dual Objective & Bounded Overtime (`src/game/engine.ts`)**
   - `applyBossDamage()` now requires **both** boss defeat **and** `shardsCollectedInTimeline >= shardsPerTimeline` before claiming victory. If boss is defeated early, displays `BOSS DEFEATED — COLLECT SHARDS!`.
   - Added `bossOvertimeUsed` flag: final timeline grants a **single bounded +10s overtime** if boss is still alive; expiring a second time ends the run in defeat (no infinite extensions).
   - Added `BOSS HP/MAX P#` badge in HUD.
5. **Last Chance Timed Survival Objective (`src/game/engine.ts`, `src/ui/screens.ts`)**
   - Added `lastChanceTicksRemaining` ticking down inside `step()`.
   - Clears cleanly with `LAST CHANCE SURVIVED!` when all shards are collected in time; ends run cleanly with `missed_shards` defeat if timer reaches 0.
   - Displayed `LAST Xs` countdown badge in HUD.
6. **Seasonal Event Completion, Milestones & Cosmetics (`src/game/content/events.ts`, `src/main.ts`)**
   - Added `recordSeasonalEventCompletion()` and `getSeasonalEventProgress()`.
   - Wired into `main.ts` `onRunEnded` for `level.chapterId === 'seasonal-events'`.
   - Awards milestone Chronons once via durable `claimedRewardIds`/`processedTxIds` and unlocks `cosmeticRewardId` and `exclusiveCosmeticId` into `ownedCosmeticIds` so earned cosmetics persist after events expire.

### P1 — Correctness
7. **Deterministic Daily Challenge Seed & Original-Date Binding (`src/game/engine.ts`, `src/main.ts`)**
   - Added optional `seed` parameter on `ParadoxEngine.startGame(seed?)`.
   - Captured `activeDailyChallenge` at launch and reused its exact `seed` across retries (`onRestart`).
   - Bound `claimDailyChallengeReward()` to the original `activeDailyChallenge` date even if a run finishes past midnight.
8. **Separate Campaign / Classic / Daily / Event Records (`src/game/persistence/schema.ts`, `src/game/progression/economy.ts`)**
   - Added `dailyRecords` and `eventRecords` maps to `SaveProgressionV2`, initialized in `createDefaultSaveData()`, and sanitized in `migrateSaveData()`.
   - Updated `applyRunCompletionAtomic()` to route runs into `levelRecords` (Campaign), `dailyRecords` (Daily Challenge), `eventRecords` (Seasonal Events), and `classicRecord` (Classic).
9. **Obstacle Placement Validation (`src/game/content/levels.ts`)**
   - Added spawn-clearance and obstacle-to-obstacle overlap checks to `validateLevelConfig()`.

---

## Real Browser E2E Verification (`http://127.0.0.1:4173`)

All checks executed against the Vite production build in Chromium with **0 console errors**:

- **Desktop (`1280×800`)**
  - Homepage loaded (`HTTP 200`), zero horizontal overflow (`1280×800`), Daily Challenge (`DAILY · 12-28 Echo Gauntlet (+160 CR · +200 XP)`) and Seasonal Event (`EVENT · LIVE Winter Festival (FROZEN GROUND)`) cards rendered cleanly.
  - Campaign Map displayed Chapter 1 (10 levels: `01 First Echo`–`10 Awakening`) and Chapter 2 (10 levels: `11 Borrowed Power`–`20 The Paradox`) — **20 levels total**.
  - Store (`CHRONON STORE`, 32 items) and Collection (`6/32`) rendered cleanly.
  - Guide displayed all 4 sections (`BASICS`, `CONTROLS`, `ABILITIES`, `ANOMALIES`).
  - Launched Daily Challenge into gameplay (`HP 90`, `T01/04`, live countdown, 3 shard icons, `GLITCH PORTALS`, `SCORE 0`, fullscreen/settings/pause buttons). Paused cleanly (timer froze at `02.2`), opened in-game Settings (`PAUSED // T01 CONFIG`, timer stayed frozen at `02.2`), returned to lobby.
- **Mobile Portrait (`390×844`)**
  - Homepage zero page-level horizontal overflow (`html`/`body` `390×844`, nav scrolls internally within `350×44`).
  - Active gameplay controls perfectly circular (1:1) and non-overlapping: Joystick `98×98`, `DASH` `55×55`, `PULSE` `66×66`.
- **Mobile Landscape (`844×390`)**
  - Resized mid-gameplay with zero horizontal overflow (`844×390`) and circular controls: Joystick `120×120`, `DASH` `64×64`, `PULSE` `76×76`.
  - Returned to lobby with zero overflow (`844×390`).

---

## Tested vs. Untested / Remaining Limitations

- **Tested:** Typecheck, all 11 Vitest suites (98 tests including deterministic replay, OTA discovery/consent/incompatible URL, cursed drafting/cooldown/exhaustion, boss dual objective & bounded overtime, Last Chance countdown, seasonal event milestones/cosmetics, daily challenge seed & date binding, separate record maps, obstacle validation, save migrations), production build, and live Chromium E2E across desktop, portrait, and landscape.
- **Not executed in this environment (require physical device / external service):**
  - Physical Android device installation & real Capacitor Live Update plugin download/rollback.
  - Actual GitHub-to-Vercel production OTA signing & deployment (intentionally skipped on `refactor/game-foundation`).
  - Playwright CLI runner (`playwright` package is not installed in `node_modules`; browser verification used the built-in Chromium browser runner against `vite preview`).
  - Custom HUD Editor drag/resize persistence for the conditional `.fracture-touch-strip` buttons (currently positioned via fixed safe-area CSS; core Joystick/Pulse/Dash/Ability remain fully customizable in the HUD Editor).
