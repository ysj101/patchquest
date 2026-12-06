import { openExercisePhase } from '../../../tests/e2e/exercise-phase';
// ミッション「広すぎる sudo の許可を絞る」（Issue #153）。カタログに登録しただけで一覧に出て、ターミナルで過剰な許可を見つけて
// 再現し、絞りすぎると正常系の失敗で不合格（A05）、保守の操作の許可だけを外すと合格する（A04）。調べるのも直すのも、
// ターミナルにコマンドを打って行う（visudo の編集画面で行をコメントにする）
import type { Page } from '@playwright/test';
import { MACHINE, answerTransferCheck, beginMachineMission, commentOutWithVisudo, enterWorkbench, expect, expectBrokenNormalThenReset, expectDefended, loginToTerminal, openHome, openTerminalHelp, readApproachCards, repairPanel, startMission, terminalInput, terminalOutput, test, testRepair as verify, ticketSeals as seals, typeCommand, verifyResults as results } from '../../../tests/e2e/fixtures';
import { showAdvancedMissions } from '../../../tests/e2e/mission-settings';

const CORRECT_CHOICES: Record<string, string> = {
  'backup-cause': 'バックアップに必要な分をこえて、すべてのコマンドが許可されている',
  'deploy-defense': '利用者アカウントの管理の許可だけを外し、サービスの再起動の許可は残す',
};

const GUIDE = ['help と入力すると、よく使うコマンドを表示します。', 'ls・cat・grep などのコマンドやパイプ（|）もそのまま使えます。', 'ファイルを書き換えるには、vi 名前 と入力します（本物の vi が開きます）。', 'less や top など、ほかの画面全体を使うプログラムは動きません。', '↑↓ キーで前に入力したコマンドを呼び出せます。', 'Tab キーでコマンド名とファイル名を補完できます。'];
/** 管理者の端末で、運用担当向けの設定の行を visudo でコメントにして保存する */
const disableLines = (page: Page, ...lines: number[]) => commentOutWithVisudo(page, '/etc/sudoers.d/operators', lines);

