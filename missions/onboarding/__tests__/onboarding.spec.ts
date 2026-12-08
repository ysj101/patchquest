import { openExercisePhase } from '../../../tests/e2e/exercise-phase';
// オンボーディング（練習用パック）。一覧の「まずは練習」から、操作ガイドに沿って
// 体験する → なおす → たしかめる → ふりかえる を最後まで進められる
import type { Page } from '@playwright/test';
import { expectTargetMarkDrawn } from '../../../tests/support/guide-visibility.mjs';
import { backToList, expect, launchButton, openMission, preview, startMission, test, ticketSeals as seals, verifyWith, openHome } from '../../../tests/e2e/fixtures';

const guide = (page: Page) => page.getByRole('complementary', { name: '操作ガイド' });
const target = (page: Page) => page.locator('[data-guide-target]');

/** ガイドが指定のステップを示している */
async function expectStep(page: Page, count: string, title: string): Promise<void> {
  await expect(guide(page).locator('.guide-count')).toHaveText(count);
  await expect(guide(page).getByRole('heading', { level: 3 })).toHaveText(title);
}

test('「まずは練習」から、操作ガイドに沿って最後まで進められる', async ({ page }) => {
  test.setTimeout(90_000);
  await openHome(page);
  await expect(page.locator('html')).toHaveAttribute('data-motion', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'off' : 'on');
  await expect(guide(page)).toBeHidden();
  await page.getByRole('button', { name: 'まずは練習（3 分）' }).click();

  // 開始前チェックに合格すると、ボタンを押さずに導入へ進む
  await expectStep(page, '1 / 5', '何が起きたか読んでみよう');
  await expect(target(page)).toHaveAttribute('data-anchor', 'briefing', { timeout: 15_000 });
  await guide(page).getByRole('button', { name: '場所を表示' }).click();
  await expect(page.locator('[data-anchor="briefing"]')).toBeFocused();
  await expectTargetMarkDrawn(page);
  await launchButton(page).click();
  await expect(page.locator('.stage-progress')).toBeHidden();

  // 作業台は調査から始まるので、案内先はそのまま操作の区画を指す
  await expectStep(page, '1 / 5', '不具合を体験してみよう');
  await expect(guide(page)).toContainText('今回の依頼を確認できました！');
  await expect(target(page)).toHaveAttribute('data-anchor', 'actions');
  await page.getByRole('button', { name: '送る', exact: true }).click();
  await expect(seals(page)).toContainText('再現：達成');

  // 「場所を表示」は、案内先の作業を開いてフォーカスを移す
  await expectStep(page, '2 / 5', 'なおし方を選ぼう');
  await expect(guide(page)).toContainText('保存できてしまいました');
  const ticket = page.locator('.ticket');
  const repairArrow = ticket.getByRole('button', { name: '対策へ進む' });
  await expect(repairArrow).toHaveAttribute('data-guide-target', '');
  await repairArrow.scrollIntoViewIfNeeded();
  await expectTargetMarkDrawn(page);
  await guide(page).getByRole('button', { name: '場所を表示' }).click();
  await expect(page.getByRole('region', { name: '対策', exact: true })).toBeVisible();
  await expect(page.locator('[data-anchor="defense-panel"]')).toBeFocused();
  await expectTargetMarkDrawn(page);

  // 不十分な対策では「おしい！」と次の手を示し、正しい対策で次へ進む
  await verifyWith(page, '入力欄で 41 文字目を打てなくする');
  await expectStep(page, '3 / 5', 'たしかめよう');
  await expect(guide(page).locator('.guide-retry')).toContainText('おしい！', { timeout: 15_000 });
  await expect(guide(page).locator('.guide-praise')).toHaveCount(0);
  await verifyWith(page, '保存するときに文字数を確かめる');
  await expect(seals(page)).toContainText('防御：達成', { timeout: 15_000 });

  await expectStep(page, '4 / 5', 'ふりかえろう');
  await expect(guide(page)).toContainText('合格！ 攻撃を防げました');
  await expect(ticket.getByRole('button', { name: '振り返りへ進む' })).toHaveAttribute('data-guide-target', '');
  await guide(page).getByRole('button', { name: '場所を表示' }).click();
  await expect(page.getByRole('region', { name: '振り返り', exact: true })).toBeVisible();
  await expect(page.locator('[data-anchor="debrief"]')).toBeFocused();
  await page.getByRole('radio', { name: 'コメントを保存するときに文字数を確かめる' }).check();
  await page.getByRole('button', { name: '答える' }).click();
  await expect(seals(page)).toContainText('理解：達成');

  await expect(guide(page).locator('.guide-count')).toHaveText('完了');
  await expect(guide(page).getByRole('heading', { level: 3 })).toHaveText('練習クリア！');
  await expect(guide(page).getByRole('list', { name: '練習の手順' })).not.toContainText('飛ばした');
  await guide(page).getByRole('button', { name: '課題一覧へ' }).click();

  // 練習を終えたら、一覧の「まずは練習」は出さない
  await expect(guide(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /まずは練習/ })).toHaveCount(0);
  const row = page.locator('[data-mission="onboarding"]');
  await expect(row.getByRole('list', { name: 'スタンプ' })).toHaveCount(0);
  const replay = row.getByRole('button', { name: 'もう一度解く', exact: true });
  await expect(replay).toBeVisible();
  await page.reload();
  await expect(replay).toBeVisible();
});

