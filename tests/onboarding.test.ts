import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_SEEN_KEY,
  ONBOARDING_STEPS,
  isOnboardingOpen,
  markOnboardingSeen,
  shouldShowOnboarding,
} from '../src/ui/onboarding.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('First-time onboarding', () => {
  it('defines four concise illustrated steps covering core loop and campaign launch', () => {
    expect(ONBOARDING_STEPS).toHaveLength(4);
    expect(ONBOARDING_STEPS.map((s) => s.id)).toEqual([
      'move',
      'echoes',
      'abilities',
      'campaign',
    ]);
    for (const step of ONBOARDING_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
      expect(step.svg).toContain('<svg');
    }
  });

  it('shows only to brand-new players and never interrupts returning or seen players', () => {
    const storage = createMemoryStorage();
    expect(isOnboardingOpen()).toBe(false);
    expect(shouldShowOnboarding(storage, false)).toBe(true);
    expect(shouldShowOnboarding(storage, true)).toBe(false);

    markOnboardingSeen(storage);
    expect(storage.getItem(ONBOARDING_SEEN_KEY)).toBe('1');
    expect(shouldShowOnboarding(storage, false)).toBe(false);
  });
});