test('ターミナルで過剰な許可を見つけて再現し、絞りすぎでは不合格、保守の操作の許可だけを外すと合格する', MACHINE, async ({ page }) => {
  // 本物の Linux を起動し、検証のたびに機械の中でコマンドを実行するので、擬似シェルより時間がかかる
  test.setTimeout(240_000);
  await openHome(page);
  await showAdvancedMissions(page);
  const card = page.locator('[data-mission="sudo-misconfig"]');
  await expect(card.getByRole('heading', { name: '広すぎる sudo の許可を絞る' })).toBeVisible();
  await expect(card).toContainText('過剰な sudo 権限');
  // 開始前チェックの間は、ほかの課題より長く待つことを先に伝える
  const started = Date.now();
  await beginMachineMission(page, 'sudo-misconfig');
  // 所要時間を記録に残す（Issue #171。CI のログで見る）
  console.log(`sudo-misconfig の開始前チェック：${((Date.now() - started) / 1000).toFixed(1)} 秒`);
  await enterWorkbench(page);
  await expect(terminalInput(page)).toBeVisible();

  // 「端末の使い方」を開くと出る案内は、本物の Linux で通じる内容。案内どおりに help と打つと、調べるのに使うコマンドが分かる
  await expect(await openTerminalHelp(page)).toHaveText(GUIDE);
  await typeCommand(page, 'help');
  await expect(terminalOutput(page)).toContainText('sudo -l     sudo で実行できる操作の一覧');
  // Tab キーで、機械にあるコマンドの名前を補完できる（パイプの後ろも）
  await terminalInput(page).fill('una');
  await terminalInput(page).press('Tab');
  await expect(terminalInput(page)).toHaveValue('uname ');
  await terminalInput(page).fill('cat runbook.txt | gre');
  await terminalInput(page).press('Tab');
  await expect(terminalInput(page)).toHaveValue('cat runbook.txt | grep ');
  // ファイル名は、機械にある名前を聞いて補完する。補完は、観測ログに並べない（端末を開いた 1 件と help の 1 件だけ）
  await terminalInput(page).fill('cat ru');
  await terminalInput(page).press('Tab');
  await expect(terminalInput(page)).toHaveValue('cat runbook.txt ');
  await terminalInput(page).fill('ls /etc/sudoers.d/ope');
  await terminalInput(page).press('Tab');
  await expect(terminalInput(page)).toHaveValue('ls /etc/sudoers.d/operators ');
  await expect(page.locator('.log-section .log-entry')).toHaveCount(2);
  await terminalInput(page).fill('');
  // 端末の中身は本物の Linux で、パイプも使える
  await typeCommand(page, 'uname -s | tr a-z A-Z');
  await expect(terminalOutput(page)).toContainText('LINUX');

  // 調べる：運用メモでは管理者だけの操作が、運用担当の許可の一覧に入っている
  await typeCommand(page, 'cat runbook.txt');
  await expect(terminalOutput(page)).toContainText('は管理者だけが行う');
  await typeCommand(page, 'sudo -l');
  await expect(terminalOutput(page)).toContainText('NOPASSWD: /usr/local/sbin/');
  const maintenance = (await terminalOutput(page).innerText()).match(/NOPASSWD: (\/usr\/local\/sbin\/[a-z-]+)/)?.[1];
  if (!maintenance) throw new Error('保守の操作が許可の一覧に出ていません');

  // 再現：運用担当が保守の操作を root の権限で実行できる
  await typeCommand(page, `sudo ${maintenance}`);
  await expect(seals(page)).toContainText('再現：達成');
  await expect(page.locator('.result-callout')).toContainText('セキュリティホールを再現できました');

  // A05：日常の運用操作の許可（2 行目）まで外すと、ふだんの使い方が壊れて合格しない
  await loginToTerminal(page, 'admin');
  await disableLines(page, 2);
  await disableLines(page, 3);
  await verify(page);
  await expect(repairPanel(page).locator('.repair-log li')).toHaveCount(2);
  // やり直す：加えた変更が消え、機械も過剰な許可のある状態へ戻る
  await expectBrokenNormalThenReset(page);

  // A04：保守の操作の許可（3 行目）だけを外すと、記録した操作が再生されて合格する
  await disableLines(page, 3);
  await verify(page);
  await expect(repairPanel(page).locator('.repair-log li')).toHaveText([new RegExp(`^admin → \\$ sudo visudo -f /etc/sudoers.d/operators（3 行目を「# [a-z]+ ALL=\\(root\\) NOPASSWD: ${maintenance}」に書き換えて保存）$`)]);
  await expectDefended(page);
  // テストの結果の詳細は、HTTP の形ではなく、コマンド行と終了コードで示す
  await results(page).getByText('詳しく見る').click();
  await expect(results(page).locator('.outcome', { hasText: '運用担当の許可の一覧に、保守の操作が残っていない' }).locator('dd')).toHaveText(['operator が $ sudo -l', '終了コード 0']);
  await expect(results(page).locator('.verify-details')).not.toContainText(/POST \/sh|status \d/);

  // 演習中の機械でも、運用担当の保守の操作は拒否され、許可の一覧からも消えている
  await loginToTerminal(page, 'operator');
  await typeCommand(page, `sudo ${maintenance}`);
  await expect(terminalOutput(page).locator('.term-err')).toContainText('is not allowed to execute');
  await typeCommand(page, 'sudo -l');
  await expect(terminalOutput(page).locator('.term-out')).not.toContainText(maintenance);

  await answerTransferCheck(page, CORRECT_CHOICES);
  await expect(page.getByRole('list', { name: 'ステージ', exact: true }).locator('li[data-state="done"]')).toHaveCount(5);
});

