import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
];

for (const vp of VIEWPORTS) {
  test(`renders PARADOX arena cleanly at ${vp.width}×${vp.height} with zero console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize(vp);
    await page.goto('/');

    // Dismiss IMDb-style web APK prompt if shown
    const continueBtn = page.locator('[data-web-apk-continue]');
    if (await continueBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await continueBtn.click();
    }

    // Switch to Classic and launch gameplay
    const classicBtn = page.locator('[data-lobby-mode="classic"]');
    if (await classicBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await classicBtn.click();
    }
    await page.locator('[data-action="play"]').click();

    const canvas = page.locator('#game-canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(vp.width * 0.9);
    expect(box!.height).toBeGreaterThanOrEqual(vp.height * 0.9);

    // Hold movement keys into walls/corners to exercise generalized boundary resolution
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(350);
    await page.keyboard.press('Space');
    await page.waitForTimeout(250);
    await page.keyboard.up('KeyD');
    await page.keyboard.up('KeyW');

    expect(errors).toEqual([]);
  });
}
