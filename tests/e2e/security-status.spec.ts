import { openExercisePhase } from './exercise-phase';
// 修正前後の実測と、再開後も残る改善履歴を確認する。
import { expect, openMission, startMission, test, verifyResults, verifyWith } from './fixtures';

function passedCount(heading: string): number {
  const open = heading.indexOf('（');
  const slash = heading.indexOf('/', open + 1);
  const count = Number(heading.slice(open + 1, slash));
  if (open < 0 || slash < 0 || !Number.isInteger(count)) throw new Error(`合格数を読めません: ${heading}`);
  return count;
}

test('不十分な対策・全面停止・正しい対策の結論と、改善履歴を保存して再開できる', async ({ page }) => {
  await startMission(page, 'test-pack');
  await verifyWith(page, '表示だけ変える');
  const results = verifyResults(page);
  const conclusions = results.locator('.verify-conclusions');
  await expect(conclusions.locator('[data-group="attack"]')).toContainText('攻撃が通ってしまう');
  await expect(conclusions).not.toContainText('%');
  await expect(conclusions.locator('> :last-child')).toHaveClass('conclusion-why');
  await expect(conclusions.locator('> :last-child')).toHaveText('表示を変えただけでは、ID を直接指定した取得が通り、他人のノートが読めました。');
  await expect(results.locator('.security-status')).toHaveCount(0);
  await expect(results.locator('.outcome').first()).toBeHidden();
  const normalHeading = results.locator('.result-group h4', { hasText: 'ふだんの使い方ができるか' });
  const original = passedCount((await normalHeading.textContent()) ?? '');
  await expect(page.getByRole('button', { name: '振り返りへ進む' })).toBeHidden();
  await expect(page.locator('.security-history > ol > li')).toHaveCount(1);

  await verifyWith(page, 'すべて拒否する');
  await expect(conclusions.locator('[data-group="normal"]')).toContainText('不合格');
  const stopped = passedCount((await normalHeading.textContent()) ?? '');
  expect(stopped, '全面停止では正常系の合格数が減る').toBeLessThan(original);

  await verifyWith(page, '所有者を照合する');
  await expect(conclusions.locator('[data-group="attack"]')).toContainText('合格');
  await expect(conclusions.locator('.conclusion-why')).toHaveCount(0);
  await expect(conclusions).not.toContainText('%');
  const history = page.locator('.security-history');
  const entries = history.locator(':scope > ol > li');
  await expect(entries).toHaveCount(3);
  for (const [index, label] of ['表示だけ変える', 'すべて拒否する', '所有者を照合する'].entries()) {
    await expect(entries.nth(index)).toContainText(label);
  }
  await expect(entries.nth(1)).toContainText('攻撃を防げたか 0→1');
  await expect(entries.nth(2)).toContainText('防御できました');
  const times = await entries.locator('time').evaluateAll((elements) => elements.map((element) => element.getAttribute('datetime')));
  expect(times, '時刻順に履歴が並ぶ').toEqual([...times].sort());
  const saved = await history.innerText();
  await page.reload();
  await openMission(page, 'test-pack', { resume: true });
  await openExercisePhase(page, '対策');
  await expect(history).toHaveText(saved, { useInnerText: true });
  await verifyWith(page, '所有者を照合する');
  await openExercisePhase(page, '振り返り');
  await expect(page.locator('.debrief .security-status')).toHaveCount(0);
  // 道具パネルが広くても、原因・覚えておくこと・理由は横に並べず、読む順に縦に並べる
  await page.setViewportSize({ width: 1800, height: 900 });
  const boxes = await page.locator('.debrief').locator('.debrief-cause, .debrief-takeaway, .debrief-reason').evaluateAll((sections) =>
    sections.map((section) => {
      const { top, bottom, left } = section.getBoundingClientRect();
      return { top, bottom, left };
    }),
  );
  expect(boxes).toHaveLength(3);
  for (const [index, box] of boxes.entries()) {
    expect(box.left).toBe(boxes[0]?.left);
    if (index > 0) expect(box.top).toBeGreaterThanOrEqual(boxes[index - 1]?.bottom ?? Infinity);
  }
  await openExercisePhase(page, '対策');
  await expect(verifyResults(page).locator('.verify-conclusions')).toContainText('合格');
  await expect(verifyResults(page)).not.toContainText('%');
});

test('対策取り消し・リセット・再開後は古い検証結果を知らせ、振り返りへの操作を出さない', async ({ page }) => {
  await startMission(page, 'test-pack');
  await verifyWith(page, '所有者を照合する');
  await expect(verifyResults(page).locator('.verify-conclusions')).not.toContainText('%');
  const warning = verifyResults(page).locator('.banner-warn');
  const next = page.getByRole('button', { name: '振り返りへ進む' });
  await expect(next).toBeVisible();
  await page.getByRole('button', { name: '対策を外す', exact: true }).click();
  await openExercisePhase(page, '対策');
  await expect(next).toBeHidden();
  await expect(warning).toHaveText('対策を変えたので、これは前の結果です。もう一度テストしてください。');
  await openExercisePhase(page, '対策');
  await page.getByRole('button', { name: '最初の状態に戻す', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '最初の状態に戻す', exact: true }).click();
  await openExercisePhase(page, '対策');
  await expect(next).toBeHidden();
  await expect(warning).toBeVisible();
  await page.reload();
  await openMission(page, 'test-pack', { resume: true });
  await openExercisePhase(page, '対策');
  await expect(next).toBeHidden();
  await expect(warning).toBeVisible();
  await verifyWith(page, '所有者を照合する');
  await expect(verifyResults(page).locator('[data-group="attack"]')).toContainText('合格');
  await openExercisePhase(page, '対策');
  await expect(next).toBeHidden();
  await expect(warning).toHaveCount(0);
});
