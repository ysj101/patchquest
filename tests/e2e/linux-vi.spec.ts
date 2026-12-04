// 教材アプリ「Linux 端末」で、本物の vi（vim）を開いてファイルを編集できること。
// vi と打つと端末の中に vi の画面が開き、キー入力で編集して :wq で終えると保存される。編集画面（sudoedit）からも vi で開き直せ、
// vi での保存も、編集画面での保存と同じ形で修正の記録に残り、検証の前に再生される
import type { Page } from '@playwright/test';
import { MACHINE, beginMachineMission, enterWorkbench, expect, expectDefended, loginToTerminal, openHome, preview, repairPanel, terminalEditor, terminalInput, terminalOutput, test, testRepair, typeCommand } from './fixtures';
import { showAdvancedMissions } from './mission-settings';

const APPLY = '/usr/local/bin/apply-update';
const UPDATE = '/var/cache/updates/update.sh';
const CHECK = 'sha256sum -c /etc/updates/SHA256SUMS || exit 1';

/** 端末の中に開いた vi の画面 */
const viPanel = (page: Page) => preview(page).getByRole('region', { name: /の編集（vi）$/ });
/** vi が描いた画面（行の並び） */
const viScreen = (page: Page) => viPanel(page).locator('.term-vi-lines');
/** vi へのキー入力を受ける欄 */
const viKeys = (page: Page) => viPanel(page).getByRole('textbox', { name: /^vi（/ });
const lastNote = (page: Page) => terminalOutput(page).locator('.term-note').last();

test('vi でファイルを編集して保存でき、編集画面から vi で開き直して直した操作も、修正の記録として再生される', MACHINE, async ({ page }) => {
  test.setTimeout(300_000);
  await openHome(page);
  await showAdvancedMissions(page);
  await beginMachineMission(page, 'unverified-update');
  await enterWorkbench(page);
  await expect(terminalInput(page)).toBeVisible();

  // vi と打つと、端末の出力と入力欄の代わりに vi の画面が開き、ファイルの中身が出る
  await typeCommand(page, `vi ${UPDATE}`);
  await expect(viPanel(page)).toContainText(`vi: ${UPDATE} を vi で開いています。`);
  await expect(viScreen(page)).toContainText('# 更新 2026.10（配布元が出したもの）');
  await expect(viScreen(page)).toContainText(' 3L, ');
  await expect(viKeys(page)).toBeFocused();
  await expect(terminalInput(page)).toBeHidden();

  // 末尾に 1 行足して、:wq で保存して終える。日本語も入力できる
  await viKeys(page).pressSequentially('Go# 足した行');
  await expect(viScreen(page)).toContainText('-- INSERT --');
  await viKeys(page).press('Escape');
  await viKeys(page).pressSequentially(':wq');
  await viKeys(page).press('Enter');
  await expect(viPanel(page)).toHaveCount(0);
  await expect(lastNote(page)).toHaveText(`${UPDATE} を保存しました`);
  await expect(terminalInput(page)).toBeFocused();
  await typeCommand(page, `tail -n 1 ${UPDATE}`);
  await expect(terminalOutput(page).locator('.term-out').last()).toHaveText('# 足した行');

  // 矢印キーで動いて行を消し、:q! で終えると、ファイルは変わらない
  await typeCommand(page, `vi ${UPDATE}`);
  await expect(viScreen(page)).toContainText('# 足した行');
  await viKeys(page).press('ArrowDown');
  await viKeys(page).pressSequentially('dd');
  await expect(viScreen(page)).not.toContainText('# 更新 2026.10');
  await viKeys(page).pressSequentially(':q!');
  await viKeys(page).press('Enter');
  await expect(viPanel(page)).toHaveCount(0);
  await expect(lastNote(page)).toHaveText(`vi: ${UPDATE} は変更していません`);

  // 「保存せずに閉じる」で、いつでも vi を終えられる。Shift+Tab で、キーボードだけでもボタンへ移れる
  await typeCommand(page, `vi ${UPDATE}`);
  await expect(viScreen(page)).toContainText('# 足した行');
  await viKeys(page).pressSequentially('dd');
  await viKeys(page).press('Shift+Tab');
  await expect(viPanel(page).getByRole('button', { name: '保存せずに閉じる' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(viPanel(page)).toHaveCount(0);
  await expect(lastNote(page)).toContainText('保存せずに閉じました');
  await typeCommand(page, `sed -i '$d' ${UPDATE}`);

  // 書き込めないファイルは読み取り専用で開く
  await typeCommand(page, `vi ${APPLY}`);
  await expect(viScreen(page)).toContainText('sh ./update.sh');
  await viKeys(page).pressSequentially(':set readonly?');
  await viKeys(page).press('Enter');
  await expect(viScreen(page)).toContainText('  readonly');
  await viKeys(page).pressSequentially(':q');
  await viKeys(page).press('Enter');
  await expect(viPanel(page)).toHaveCount(0);

  // 管理者が sudoedit で開いた編集画面から、vi で開き直して 6 行目を書き換える。保存は sudoedit のやり取りとして記録され、再生されて合格する
  await loginToTerminal(page, 'admin');
  await typeCommand(page, `sudoedit ${APPLY}`);
  await terminalEditor(page).getByRole('button', { name: 'vi で開き直す' }).click();
  await expect(terminalEditor(page)).toHaveCount(0);
  await expect(viScreen(page)).toContainText('sh ./update.sh');
  await viKeys(page).pressSequentially(`6Gcc${CHECK}`);
  await viKeys(page).press('Escape');
  await viKeys(page).pressSequentially('ZZ');
  await expect(viPanel(page)).toHaveCount(0);
  await expect(lastNote(page)).toHaveText(`${APPLY} を保存しました`);
  await testRepair(page);
  await expect(repairPanel(page).locator('.repair-log li')).toHaveText([`admin → $ sudoedit ${APPLY}（6 行目を「${CHECK}」に書き換えて保存）`]);
  await expectDefended(page);
});