test('調査タブの先頭に、sudo の仕組みと最初に打つコマンドを示す調べ方が出て、対策タブでは設定ファイルの探し方が分かり、直し方のヒントをすぐ開ける', MACHINE, async ({ page }) => {
  // 開始前チェックで本物の Linux を起動するので、既定の上限（30 秒）では足りないことがある
  test.setTimeout(120_000);
  await openHome(page);
  await showAdvancedMissions(page);
  await startMission(page, 'sudo-misconfig');
  await openExercisePhase(page, '調査');
  const approach = page.getByRole('region', { name: '調べ方' });
  // 最初に出るのは 1 枚目だけ。端末に打つコマンドは、地の文と区別したコードとして出る
  await expect(approach.locator('.approach-card:visible')).toContainText('端末は運用担当（operator）として開いています。');
  await expect(approach.locator('code').first()).toHaveCSS('font-family', /monospace/);
  // 「次へ」で 1 枚ずつ送ると、sudo の仕組みと、打つコマンドが順に出る
  expect(await readApproachCards(approach)).toEqual([
    { title: 'だれとして端末を使っているかを確かめる', codes: ['whoami'] },
    { title: '運用メモを読む', codes: ['cat runbook.txt'] },
    { title: 'sudo で動かせるコマンドを見る', codes: ['sudo -l', '(root) NOPASSWD: パス'] },
    { title: '運用メモと許可の一覧を見くらべる', codes: [] },
  ]);
  await expect(approach).not.toContainText('visudo');

  // 調べ方を読んでもヒントの利用には数えず、ヒントは調査タブからも開ける
  await page.getByText('困ったときは', { exact: true }).click();
  const hints = page.getByRole('region', { name: '調査' }).getByRole('region', { name: 'ヒント' });
  await expect(hints.locator('.hint')).toHaveCount(0);
  await hints.getByRole('button', { name: 'ヒント 1（見るところ）を見る' }).click();
  await expect(hints.locator('.hint')).toContainText('sudo -l の一覧に入っていないでしょうか');

  // 対策タブの先頭には、編集する道具の使い方が出る（答えを書いていないことは、全パック共通の tests/unit/pack-guides.test.ts で確かめる）
  await openExercisePhase(page, '対策');
  const guide = page.getByRole('region', { name: '操作のしかた' });
  expect((await readApproachCards(guide)).flatMap((card) => card.codes)).toEqual(['sudo ls /etc/sudoers.d', 'sudo cat ファイルのパス', '/etc/sudoers', '/etc/sudoers.d', 'sudo visudo -f ファイルのパス', 'visudo']);
  await expect(guide.locator('.approach-card:visible')).toContainText('「やり直しの操作」');
  await expect(guide.locator('.approach-card:visible')).toContainText('「最初の状態に戻す」');
  const repair = page.getByRole('region', { name: '対策' });
  const reset = repair.getByRole('button', { name: '最初の状態に戻す' });
  await expect(reset).toBeHidden();
  await repair.getByText('やり直しの操作', { exact: true }).click();
  await expect(reset).toBeVisible();

  // 対策タブのヒントは直し方だけ。調べ方（ヒント 2）を開いていなくても、すぐ開ける
  const repairHints = page.getByRole('region', { name: '対策' }).getByRole('region', { name: 'ヒント' });
  await expect(repairHints.locator('.hint')).toHaveCount(0);
  await repairHints.getByRole('button', { name: 'ヒント 3（直し方）を見る' }).click();
  await expect(repairHints.locator('.hint')).toContainText('sudo visudo -f /etc/sudoers.d/operators');

  // 調べ方のとおりに打つと、比べる 2 つが端末に出る
  await typeCommand(page, 'cat runbook.txt');
  await expect(terminalOutput(page)).toContainText('は管理者だけが行う');
  await typeCommand(page, 'sudo -l');
  await expect(terminalOutput(page)).toContainText('(root) NOPASSWD: /usr/local/sbin/');

  // 操作のしかたのとおりに打つと、ヒントを見なくても直すファイルを探し出せる。運用担当のままでは断られ、管理者なら一覧と中身が出る
  await typeCommand(page, 'sudo ls /etc/sudoers.d');
  await expect(terminalOutput(page)).toContainText('is not allowed to execute');
  await loginToTerminal(page, 'admin');
  await typeCommand(page, 'sudo ls /etc/sudoers.d');
  await expect(terminalOutput(page)).toContainText('operators');
  await typeCommand(page, 'sudo cat /etc/sudoers.d/operators');
  await expect(terminalOutput(page)).toContainText('# 運用担当に sudo で許可する操作');
});

test('機械の配布物を一度読めなくても、止まった理由が示され、「もう一度試す」で始められる', MACHINE, async ({ page }) => {
  test.setTimeout(180_000);
  // 最初の 1 回だけ、機械の状態の取得を失敗させる（配信の入れ替え中や、通信が一瞬切れたとき）
  await page.route('**/linux.state.zst', (route) => route.fulfill({ status: 404, body: '' }), { times: 1 });
  await openHome(page);
  await showAdvancedMissions(page);
  const card = page.locator('[data-mission="sudo-misconfig"]');
  const start = card.getByRole('button', { name: /^(始める|最初から始める)$/ });
  if (await start.isHidden()) await card.getByText('ほかの始め方', { exact: true }).click();
  await start.click();
  const preflight = page.locator('[data-anchor="preflight"]');
  await expect(preflight.getByRole('alert')).toContainText('安全な基準状態のテストを実行できませんでした: 配布物 linux.state.zst を読めません（404）', { timeout: 60_000 });
  // 題名を並べるのではなく、理由を 1 つにまとめて示す
  await expect(preflight.getByRole('alert')).not.toContainText('ログインした利用者として端末を使える');

  await preflight.getByRole('button', { name: 'もう一度試す' }).click();
  await expect(page.locator('.exercise')).toBeVisible({ timeout: 90_000 });
});
