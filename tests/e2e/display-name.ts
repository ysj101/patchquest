import { showObservation } from './observation-history';
// メモ帳の表示名を変える操作（教材アプリの画面から・調査タブの定型の操作から）。表示名を題材にする課題パックの E2E が共用する
import type { Locator, Page } from '@playwright/test';
import { expect, preview } from './fixtures';

/** メモ帳の「表示名」の画面を開き直して、表示名を送る */
export async function changeDisplayName(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: '最初の画面を開き直す' }).click();
  const app = preview(page);
  await app.getByRole('button', { name: '表示名', exact: true }).click();
  await app.getByLabel('新しい表示名').fill(name);
  await app.getByRole('button', { name: '変更する' }).click();
}

/**
 * 調査タブの定型の操作で、選択肢（入力欄 field の option）の表示名を送り、観測ログのその行（表示名を変える呼び出し）を開いて返す。
 * status は、その行に出るはずの状態コード
 */
export async function sendDisplayName(page: Page, field: string, option: string, status: number): Promise<Locator> {
  const sent = page.locator('[data-anchor="investigation-log"] details').filter({ hasText: 'PUT /api/me' });
  const before = await sent.count();
  await page.getByLabel(field, { exact: true }).selectOption({ label: option });
  await page.getByRole('button', { name: '送る', exact: true }).click();
  await expect(sent).toHaveCount(before + 1);
  // 新しい記録が先頭に並ぶ
  const entry = sent.first();
  await expect(entry.locator('summary')).toContainText(String(status));
  await showObservation(page, entry);
  await entry.locator('summary').click();
  return entry;
}
