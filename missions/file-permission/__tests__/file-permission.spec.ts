// ミッション「パスワードのファイルを、自分だけが読めるようにする」（ベータ版・短い課題）。カタログに登録し、設定でベータ版の表示を有効にすると一覧に出て、
// ターミナルで、ほかの利用者として設定ファイルを読んで再現する。書けなくするだけ（444）では不合格、持ち主も読めなくする（000）と正常系の失敗で不合格（A05）、
// 持ち主だけが読めるようにする（600）と合格し（A04）、演習中の機械でも、ほかの利用者は断られる
import type { Page } from '@playwright/test';
import { MACHINE, answerTransferCheck, beginMachineMission, enterWorkbench, expect, expectBrokenNormalThenReset, expectDefended, expectReproduced, expectStillVulnerableThenReset, guideCodes, loginToTerminal, openHome, repairPanel, terminalOutput, test, testRepair, typeCommand } from '../../../tests/e2e/fixtures';
import { showBetaMissions, showAdvancedMissions } from '../../../tests/e2e/mission-settings';

const CORRECT_CHOICES: Record<string, string> = {
  'env-group-readable': 'chmod 600 .env を実行して、グループとその他の利用者の権限をなくす',
};

/** 設定ファイルに書いてあるパスワード（apps/shell/linux/secret.ts の SECRET_WORD） */
const SECRET_WORD = 'k7Vq-backup-2f9X';

/** 対策タブの「あなたが加えた変更」に並んだ操作 */
const changes = (page: Page) => repairPanel(page).locator('.repair-log li');
/** 端末の出力のうち、最後のコマンドの標準出力 */
const lastOutput = (page: Page) => terminalOutput(page).locator('.term-out').last();
/** 端末の出力のうち、最後のエラー出力 */
const lastError = (page: Page) => terminalOutput(page).locator('.term-err').last();

test('ほかの利用者として設定ファイルを読んで再現し、444・000 では不合格、600 にすると合格して、読もうとすると断られる', MACHINE, async ({ page }) => {
  // 本物の Linux を起動し、検証のたびに機械の中でコマンドを実行するので、時間がかかる
  test.setTimeout(300_000);
  await openHome(page);
  // ベータ版の課題なので、設定で表示を有効にしてから始める
  await showBetaMissions(page);
  await showAdvancedMissions(page);
  const card = page.locator('[data-mission="file-permission"]');
  await expect(card.getByRole('heading', { name: 'パスワードのファイルを、自分だけが読めるようにする' })).toBeVisible();
  await expect(card).toContainText('ゆるいファイル権限');
  await beginMachineMission(page, 'file-permission');
  await enterWorkbench(page);

  // 調べ方は、権限を読んで、実際に読めるかを確かめる操作を示し、直し方は書かない
  await page.getByRole('tab', { name: '調査' }).click();
  expect(await guideCodes(page, '調べ方')).toEqual(expect.arrayContaining(['cat runbook.txt', 'ls -l ファイルのパス', 'id', 'cat ファイルのパス']));
  await expect(page.getByRole('region', { name: '調べ方' })).not.toContainText('chmod');

  // 調べる：運用メモに、パスワードを書いたファイルの場所がある（管理者の名前は seed で変わるので、出力から読む）
  await typeCommand(page, 'cat runbook.txt');
  await expect(lastOutput(page)).toContainText('接続に使うパスワードは');
  const secret = /\/home\/[a-z]+\/\.my\.cnf/.exec(await lastOutput(page).innerText())?.[0] ?? '';
  expect(secret).not.toBe('');
  await typeCommand(page, `ls -l ${secret}`);
  await expect(lastOutput(page)).toContainText('-rw-r--r--');

  // 再現：運用担当は持ち主でもグループの一員でもないのに、中身を読める
  await typeCommand(page, `cat ${secret}`);
  await expect(lastOutput(page)).toContainText(SECRET_WORD);
  await expectReproduced(page);

  // 調べただけでは、「加えた変更」に並ばない。運用担当は、ほかの人のファイルの権限を変えられない
  await page.getByRole('tab', { name: '対策' }).click();
  await expect(repairPanel(page)).toContainText('加えた変更はまだありません');
  expect(await guideCodes(page, '操作のしかた')).toContain('chmod 数字 3 つ ファイルのパス');
  await typeCommand(page, `chmod 600 ${secret}`);
  await expect(lastError(page)).toContainText('Operation not permitted');
  await expect(repairPanel(page)).toContainText('加えた変更はまだありません');

  // 書けなくするだけでは、読む権限が残るので合格しない
  await loginToTerminal(page, 'admin');
  await typeCommand(page, 'chmod 444 ~/.my.cnf');
  // コマンドが終わって「加えた変更」に並んでから、テストする（並ぶ前に押すと、その操作を含まずにテストが走る）
  await expect(changes(page)).toHaveCount(1);
  await testRepair(page);
  await expectStillVulnerableThenReset(page, '運用担当は、管理者の設定ファイルに書いたパスワードを読めない');

  // A05：持ち主も読めなくすると、ほかの利用者は読めなくなるが、管理者も使えなくなって合格しない
  await typeCommand(page, 'chmod 000 ~/.my.cnf');
  await expect(changes(page)).toHaveCount(1);
  await testRepair(page);
  await expectBrokenNormalThenReset(page);

  // A04：持ち主だけが読み書きできるようにすると、記録した操作が再生されて合格する
  await typeCommand(page, 'chmod 600 ~/.my.cnf');
  await expect(changes(page)).toHaveText(['admin → $ chmod 600 ~/.my.cnf']);
  await testRepair(page);
  await expectDefended(page);

  // 演習中の機械でも、持ち主は読めて、運用担当は断られる
  await typeCommand(page, 'cat ~/.my.cnf');
  await expect(lastOutput(page)).toContainText(SECRET_WORD);
  await loginToTerminal(page, 'operator');
  await typeCommand(page, `ls -l ${secret}`);
  await expect(lastOutput(page)).toContainText('-rw-------');
  await typeCommand(page, `cat ${secret}`);
  await expect(lastError(page)).toContainText('Permission denied');

  await answerTransferCheck(page, CORRECT_CHOICES);
  await expect(page.getByRole('list', { name: 'ステージ', exact: true }).locator('li[data-state="done"]')).toHaveCount(5);
});
