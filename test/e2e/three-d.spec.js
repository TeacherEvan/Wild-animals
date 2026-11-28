import { test, expect } from '@playwright/test';

test.describe('Opt-in 3D habitat view', () => {
  test('opens, plays an animation and closes without changing the 2D game', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/');
    await page.waitForSelector('#animalEmoji', { state: 'visible' });

    await page.locator('.mode-btn[data-mode="habitat"]').click();
    const container = page.locator('.habitat-game-container');
    await expect(container).toBeVisible();

    const toggle = container.locator('.three-d-toggle');
    await expect(toggle).toBeVisible();
    await toggle.click();

    const panel = container.locator('.three-d-panel');
    await expect(panel).toBeVisible();
    await expect(panel.locator('canvas.three-d-canvas')).toHaveCount(1);
    await expect(panel).toHaveAttribute('aria-label', '3D habitat view');

    await panel.getByRole('button', { name: 'Play Jump_Arc animation' }).click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    // Core 2D controls remain present and usable while the viewer is open.
    await expect(page.locator('#soundBtn')).toBeVisible();
    await expect(container.locator('.habitat-zone')).toHaveCount(4);

    await toggle.click();
    await expect(panel).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });
});
