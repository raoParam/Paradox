# PARADOX — Phases 1–6 Release Candidate Validation Report

**Branch:** `refactor/game-foundation`  
**Base Commit:** `856318a`  
**Date:** 2026-12-28  
**Status:** **Release Candidate (Feature Freeze)** — no merge to `main`, no OTA publish, no APK rebuild.

---

## Automated Verification Summary

| Suite | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** — 0 errors |
| Unit & Integration (Vitest) | `npm test` (`vitest run`) | **PASS** — **12/12 test files, 103/103 tests** (`2.14s`) |
| Production Build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** — `dist/assets/index-DEtq4htF.js` 299.37 kB (83.89 kB gzip), `index-c6oD3gDa.css` 60.06 kB (11.92 kB gzip) |
| Smoke Test (CI-reproducible) | `node scripts/smoke-test.mjs` | **PASS** — `dist/index.html`, JS/CSS entries, HTTP 200 on `http://127.0.0.1:4179/` |
| Real Browser E2E (Chromium) | Prior run on `856318a` (`http://127.0.0.1:4173`) | **PASS** — Desktop (`1280×800`), Portrait (`390×844`), Landscape (`844×390`), 0 console errors |

### Committed Vitest Suites (12 files, 103 tests)
1. `tests/foundation.test.ts` (11 tests)
2. `tests/game.test.ts` (17 tests)
3. `tests/campaign.test.ts` (6 tests)
4. `tests/economy.test.ts` (8 tests)
5. `tests/store.test.ts` (6 tests)
6. `tests/phase5.test.ts` (12 tests)
7. `tests/phase6.test.ts` (9 tests)
8. `tests/stabilization.test.ts` (8 tests)
9. `tests/releaseCandidate.test.ts` (5 tests) — **new**
10. `tests/ota.test.ts` (12 tests)
11. `tests/hudLayout.test.ts` (6 tests)
12. `tests/qol.test.ts` (3 tests)

---

## Release Candidate Fixes Applied (since `856318a`)

1. **OTA `Later` & deferred prompts (`src/game/ota.ts`, `src/main.ts`)**
   - `checkForUpdate({ manual: true })` clears `dismissedBundleId` (and `main.ts` clears `otaDismissedBundleId`) so `Later` never permanently suppresses subsequent manual checks.
   - `maybeShowOtaPrompt()` only displays while `screen === 'menu'`, deferring prompts discovered during active runs until the next safe lobby transition.
2. **Rollback save reconciliation (`src/game/persistence/schema.ts`)**
   - Added `reconcileRollbackSaves()` and reconciled `v4`, `v3`, and `v2` candidates inside `loadUnifiedSave()` using `updatedAtIso`.
   - Preserves newer `settings`, `hudLayouts`, union of `ownedCosmeticIds`/`unlockedLevelIds`/`completedLevelIds`/`unlockedAchievementIds`, durable economy ID sets (`processedTxIds`/`processedRunIds`/`claimedRewardIds`), `Math.max` wallet/profile counters, and merged `levelRecords`/`dailyRecords`/`eventRecords`/`classicRecord`.
3. **Cursed ability lifecycle (`src/game/fractureRuntime.ts`, `src/game/engine.ts`)**
   - `Blood Surge` HP cost now applies **only on cast** inside `triggerCursedAbility()`, never on equip.
   - Tracked `glassMirrorOriginalMaxHp` on `FractureRuntime` and restored original `maxHp` when `Glass Mirror` is replaced or expires under `abilityExhaustion`.
4. **Last Chance on lethal damage (`src/game/engine.ts`)**
   - `handleIncomingHostileHit()` now starts the real `lastChanceTicksRemaining` countdown (and adds `timeDebtBonusTicks`) when lethal damage activates Last Chance, matching missed-shards behavior.
5. **Daily/event isolation, seasonal record keys & result summaries (`src/main.ts`, `src/game/content/events.ts`)**
   - Guarded `recordCampaignAttempt(levelId)` behind `engine.getLevel().isCampaign` so Daily Challenge, Seasonal Event, and Classic runs never pollute campaign `levelRecords`.
   - Aligned `getSeasonalEventProgress()` to read `eventRecords[ev.levelConfig.id]` consistently with `applyRunCompletionAtomic()` and `recordSeasonalEventCompletion()`.
   - Included Daily Challenge and Seasonal Event milestone reward line items directly in `lastRewardSummary`.
6. **Level-specific personal best persistence (`src/game/state.ts`)**
   - `recordHighScore()` now compares against persistent `levelRecords`/`dailyRecords`/`eventRecords`/`classicRecord` bests in addition to the truncated global `highScores` array (8 entries).

---

## Remaining Non-Critical Limitations (Documented for Feature Freeze)

- `scripts/smoke-test.mjs` verifies production `dist/` assets and HTTP 200 serving; Playwright CLI is not installed in `node_modules`.
- Physical Android device OTA install/rollback and production GitHub-to-Vercel signed OTA deployment are pending manual release after merge to `main`.
- Conditional `.fracture-touch-strip` buttons (`DEBT` / `CURSE`) use fixed safe-area CSS positioning rather than free-drag slots in the Custom HUD Editor (core Joystick/Pulse/Dash/Ability remain customizable).
