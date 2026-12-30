import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
];

const ARENA_SHAPES = ['square', 'rect', 'circle', 'hex'] as const;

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

for (const shape of ARENA_SHAPES) {
  test(`exercises ${shape} arena gameplay via dev preview selector with dash, corners, and wall sliding`, async ({ page }) => {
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

    const devBtn = page.locator(`[data-dev-arena="${shape}"]`);
    await expect(devBtn).toBeVisible();
    await devBtn.click();

    const canvas = page.locator('#game-canvas');
    await expect(canvas).toBeVisible();

    // Wait past launch transition and countdown into active play
    await page.waitForTimeout(2200);

    // Drive diagonally into upper-right corner/wall with dash
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(250);
    await page.keyboard.press('Space');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyW');

    // Slide down the right wall into bottom-right corner
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyD');
    await page.keyboard.down('KeyA');
    await page.waitForTimeout(250);
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyS');

    // Verify screenshot buffer is non-empty and canvas still visible
    const shot = await canvas.screenshot();
    expect(shot.byteLength).toBeGreaterThan(2000);
    expect(errors).toEqual([]);
  });
}
