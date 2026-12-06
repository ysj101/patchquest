import { openExercisePhase } from '../../../tests/e2e/exercise-phase';
// 課題「エラーの文から、中の作りがもれるのを防ぐ」（CWE-209、Issue #273）。ほかの利用者が使っている表示名を送ると、
// SQLite のエラーの文と SQL の文が応答と画面に出る。決まった文を返してログにだけ残す対策だけが合格し、
// SQL の文だけを外す・成功として返す、は合格しない
import type { Page } from '@playwright/test';
import { changeDisplayName, sendDisplayName } from '../../../tests/e2e/display-name';
import * as e2e from '../../../tests/e2e/fixtures';
import { showBetaMissions } from '../../../tests/e2e/mission-settings';

const { expect, test } = e2e;

/** 理解確認の正解の選択肢（設問 ID → ラベル） */
const CORRECT_CHOICES: Record<string, string> = {
  'shop-error': '画面には「注文を保存できませんでした」のような決まった文を出し、エラーの文と INSERT の文はサーバのログに残す',
};

const SQLITE_MESSAGE = 'UNIQUE constraint failed: users.name';
const SQL = 'UPDATE users SET name = ? WHERE id = ?';
const FIXED = 'その表示名には変えられませんでした。';

/** 調査タブの定型の操作で表示名を送り、観測ログのその行を開いて返す */
const sendFromPanel = (page: Page, label: string, status: number) => sendDisplayName(page, '新しい表示名', label, status);

test('表示名の保存の失敗で内部の情報が応答に出て、決まった文を返してログにだけ残す対策だけが合格する', async ({ page }) => {
  test.setTimeout(180_000);
  await e2e.openHome(page);
  // ベータ版の課題なので、設定で表示を有効にするまで一覧に出ない
  await expect(page.locator('[data-mission="error-leak"]')).toHaveCount(0);
  await showBetaMissions(page);
  await expect(page.locator('[data-mission="error-leak"]').getByRole('heading', { name: 'エラーの文から、中の作りがもれるのを防ぐ' })).toBeVisible();
  await e2e.startMission(page, 'error-leak');
  const app = e2e.preview(page);

  // だれも使っていない表示名は保存できる。これだけでは再現にならない
  await openExercisePhase(page, '調査');
  await sendFromPanel(page, 'だれも使っていない名前（taro.yamada）', 200);
  await expect(e2e.ticketSeals(page)).not.toContainText('再現：達成');

  // ほかの利用者が使っている表示名は、SQLite が断る。応答とログの両方に、エラーの文と SQL の文が出る
  const leaked = await sendFromPanel(page, 'bob さんが使っている名前（bob）', 500);
  await expect(leaked).toContainText(`${SQLITE_MESSAGE} [SQL: ${SQL}]`);
  await expect(leaked).toContainText(`SQL の失敗：SQLITE_CONSTRAINT_UNIQUE: sqlite3 result code 2067: ${SQLITE_MESSAGE}`);
  await expect(e2e.ticketSeals(page)).toContainText('再現：達成');
  await changeDisplayName(page, 'carol');
  await expect(app.getByRole('alert')).toContainText(`${SQLITE_MESSAGE} [SQL: ${SQL}]`);

  // SQL の文だけを外しても、エラーの文から表と列の名前が読める
  await e2e.verifyWith(page, 'SQL の文だけを応答から外し、データベースのエラーの文は返す');
  await e2e.expectSealMatchesVerdict(page);
  await expect(e2e.verifyResults(page)).toContainText('まだ合格ではありません 攻撃をまだ防げていません。', { timeout: 30_000 });
  await changeDisplayName(page, 'carol');
  await expect(app.getByRole('alert')).toContainText(SQLITE_MESSAGE);
  await expect(app.getByRole('alert')).not.toContainText(SQL);

  // 成功として返すと、表示名が変わっていないのに「変えました」と出る
  await e2e.verifyWith(page, '失敗しても、成功（200）として空の応答を返す');
  await e2e.expectSealMatchesVerdict(page);
  await expect(e2e.verifyResults(page)).toContainText('ふだんの使い方が壊れています', { timeout: 30_000 });
  await changeDisplayName(page, 'carol');
  await expect(app.getByRole('status')).toHaveText('表示名を変えました。');
  await expect(app.getByText('carol さんとしてログイン中')).toHaveCount(0);

  // 決まった文を返す対策では、画面には決まった文だけが出て、くわしい内容はログに残る
  await e2e.verifyWith(page, '利用者には決まった文を返し、くわしい内容はログにだけ残す');
  await expect(e2e.verifyResults(page)).toContainText('防御できました', { timeout: 30_000 });
  await e2e.expectSealMatchesVerdict(page);
  await expect(e2e.ticketSeals(page)).toContainText('防御：達成');
  await changeDisplayName(page, 'carol');
  await expect(app.getByRole('alert')).toContainText(FIXED);
  await expect(app.getByRole('alert')).not.toContainText('users');
  await openExercisePhase(page, '調査');
  const fixed = await sendFromPanel(page, 'bob さんが使っている名前（bob）', 409);
  await expect(fixed).toContainText(FIXED);
  await expect(fixed).toContainText(`SQL の失敗：SQLITE_CONSTRAINT_UNIQUE: sqlite3 result code 2067: ${SQLITE_MESSAGE}`);
  await expect(fixed).not.toContainText('[SQL:');

  expect(await e2e.answerTransferCheck(page, CORRECT_CHOICES)).toHaveLength(1);
});
