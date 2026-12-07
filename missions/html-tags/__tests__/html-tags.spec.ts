import { openExercisePhase } from '../../../tests/e2e/exercise-phase';
import { showObservation } from '../../../tests/e2e/observation-history';
// 短い課題「書いた文字が、タグとして読まれる」（Issue #321）。タグを含む文を保存して共有ページを開くと、画面の文字と、
// ブラウザが組み立てた HTML が違う。<b> だけを消す・<…> を全部消す、は合格せず、文字として表示すると合格する
import * as e2e from '../../../tests/e2e/fixtures';
import { showBetaMissions } from '../../../tests/e2e/mission-settings';

const { expect, test } = e2e;

/** 理解確認の正解の選択肢（設問 ID → ラベル） */
const CORRECT_CHOICES: Record<string, string> = {
  'order-note-defense': '確認画面に出すとき、備考を textContent で文字として入れる',
};

test('タグを含む文が、書いたとおりに出ず、文字として表示する対策だけが合格する', async ({ page }) => {
  test.setTimeout(180_000);
  await e2e.openHome(page);
  await expect(page.locator('[data-mission="html-tags"]')).toHaveCount(0);
  await showBetaMissions(page);
  await expect(page.locator('[data-mission="html-tags"]').getByRole('heading', { name: '書いた文字が、タグとして読まれる' })).toBeVisible();
  await expect(page.locator('[data-mission="html-tags"] .mission-time')).toHaveText('5 分');
  await e2e.startMission(page, 'html-tags');
  const approach = page.getByRole('region', { name: '調べ方', exact: true });
  await expect(page.getByLabel('投稿するコメント', { exact: true })).toBeVisible();
  await expect(approach).toBeHidden();
  const readApproach = page.getByText('調べ方を読む', { exact: true });
  await readApproach.press('Enter');
  await expect(approach).toBeVisible();
  await readApproach.press('Enter');
  await expect(approach).toBeHidden();
  const app = e2e.preview(page);
  const comments = app.locator('.comment-body');
  const openSharedPage = async (count: number) => {
    await app.getByRole('button', { name: '共有ページ', exact: true }).click();
    await app.getByRole('button', { name: '共有ページ：今週の学習メモ' }).click();
    await expect(comments).toHaveCount(count);
  };
  const post = async (option: string, total: number) => {
    await openExercisePhase(page, '調査');
    await page.getByLabel('投稿するコメント', { exact: true }).selectOption({ label: option });
    await page.getByRole('button', { name: '送る', exact: true }).click();
    await expect(page.locator('[data-anchor="investigation-log"] details').filter({ hasText: 'POST /api/pages' })).toHaveCount(total);
  };

  // 保存しただけでは再現にならない。共有ページを開くと、画面の文字と、ブラウザが組み立てた HTML が出る
  await post('太字になる文（<b> と </b>）', 1);
  await expect(e2e.ticketSeals(page)).not.toContainText('再現：達成');
  await openSharedPage(3);
  await expect(e2e.ticketSeals(page)).toContainText('再現：達成');
  await expect(comments.locator('b')).toHaveText('10時');
  const renderedRow = async (shownText: string) => {
    const row = page.locator('[data-anchor="investigation-log"] details').filter({ hasText: `画面に出たコメント：${shownText}` }).first();
    await showObservation(page, row);
    await row.locator('summary').click();
    return row;
  };
  await expect(await renderedRow('明日の会議は10時からです')).toContainText('ブラウザが組み立てた HTML：明日の会議は<b>10時</b>からです');

  // 閉じ忘れは、ブラウザが閉じる。属性は、開きタグの中に入る
  await post('閉じ忘れの文（<b> だけ）', 2);
  await post('属性のある文（<span title>）', 3);
  await post('線が引かれる文（<s>）', 4);
  await openSharedPage(6);
  await expect(comments.locator('s')).toHaveText('A棟');
  await expect(comments.locator('span[title="必ず守る日"]')).toHaveText('金曜日');
  await expect(await renderedRow('至急：13時までに返信してください')).toContainText('ブラウザが組み立てた HTML：至急：<b>13時までに返信してください</b>');
  await expect(await renderedRow('提出は金曜日までです')).toContainText('ブラウザが組み立てた HTML：提出は<span title="必ず守る日">金曜日</span>までです');

  // <b> だけを消しても、ほかのタグは残る
  await e2e.verifyWith(page, '<b> と </b> だけを消してから表示する');
  await e2e.expectSealMatchesVerdict(page);
  await expect(e2e.verifyResults(page)).toContainText('まだ合格ではありません 攻撃をまだ防げていません。', { timeout: 30_000 });

  // <…> を全部消すと、書いた文字が読めなくなる
  await e2e.verifyWith(page, '<…> に見える部分を全部消してから表示する');
  await e2e.expectSealMatchesVerdict(page);
  await expect(e2e.verifyResults(page)).toContainText('ふだんの使い方が壊れています', { timeout: 30_000 });

  // 文字として表示すると、保存済みの文が、書いたとおりに読める。HTML では < が &lt; になる
  await e2e.verifyWith(page, 'コメントを文字として表示する');
  await expect(e2e.verifyResults(page)).toContainText('防御できました', { timeout: 30_000 });
  await e2e.expectSealMatchesVerdict(page);
  await expect(e2e.ticketSeals(page)).toContainText('防御：達成');
  await page.getByRole('button', { name: '最初の画面を開き直す' }).click();
  await openSharedPage(6);
  await expect(app.getByText('会議室は<s>A棟</s>B棟に変わりました')).toBeVisible();
  await expect(app.getByText('明日の会議は<b>10時</b>からです')).toBeVisible();
  await expect(comments.locator('b, s, span')).toHaveCount(0);
  await expect(await renderedRow('会議室は<s>A棟</s>B棟に変わりました')).toContainText('ブラウザが組み立てた HTML：会議室は&lt;s&gt;A棟&lt;/s&gt;B棟に変わりました');

  expect(await e2e.answerTransferCheck(page, CORRECT_CHOICES)).toHaveLength(1);
});
