// 応用の課題は、設定で表示を有効にしたときだけ一覧と URL から開けて、一覧では難易度順の最後に「応用」の札で並ぶことを確かめる（応用のテスト専用パックは test-advanced）
import type { Page } from '@playwright/test';
import { expect, openHome, preflightHeading, settingsButton, test } from './fixtures';
import { missionRows as rows, openSettingsFromList } from './mission-settings';

const advancedRow = (page: Page) => page.locator('[data-mission="test-advanced"]');
const advancedLabels = (page: Page) => page.locator('.difficulty-label[data-difficulty="advanced"]');
const toggle = (page: Page) => page.getByRole('dialog', { name: '設定' }).getByRole('checkbox', { name: '応用の課題を表示する' });

test('設定を変えなければ、応用の課題は一覧に出ず、URL でも開けない', async ({ page }) => {
  await openHome(page);
  await expect(rows(page).first()).toBeVisible();
  await expect(advancedLabels(page)).toHaveCount(0);
  await settingsButton(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await page.keyboard.press('Escape');

  await page.goto('/#/missions/test-advanced');
  await expect(page.getByRole('alert')).toHaveText('URL の課題「test-advanced」は見つかりませんでした。課題一覧から選んでください。', { timeout: 15_000 });
  await expect(advancedRow(page)).toHaveCount(0);
});

test('設定で表示を有効にすると、すぐ一覧の最後に「応用」の札つきで並び、URL からも始められて、無効に戻すと消える', async ({ page }) => {
  const hidden = await openSettingsFromList(page);
  await toggle(page).check();
  await expect(advancedRow(page)).toBeVisible();
  const shown = await advancedLabels(page).count();
  await expect(rows(page)).toHaveCount(hidden + shown);
  // 増えた行はすべて応用で、それまでの行の後ろに並ぶ
  await expect(rows(page).nth(hidden - 1).locator('.difficulty-label')).not.toHaveText('応用');
  await expect(rows(page).nth(hidden).locator('.difficulty-label')).toHaveText('応用');
  await expect(page.locator('[data-mission="sqli"] .difficulty-label')).toHaveText('応用');
  await page.getByRole('button', { name: '閉じる', exact: true }).click();

  await page.goto('/#/missions/test-advanced');
  await page.reload();
  await expect(preflightHeading(page)).toBeVisible({ timeout: 15_000 });

  await page.goto('/#/');
  await settingsButton(page).click();
  await toggle(page).uncheck();
  await expect(advancedRow(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(hidden);
});
