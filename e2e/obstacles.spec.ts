import { expect, test } from '@playwright/test';

const SCENARIOS = ['static', 'orbit', 'patrol', 'shrink'] as const;

for (const scenario of SCENARIOS) {
  test(`preview obstacle scenario "${scenario}" runs cleanly on circle arena`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');

    const continueBtn = page.locator('[data-web-apk-continue]');
    if (await continueBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await continueBtn.click();
    }

    const bar = page.locator('[data-dev-arena-bar]');
    if (!(await bar.isVisible({ timeout: 2000 }).catch(() => false))) {
      test.skip(true, 'Preview arena bar is excluded from non-preview builds');
    }

    await page.locator(`[data-dev-scenario="${scenario}"]`).click();
    await page.locator('[data-dev-arena="circle"]').click();

    await expect(page.locator('#game-canvas')).toBeVisible();
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(350);
    await page.keyboard.press('ShiftLeft');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyD');

    expect(errors).toEqual([]);
  });
}
