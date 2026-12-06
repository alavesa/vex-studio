import { test, expect, type Page } from '@playwright/test';

async function autoAccept(page: Page) {
  page.on('dialog', (d) => d.accept());
}

async function open(page: Page) {
  await page.goto('/');
  await page.getByRole('treeitem', { name: 'Events' }).waitFor();
  await page.waitForTimeout(400);
}

test.describe('menus, export and deploy', () => {
  test('GUI designer creates a menu that blocks can reference', async ({ page }) => {
    await autoAccept(page);
    await open(page);
    await page.getByRole('tab', { name: /Menus/ }).click();
    await expect(page.getByRole('heading', { name: /Menus/ })).toBeVisible();
    const create = page.getByRole('button', { name: /new menu|add menu|create menu/i }).first();
    await create.click();
    // Some menu exists now; the designer canvas (Konva) renders a canvas element.
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('export panel shows the checklist', async ({ page }) => {
    await autoAccept(page);
    await open(page);
    await page.getByRole('button', { name: 'Example' }).click();
    await page.getByRole('tab', { name: /Export/ }).click();
    await expect(page.getByRole('heading', { name: /Export/ })).toBeVisible();
    await expect(page.getByText(/plugin\.yml|checklist/i).first()).toBeVisible();
  });

  test('deploy panel generates a URL-mode command', async ({ page }) => {
    await autoAccept(page);
    await open(page);
    await page.getByRole('button', { name: 'Example' }).click();
    await page.getByRole('tab', { name: /Deploy/ }).click();
    await expect(page.getByRole('heading', { name: /Deploy/ })).toBeVisible();
    await page.getByRole('button', { name: /Generate command/i }).click();
    await expect(page.getByText(/\/vex apply/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/sha256:[0-9a-f]{64}/).first()).toBeVisible();
  });
});
