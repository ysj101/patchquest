// 配布の更新より前に開いたページ（画面側と Worker が別のビルド）では、課題を動かさずに、読み込み直しを案内する
import type { Page } from '@playwright/test';
import { START_BUTTON, expect, openHome, test } from './fixtures';

const WORKER_SCRIPT = '**/assets/runtime-worker.js?*';
const STALE_REASON = 'このページを開いたあとに、PatchQuest が新しくなりました。ページを読み込み直してください';

const startTestPack = (page: Page) => page.locator('[data-mission="test-pack"]').getByRole('button', { name: START_BUTTON }).click();

/** 配布の更新のあとに取りに行った Worker を再現する。中身は同じで、埋め込まれたビルドの識別子だけが違う */
async function serveWorkerOfAnotherBuild(page: Page): Promise<void> {
  await page.route(WORKER_SCRIPT, async (route) => {
    const hostBuildId = new URL(route.request().url()).searchParams.get('build');
    if (!hostBuildId) throw new Error(`Worker の URL にビルドの識別子がありません: ${route.request().url()}`);
    const response = await route.fetch();
    const script = await response.text();
    if (!script.includes(hostBuildId)) throw new Error('Worker のスクリプトに、画面側と同じビルドの識別子が入っていません');
    await route.fulfill({ response, body: script.replaceAll(hostBuildId, 'another-build') });
  });
}

const updateNotice = (page: Page) => page.getByRole('dialog', { name: 'PatchQuest が新しくなりました' });

test('Worker が別のビルドなら、読み込み直しを案内し、読み込み直すと課題が始まる', async ({ page }) => {
  await serveWorkerOfAnotherBuild(page);
  await openHome(page);
  await startTestPack(page);
  await expect(updateNotice(page)).toBeVisible();
  await expect(page.locator('.exercise')).toBeHidden();

  // 読み込み直したページは、新しい画面側と新しい Worker の組になる
  // 開始前の確認は Worker を何度か起動し直す。応答の途中の要求を残して外すと、その要求の route.fulfill が失敗する
  await page.unrouteAll({ behavior: 'wait' });
  await Promise.all([page.waitForEvent('load'), updateNotice(page).getByRole('button', { name: '読み込み直す' }).click()]);
  await openHome(page);
  await startTestPack(page);
  await expect(page.locator('.exercise')).toBeVisible({ timeout: 60_000 });
  await expect(updateNotice(page)).toBeHidden();
});

test('「あとで」を選ぶと、案内は繰り返さず、止まった理由は開始前の確認に残る', async ({ page }) => {
  await serveWorkerOfAnotherBuild(page);
  await openHome(page);
  await startTestPack(page);
  await updateNotice(page).getByRole('button', { name: 'あとで' }).click();

  const preflight = page.locator('[data-anchor="preflight"]');
  await expect(preflight.getByRole('alert')).toContainText(STALE_REASON);
  // 開始前の確認は何件もの呼び出しで失敗し、もう一度試しても失敗するが、閉じた案内をまた開いて操作をふさがない
  await preflight.getByRole('button', { name: 'もう一度試す' }).click();
  await expect(preflight.getByRole('alert')).toContainText(STALE_REASON);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.exercise')).toBeHidden();
});
