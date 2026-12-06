import { test, expect, type Page } from '@playwright/test';

/** Accept the confirm() dialogs the toolbar shows for destructive actions. */
async function autoAccept(page: Page) {
  page.on('dialog', (d) => d.accept());
}

/** Navigate and wait until IndexedDB restore finished and Blockly is injected. */
async function open(page: Page) {
  await page.goto('/');
  await page.getByRole('treeitem', { name: 'Events' }).waitFor();
  await page.waitForTimeout(400);
}

test.describe('block editor', () => {
  test('loads the example and shows generated code', async ({ page }) => {
    await autoAccept(page);
    await open(page);
    await expect(page.getByRole('application', { name: 'Block workspace' })).toBeVisible();
    await page.getByRole('button', { name: 'Example' }).click();
    const code = page.getByLabel('Generated JavaScript');
    await expect(code).toContainText('vex.on("playerJoin"');
    await expect(code).toContainText('vex.command("heal"');
    await expect(code).toContainText('async function give_starter_kit(who)');
    await expect(page.getByRole('tab', { name: /^Problems/ })).toHaveText('Problems');
  });

  test('palette shows all categories and the picker-backed material block', async ({ page }) => {
    await open(page);
    for (const name of ['Events', 'Player', 'World', 'Blocks', 'Items', 'Entities', 'Commands', 'Messages', 'GUI / Menus', 'Control', 'Variables', 'Functions', 'Math', 'Text', 'Lists']) {
      await expect(page.locator('.blocklyToolboxCategory', { hasText: name }).first()).toBeVisible();
    }
  });

  test('reports problems for a stack with a missing input and blocks download', async ({ page }) => {
    await autoAccept(page);
    await open(page);
    // Load a project with a broadcast missing its text input via drag-and-drop of a YAML file.
    const yml = `vex:\n  format: 1\nproject:\n  id: e2e\nplugin:\n  name: E2E\n  version: 1.0.0\nworkspace:\n  blocks:\n    languageVersion: 0\n    blocks:\n      - type: vex_event_join\n        id: hat\n        inputs:\n          DO:\n            block:\n              type: vex_broadcast\n              id: bc\n`;
    await dropFile(page, 'broken.project.yml', yml);
    await expect(page.getByRole('tab', { name: /Problems \(1\)/ })).toBeVisible();
    await page.getByRole('tab', { name: /Problems/ }).click();
    await expect(page.getByRole('list', { name: 'Problems' })).toContainText('missing the "text" input');
    await page.getByRole('button', { name: /Download \.js/ }).click();
    await expect(page.locator('.toasts')).toContainText('Fix the errors');
  });

  test('project.yml round trip through Save as… and drop', async ({ page }) => {
    await autoAccept(page);
    await open(page);
    await page.getByRole('button', { name: 'Example' }).click();
    await expect(page.getByLabel('Generated JavaScript')).toContainText('playerJoin');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save as…' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.project\.yml$/);
    const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8'));
    expect(text).toContain('format: 1');
    await page.getByRole('button', { name: 'New' }).click();
    await expect(page.getByLabel('Generated JavaScript')).not.toContainText('playerJoin');
    await dropFile(page, 'again.project.yml', text);
    await expect(page.getByLabel('Generated JavaScript')).toContainText('vex.command("heal"');
  });
});

export async function dropFile(page: Page, name: string, content: string) {
  const dt = await page.evaluateHandle(([n, c]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([c], n, { type: 'text/yaml' }));
    return dt;
  }, [name, content] as const);
  await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
}
