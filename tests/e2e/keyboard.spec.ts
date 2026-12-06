// キーボードだけで導入のスキップ・設定変更・再現・対策・理解確認まで完走できることを確かめる。
import { expect, expectSealMatchesVerdict, expectWorkbench, launchButton, preview, settingsButton, tabTo, test, ticketSeals, turnMotionOffWithKeyboard, openHome } from './fixtures';
import { checked } from '../../apps/shared/checked';
import { NotesBody } from '../support/test-app';

test('キーボードだけで導入を飛ばし、動きをオフにして演習を完了できる', async ({ page }) => {
  await openHome(page);
  await tabTo(page, page.locator('[data-mission="test-pack"]').getByRole('button', { name: '始める', exact: true }));
  await page.keyboard.press('Enter');
  await expect(launchButton(page)).toBeFocused({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expectWorkbench(page);
  await expect(preview(page).getByRole('heading', { name: 'ノート（alice）' })).toBeVisible();

  await tabTo(page, settingsButton(page));
  await turnMotionOffWithKeyboard(page);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

  await tabTo(page, '調査');
  await expect(page.getByRole('tab', { name: '調査' })).toBeFocused();
  // 初期画面が残した alice の一覧応答だけを読み、操作はキーボードで行う。
  const entry = page.locator('.log-entry').filter({ hasText: 'alice → GET /notes' }).first();
  await tabTo(page, entry.locator('summary'));
  await page.keyboard.press('Enter');
  const response = await entry.locator('.log-block').nth(1).locator('pre').evaluate((element) => element.textContent);
  if (!response) throw new Error('alice の一覧応答がありません');
  const note = checked(NotesBody, JSON.parse(response), 'GET /notes').notes?.[0];
  if (!note) throw new Error('alice のノートがありません');
  await tabTo(page, page.getByRole('radio', { name: 'alice', exact: true }));
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'bob', exact: true })).toBeChecked();
  await tabTo(page, page.getByLabel('ノート ID', { exact: true }));
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(String(note.id));
  await tabTo(page, '送る');
  await page.keyboard.press('Enter');
  await expect(ticketSeals(page)).toContainText('再現：達成');

  await tabTo(page, '調査');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '対策' })).toBeFocused();
  const defense = page.getByRole('radio', { name: /^所有者を照合する/ });
  // どれも選んでいないときは、Tab で最初の候補に入る。選ぶとその場で使われ、切り替えの後もフォーカスは選んだ候補に残る
  const options = page.locator('.defense-choices input');
  await tabTo(page, options.first());
  await page.keyboard.press('Space');
  for (let moved = 0; moved < 5 && !(await defense.isChecked()); moved++) {
    await expect(options.first()).toBeEnabled();
    await page.keyboard.press('ArrowDown');
  }
  await expect(defense).toBeChecked();
  await expect(defense).toBeFocused();
  await expect(page.getByText('使っている対策：所有者を照合する')).toBeVisible();
  await tabTo(page, '攻撃とふだんの使い方をテストする');
  await page.keyboard.press('Enter');
  await expectSealMatchesVerdict(page);
  await expect(ticketSeals(page)).toContainText('防御：達成');

  await tabTo(page, '対策');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '振り返り' })).toBeFocused();
  // 選択肢の並びは演習ごとに変わる。Tab では最初の選択肢に入り、矢印で正解まで移る
  const answer = page.getByRole('radio', { name: '取得時に所有者を照合する', exact: true });
  await tabTo(page, page.locator('.transfer .choice input').first());
  await page.keyboard.press('Space');
  for (let moved = 0; moved < 5 && !(await answer.isChecked()); moved++) await page.keyboard.press('ArrowDown');
  await expect(answer).toBeChecked();
  await tabTo(page, '答える');
  await page.keyboard.press('Enter');
  for (const seal of ['再現：達成', '防御：達成', '理解：達成']) await expect(ticketSeals(page)).toContainText(seal);
  await expect(page.getByRole('list', { name: 'ステージ', exact: true }).locator('li[data-state="done"]')).toHaveCount(5);
});
