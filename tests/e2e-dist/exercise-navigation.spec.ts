import { enterWorkbench, expect, test } from '../e2e/fixtures';

test('配布物の演習画面で調査と対策を行き来できる', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'まずは練習（3 分）' }).click();
  await enterWorkbench(page);

  const investigation = page.getByRole('heading', { name: '調査', exact: true });
  const repair = page.getByRole('heading', { name: '対策', exact: true });
  await expect(investigation).toBeVisible();
  await page.getByRole('button', { name: '対策へ進む', exact: true }).click();
  await expect(repair).toBeFocused();
  await expect(investigation).toBeHidden();
  await page.getByRole('button', { name: '調査へ戻る', exact: true }).click();
  await expect(investigation).toBeFocused();
  await expect(repair).toBeHidden();
});
