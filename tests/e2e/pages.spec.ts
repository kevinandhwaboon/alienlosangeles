import { expect, test } from '@playwright/test';

test('both pages load directly and survive a refresh', async ({ page }) => {
  for (const [path, heading] of [['', 'SALTLINE'], ['sandbox/', 'Sandbox']] as const) {
    await page.goto(path);
    await page.reload();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  }
});
