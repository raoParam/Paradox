# PARADOX — Modular Game Architecture

This branch (`refactor/game-foundation`) establishes clean extension points so future chapters, levels, abilities, anomalies, avatars, cosmetics, economy, achievements, and seasonal events can be added via typed registries without restructuring the core loop.

## Layer Boundaries

| Layer | Directory / Files | Responsibility |
|---|---|---|
| **Content Registries** | `src/game/content/registry.ts`, `src/game/content/levels.ts`, `src/game/abilities.ts`, `src/game/anomalies.ts` | Immutable typed registries, level/chapter configs, pool filtering, and validation (`validateLevelConfig`). |
| **Simulation** | `src/game/engine.ts`, `src/game/collision.ts`, `src/game/replay.ts` | Fixed-timestep 60Hz deterministic simulation, collision math, and historical clone replay. |
| **Input** | `src/game/input.ts` | Unified keyboard + simultaneous multitouch pointer state. |
| **Rendering** | `src/game/renderer.ts`, `src/game/lobbyDemo.ts` | Canvas rendering and isolated living lobby backdrop. |
| **Progression Contracts** | `src/game/progression/contracts.ts` | Passive lifecycle hooks (`ProgressionHooks`) and typed ports for future economy, inventory, cosmetics, avatars, achievements, and seasonal events (not yet implemented). |
| **Persistence** | `src/game/persistence/schema.ts`, `src/game/state.ts`, `src/game/hudLayout.ts` | Versioned `SaveDataV2` schema + backward-compatible migration from legacy `v1` keys (legacy keys remain untouched for OTA rollback safety). |
| **UI** | `src/ui/screens.ts`, `src/ui/controls.ts`, `src/ui/hudEditor.ts`, `src/ui/guide.ts`, `src/ui/fullscreen.ts`, `src/ui/icons.ts` | Menus, registry-driven 4-section Guide, normalized circular touch controls, Custom HUD Editor, and web-only fullscreen wrapper. |
| **Updates (OTA)** | `src/game/ota.ts`, `src/game/version.ts`, `scripts/*` | Self-hosted RSA-SHA256 verified Capacitor 8 Live Update client and signing pipeline. |

## Baseline Registration

The shipped game is registered verbatim as:
- **Chapter:** `fracture-core` (`BASELINE_CHAPTER_ID`)
- **Level:** `core-loop-v1` (`BASELINE_LEVEL_ID`)

All numeric parameters mirror `GAME_CONFIG`, guaranteeing identical gameplay balance and deterministic replay.

## Registering New Content

### 1. New Level or Chapter
Add a `LevelConfig` to `src/game/content/levels.ts` (referencing valid IDs from `abilityRegistry` and `anomalyRegistry`), register it in `levelRegistry`, and add its ID to a `ChapterConfig` in `chapterRegistry`. Call `validateLevelConfig(cfg)` — invalid configs fail fast inside `ParadoxSimulation`.

### 2. New Ability or Anomaly
Add the entry to `ABILITY_REGISTRY` (`src/game/abilities.ts`) or `ANOMALY_REGISTRY` (`src/game/anomalies.ts`). `abilityRegistry`, `anomalyRegistry`, and the 4-section Guide (`src/ui/guide.ts`) update automatically from the registries.

### 3. Future Progression / Cosmetics / Economy
Implement any port from `src/game/progression/contracts.ts` and pass a passive `ProgressionHooks` observer into `new ParadoxSimulation(audio, { levelConfig, progressionHooks })`. Hooks are read-only observers and cannot mutate simulation determinism.

### 4. Save Schema Changes
Bump `SAVE_SCHEMA_VERSION` in `src/game/persistence/schema.ts`, add a migration branch inside `migrateSaveData(...)`, and keep legacy `v1` keys untouched unless explicitly deprecated after wide rollout.
