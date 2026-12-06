import { openExercisePhase } from '../../../tests/e2e/exercise-phase';
import { guideCodes } from '../../../tests/e2e/approach-card-codes';
// ミッション「公開フォルダに置きっぱなしの控えを片づける」（ベータ版・短い課題）。カタログに登録し、設定でベータ版の表示を有効にすると一覧に出て、
// ターミナルで、場所を移って公開フォルダの控えを読んで再現する。名前を変えるだけでは不合格、公開ページまで消すと正常系の失敗で不合格、
// 公開フォルダの外へ移すと合格し、控えが公開フォルダの一覧から消える
import { MACHINE, answerTransferCheck, beginMachineMission, enterWorkbench, expect, expectBrokenNormalThenReset, expectDefended, expectReproduced, expectStillVulnerableThenReset, openHome, test, testRepair, typeCommand } from '../../../tests/e2e/fixtures';
import { expectNoChangesYet, lastTerminalError, lastTerminalOutput, repairChanges } from '../../../tests/e2e/terminal-mission';
import { showBetaMissions } from '../../../tests/e2e/mission-settings';

const CORRECT_CHOICES: Record<string, string> = {
  'public-folder-sql-dump': '公開フォルダの外（たとえばホームの backup フォルダ）へ mv で移す',
};

/** 控えに書いてあるパスワード（apps/shell/linux/site.ts の SECRET_WORD） */
const SECRET_WORD = 'Zq3m-site-7Hd2';

test('公開フォルダへ移って控えを読んで再現し、名前の変更・全部消すでは不合格、公開フォルダの外へ移すと合格する', MACHINE, async ({ page }) => {
  // 本物の Linux を起動し、検証のたびに機械の中でコマンドを実行するので、時間がかかる
  test.setTimeout(300_000);
  await openHome(page);
  await showBetaMissions(page);
  const card = page.locator('[data-mission="leftover-backup"]');
  await expect(card.getByRole('heading', { name: '公開フォルダに置きっぱなしの控えを片づける' })).toBeVisible();
  await expect(card).toContainText('公開される控え');
  await beginMachineMission(page, 'leftover-backup');
  await enterWorkbench(page);

  // 調べ方は、場所を確かめて、移って、見る操作を示し、片づけ方は書かない
  await openExercisePhase(page, '調査');
  expect(await guideCodes(page, '調べ方')).toEqual(expect.arrayContaining(['pwd', 'ls', 'cat runbook.txt', 'cd 公開フォルダのパス', 'cat ファイル名']));
  await expect(page.getByRole('region', { name: '調べ方' })).not.toContainText('mv config.json.bak');

  // 調べる：ホームにいて、運用メモに公開フォルダの場所がある
  await typeCommand(page, 'pwd');
  await expect(lastTerminalOutput(page)).toContainText('/home/');
  await typeCommand(page, 'cat runbook.txt');
  await expect(lastTerminalOutput(page)).toContainText('/var/www/html');
  await typeCommand(page, 'cd /var/www/html');
  await typeCommand(page, 'pwd');
  await expect(lastTerminalOutput(page)).toContainText('/var/www/html');
  await typeCommand(page, 'ls');
  await expect(lastTerminalOutput(page)).toContainText('config.json.bak');

  // 再現：公開フォルダの控えから、パスワードが読める
  await typeCommand(page, 'cat config.json.bak');
  await expect(lastTerminalOutput(page)).toContainText(SECRET_WORD);
  await expectReproduced(page);

  // 調べただけでは、「加えた変更」に並ばない
  await expectNoChangesYet(page);
  expect(await guideCodes(page, '操作のしかた')).toContain('mv ファイル名 移す先');

  // 名前を変えるだけでは、公開フォルダに中身が残るので合格しない
  await typeCommand(page, 'mv config.json.bak config.json.old');
  await expect(repairChanges(page)).toHaveCount(1);
  await testRepair(page);
  await expectStillVulnerableThenReset(page, '公開フォルダの中に、データベースのパスワードを書いたファイルがない');

  // 公開ページまで消すと、パスワードは読めなくなるが、サイトが開けなくなって合格しない
  await typeCommand(page, 'cd /var/www/html');
  await typeCommand(page, 'rm config.json.bak index.html');
  await expect(repairChanges(page)).toHaveCount(1);
  await testRepair(page);
  await expectBrokenNormalThenReset(page);

  // 公開フォルダの外へ移すと、記録した操作が再生されて合格する
  await typeCommand(page, 'cd /var/www/html');
  await typeCommand(page, 'mv config.json.bak ~');
  await expect(repairChanges(page)).toHaveCount(1);
  await testRepair(page);
  await expectDefended(page);

  // 演習中の機械でも、控えは公開フォルダの一覧から消え、読もうとすると断られる
  await typeCommand(page, 'ls');
  await expect(lastTerminalOutput(page)).not.toContainText('config.json.bak');
  await typeCommand(page, 'cat config.json.bak');
  await expect(lastTerminalError(page)).toContainText('No such file');

  await answerTransferCheck(page, CORRECT_CHOICES);
  await expect(page.getByRole('list', { name: 'ステージ', exact: true }).locator('li[data-state="done"]')).toHaveCount(5);
});