test('調査で送ったメモが、プレビューの最初の画面に出る', async ({ page }) => {
  await startMission(page, 'onboarding');
  const frame = preview(page);
  await openExercisePhase(page, '調査');
  const title = await page.getByLabel('タイトル（49 文字）').inputValue();
  await expect(frame.getByRole('button', { name: title })).toHaveCount(0);

  await page.getByRole('button', { name: '送る', exact: true }).click();

  const posted = page.locator('.log-entry').filter({ hasText: 'POST /api/memos' }).first();
  await expect(posted.locator('.status')).toHaveText(/201/);
  await expect(frame.getByRole('heading', { name: 'メモ帳' })).toBeVisible();
  await expect(frame.getByRole('button', { name: title })).toBeVisible();
});

test('「入力欄で 41 文字目を打てなくする」を適用すると、画面のタイトル入力欄に上限が付く', async ({ page }) => {
  await startMission(page, 'onboarding');
  const frame = preview(page);
  await frame.getByRole('button', { name: '＋ 新しいメモ' }).click();
  await expect(frame.getByLabel('タイトル')).not.toHaveAttribute('maxlength');

  await openExercisePhase(page, '対策');
  await page.getByRole('radio', { name: /入力欄で 41 文字目を打てなくする/ }).check();
  await frame.getByRole('button', { name: '＋ 新しいメモ' }).click();
  await expect(frame.getByLabel('タイトル')).toHaveAttribute('maxlength', '40');
});

test('ガイドのステップは飛ばせる。練習用でない課題を始めるとガイドは閉じる', async ({ page }) => {
  await startMission(page, 'onboarding');
  await expectStep(page, '1 / 5', '不具合を体験してみよう');
  await guide(page).getByRole('button', { name: 'このステップを飛ばす' }).click();
  await expectStep(page, '2 / 5', 'なおし方を選ぼう');
  await expect(guide(page).locator('.guide-praise')).toHaveCount(0);
  await expect(guide(page).getByRole('list', { name: '練習の手順' })).toContainText('不具合を体験してみよう：飛ばした');

  await backToList(page).click();
  await expect(guide(page)).toBeHidden();
  await page.locator('[data-mission="test-pack"]').getByRole('button', { name: '始める', exact: true }).click();
  await expect(guide(page)).toBeHidden();
  await expect(target(page)).toHaveCount(0);
});

test('練習の操作ガイドを閉じると通常の進行と次の一手を読める', async ({ page }) => {
  await startMission(page, 'onboarding');
  await expect(guide(page)).toBeVisible();
  await expect(page.locator('.stage-progress')).toBeHidden();
  await guide(page).getByRole('button', { name: 'ガイドを閉じる' }).click();
  await expect(guide(page)).toBeHidden();
  await expect(page.locator('.stage-instruction')).toBeVisible();
  await expect(page.locator('.stage-instruction')).toContainText('手がかりを集めます');
});

test('課題のページを離れると操作ガイドと案内先の印が消え、続きから戻ると同じステップでまた出る', async ({ page }) => {
  await startMission(page, 'onboarding');
  await page.getByRole('button', { name: '送る', exact: true }).click();
  await expectStep(page, '2 / 5', 'なおし方を選ぼう');
  await expect(target(page)).toHaveCount(1);

  await backToList(page).click();
  await expect(page.locator('[data-mission="onboarding"]')).toBeVisible();
  await expect(guide(page)).toBeHidden();
  await expect(target(page)).toHaveCount(0);

  await openMission(page, 'onboarding', { resume: true });
  await expectStep(page, '2 / 5', 'なおし方を選ぼう');
  await expect(guide(page)).toBeVisible();
  await expect(target(page)).toHaveCount(1);
});
