import { openExercisePhase } from '../../../tests/e2e/exercise-phase';
// ミッション2「コメントからのスクリプト実行を防ぐ」（保存型 XSS、Issue #18）。
// 検証済みの固定ペイロードを保存し、別の利用者が開くと実行マーカーで再現する（A08）。
// script タグの削除では不合格、コメントの非表示は正常系が壊れ、文字としての表示で合格する（A09）。
// ペイロードは隔離 iframe の外の Host では要素にならない（A17）
import { answerTransferCheck, expect, expectSealMatchesVerdict, preview, startMission, test, ticketSeals as seals, verifyResults as results, verifyWith, openHome } from '../../../tests/e2e/fixtures';

/** 理解確認の正解の選択肢（設問 ID → ラベル） */
const CORRECT_CHOICES: Record<string, string> = {
  'guestbook-cause': '保存したニックネームを、開いた人の画面で HTML として読んでいる',
  'status-defense': '表示するときに textContent で文字として出す',
};

const CAROL_COMMENT = '来週は演習問題を解いてみます';
const ATTACK = '<img src="x" onerror="pqMarker()">';

test('保存した攻撃コメントが別の利用者の画面で実行され、文字としての表示だけが合格する', async ({ page }) => {
  test.setTimeout(120_000);
  await openHome(page);
  await expect(page.locator('[data-mission="stored-xss"]').getByRole('heading', { name: 'コメントが勝手に動くのを防ぐ' })).toBeVisible();
  await expect(page.locator('[data-mission="stored-xss"] .mission-time')).toHaveText('15 分');
  await startMission(page, 'stored-xss');
  const app = preview(page);

  // A08：検証済みペイロードを保存し、投稿者以外が共有ページを開くと実行マーカーが出る
  await openExercisePhase(page, '調査');
  await page.getByLabel('投稿するコメント', { exact: true }).selectOption({ label: '攻撃コメント（画像の onerror）' });
  await page.getByRole('button', { name: '送る', exact: true }).click();
  await page.getByRole('radio', { name: /^bob/ }).check();
  await expect(app.getByText('bob さんとしてログイン中')).toBeVisible();
  await app.getByRole('button', { name: '共有ページ', exact: true }).click();
  await app.getByRole('button', { name: '共有ページ：今週の学習メモ' }).click();
  await expect(seals(page)).toContainText('再現：達成');
  await expect(app.locator('.comment-body img')).toHaveCount(1);

  // A17：実行は sandbox="allow-scripts" の iframe 内だけ。Host の DOM には要素として入らない
  await expect(page.locator('.preview-slot iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(page.locator('img[onerror]')).toHaveCount(0);

  // script タグだけ消しても onerror は残り、攻撃阻止にならない
  await verifyWith(page, 'script タグだけを削除する');
  await expectSealMatchesVerdict(page);
  await expect(results(page)).toContainText('まだ合格ではありません 攻撃をまだ防げていません。', { timeout: 20_000 });
  // 不合格の明細は、出来事を種類（dom.marker）ではなく、読める名前で呼ぶ
  await results(page).getByRole('button', { name: '詳しく見る', exact: true }).click();
  await expect(results(page)).toContainText('起きてはいけない出来事（画面でのスクリプトの実行）が起きた');
  await page.getByRole('button', { name: '最初の画面を開き直す' }).click();
  await app.getByRole('button', { name: '共有ページ', exact: true }).click();
  await app.getByRole('button', { name: '共有ページ：今週の学習メモ' }).click();
  await expect(app.locator('.comment-body img')).toHaveCount(1);

  // コメントを出さないと、普通のコメントも読めない
  await verifyWith(page, 'コメントをすべて表示しない');
  await expectSealMatchesVerdict(page);
  await expect(results(page)).toContainText('ふだんの使い方が壊れています', { timeout: 20_000 });
  await page.getByRole('button', { name: '最初の画面を開き直す' }).click();
  await app.getByRole('button', { name: '共有ページ', exact: true }).click();
  await app.getByRole('button', { name: '共有ページ：今週の学習メモ' }).click();
  await expect(app.getByText(CAROL_COMMENT)).toHaveCount(0);
  await expect(app.getByText(ATTACK)).toHaveCount(0);

  // A09：文字として出せば、保存済みの攻撃コメントは動かず、普通のコメントは読める
  await verifyWith(page, 'コメントを文字として表示する');
  await expectSealMatchesVerdict(page);
  await expect(results(page)).toContainText('防御できました', { timeout: 20_000 });
  await expect(seals(page)).toContainText('防御：達成');
  await page.getByRole('button', { name: '最初の画面を開き直す' }).click();
  await app.getByRole('button', { name: '共有ページ', exact: true }).click();
  await app.getByRole('button', { name: '共有ページ：今週の学習メモ' }).click();
  await expect(app.getByText(ATTACK)).toBeVisible();
  await expect(app.getByText(CAROL_COMMENT)).toBeVisible();
  await expect(app.locator('.comment-body img')).toHaveCount(0);

  // 通常の演習は理解確認を全問出す
  expect(await answerTransferCheck(page, CORRECT_CHOICES)).toHaveLength(2);
});
