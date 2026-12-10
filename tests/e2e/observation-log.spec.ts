// 観測ログは調査・対策の末尾に最新3件を出し、同じ演習の記録を共有する（Issue #358）
import { openExercisePhase } from './exercise-phase';
import { showObservation } from './observation-history';
import type { Locator, Page } from '@playwright/test';
import { expect, preview, reproduceNoteLeak, startMission, test, verifyResults, verifyWith } from './fixtures';

const VIEWERS = ['bob', '未ログイン', 'alice'] as const;

/** 利用者を切り替え、観測ログが1件増えるまで待つ */
async function switchViewer(page: Page, name: string): Promise<void> {
  const items = page.locator('#observations > li');
  const before = await items.count();
  await page.getByRole('radio', { name, exact: true }).check();
  await expect(items).toHaveCount(before + 1);
}

/** 観測ログが count 件になるまで、表示する利用者を切り替える */
async function fillTo(page: Page, count: number): Promise<void> {
  const items = page.locator('#observations > li');
  let step = 0;
  while ((await items.count()) < count) {
    const name = VIEWERS[step % VIEWERS.length];
    if (name === undefined || step >= VIEWERS.length * 2) throw new Error(`観測ログが ${count} 件になりません`);
    step += 1;
    await switchViewer(page, name);
  }
}

/** 観測ログが、その作業ペインの最後の要素として見えている */
async function expectLogAtEnd(page: Page, phase: '調査' | '対策'): Promise<void> {
  const log = page.getByRole('region', { name: phase, exact: true }).locator('[data-anchor="investigation-log"]');
  await expect(log).toBeVisible();
  const atEnd = await log.evaluate((element) => element.parentElement?.lastElementChild === element);
  expect(atEnd).toBe(true);
  await expect(page.locator('.app-pane .log-section')).toHaveCount(0);
}

/** 見えている記録の上端。上から新しい順に並んでいるかを見る */
async function tops(items: Locator): Promise<number[]> {
  const count = await items.count();
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const box = await items.nth(index).boundingBox();
    if (!box) throw new Error(`観測ログの ${index + 1} 件目が画面にありません`);
    values.push(box.y);
  }
  return values;
}

test('履歴が3件のときは全件を出し、4件目から一覧の後ろで開閉する', async ({ page }) => {
  await startMission(page, 'test-pack');
  await expect(preview(page).locator('li').first()).toBeVisible();
  await expectLogAtEnd(page, '調査');

  await fillTo(page, 3);
  const items = page.locator('#observations > li');
  await expect(items).toHaveCount(3);
  await expect(page.locator('#observations > li:visible')).toHaveCount(3);
  await expect(page.locator('.log-history > button')).toBeHidden();

  await fillTo(page, 4);
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toBeVisible();
  await expect(items.nth(1)).toBeVisible();
  await expect(items.nth(2)).toBeVisible();
  await expect(items.nth(3)).toBeHidden();
  await expect(page.locator('.log-history > ol + button')).toHaveText('以前の記録を表示');

  await showObservation(page, items.nth(3));
  const [first, second, third, fourth] = await tops(items);
  if (first === undefined || second === undefined || third === undefined || fourth === undefined) throw new Error('観測ログの位置を読めません');
  expect(first).toBeLessThan(second);
  expect(second).toBeLessThan(third);
  expect(third).toBeLessThan(fourth);
  const hide = page.getByRole('button', { name: '以前の記録を隠す', exact: true });
  const hideBox = await hide.boundingBox();
  if (!hideBox) throw new Error('以前の記録を隠す が画面にありません');
  expect(fourth).toBeLessThan(hideBox.y);

  await hide.click();
  await expect(items.nth(3)).toBeHidden();
  await expect(items.nth(2)).toBeVisible();
  await expect(page.locator('.log-history > ol + button')).toHaveText('以前の記録を表示');
});

test('調査と対策で同じ記録と詳細を引き継ぎ、プレビューの下と振り返りには出さない', async ({ page }) => {
  await startMission(page, 'test-pack');
  await expect(preview(page).locator('li').first()).toBeVisible();
  await expectLogAtEnd(page, '調査');

  const entry = page.locator('.log-entry').first();
  await entry.locator('summary').click();
  await expect(entry.locator('.log-block').first()).toBeVisible();
  const summary = await entry.locator('.log-summary').innerText();
  const detail = await entry.locator('.log-block').first().innerText();

  await openExercisePhase(page, '対策');
  await expectLogAtEnd(page, '対策');
  await expect(page.getByRole('region', { name: '調査', exact: true }).locator('.log-section')).toHaveCount(0);
  const moved = page.getByRole('region', { name: '対策', exact: true }).locator('.log-entry').first();
  await expect(moved).toHaveAttribute('open', '');
  await expect(moved.locator('.log-summary')).toHaveText(summary);
  expect(await moved.locator('.log-block').first().innerText()).toBe(detail);

  await openExercisePhase(page, '調査');
  await expectLogAtEnd(page, '調査');
  await expect(page.locator('.log-entry').first()).toHaveAttribute('open', '');

  await reproduceNoteLeak(page);
  await verifyWith(page, '所有者を照合する');
  await expect(verifyResults(page)).toContainText('防御できました', { timeout: 20_000 });
  await openExercisePhase(page, '振り返り');
  await expect(page.locator('[data-anchor="investigation-log"]')).toHaveCount(0);
  await expect(page.locator('.app-pane .log-section')).toHaveCount(0);

  await openExercisePhase(page, '対策');
  await expectLogAtEnd(page, '対策');
  // 開くと :not([open]) ではなくなるので、押す前に番号を控えて、同じ行の詳細を見る
  const closedSummary = page.locator('#observations > li:visible details:not([open]) summary').first();
  const no = await closedSummary.locator('.log-no').innerText();
  await closedSummary.click();
  const opened = page.locator('.log-entry').filter({ has: page.locator('.log-no', { hasText: new RegExp(`^${no}$`) }) });
  await expect(opened).toHaveAttribute('open', '');
  await expect(opened.locator('.log-block').first()).toBeVisible();
});
