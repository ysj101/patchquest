import { openExercisePhase } from './exercise-phase';
// ミッション導入の表示・読み直しと、続きから始めるときのスキップを確かめる
import type { Page } from '@playwright/test';
import { backToList, expect, expectWorkbench, launchButton, openMission, reopenBriefing, reproduceNoteLeak, test, ticketSeals, openHome } from './fixtures';
import { showAdvancedMissions } from './mission-settings';

const briefing = (page: Page) => page.locator('[data-anchor="briefing"]');

test('短い依頼画面では注記が開始ボタンより下にあり、フッターがウィンドウ下端にそろう', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await openMission(page, 'idor');
  const footer = page.locator('footer');
  await expect(footer).toBeInViewport({ ratio: 1 });
  const startButtonBottom = await launchButton(page).evaluate((button) => button.getBoundingClientRect().bottom);
  const distances = await footer.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return { top, bottomGap: Math.abs(window.innerHeight - bottom), scrollOffset: window.scrollY };
  });
  expect(distances.top).toBeGreaterThan(startButtonBottom);
  expect(distances.bottomGap).toBeLessThanOrEqual(1);
  expect(distances.scrollOffset).toBe(0);
});

test('初回の事件と依頼、フッターの注意書きを表示し、Escで閉じて同じiframeのまま読み直せる', async ({ page }) => {
  await openHome(page);
  await openMission(page, 'idor');
  await expect(page.getByRole('heading', { name: 'SECURITY ALERT', exact: true })).toBeVisible();
  await expect(launchButton(page)).toBeFocused();
  await expect(briefing(page)).toContainText('知らない人の非公開メモが出てきました');
  await expect(briefing(page)).toContainText('非公開メモは、書いた本人（持ち主）だけが読めるようにします。');
  // 架空のサービスであることは、フッターに 1 か所だけ示す
  await expect(page.locator('.fictional-label')).toHaveCount(1);
  await expect(page.locator('footer').getByRole('note')).toHaveText('学習用に、わざとセキュリティホールを入れた架空のサービスです。このブラウザの中だけで動いています。');
  await expect(page.locator('.ticket')).not.toContainText('架空');
  await expect(backToList(page)).toBeVisible();
  await expect(page.locator('.ticket')).toContainText('非公開メモを守る');
  await expect(page.locator('.workbench')).toBeHidden();
  // 導入中にも教材アプリを読み込み、読み直しても同じDOMを保つ
  const frame = page.locator('.preview-slot iframe');
  await expect(frame).toHaveCount(1);
  const original = await frame.elementHandle();
  // 文は句点ごとに行を改めて出るので、見た目の改行を含まない文字で比べる
  const incident = await briefing(page).locator('.incident').textContent();
  const goal = await briefing(page).locator('.briefing-goal').textContent();
  if (!incident || !goal) throw new Error('導入に事件か依頼の文がありません');
  await expect(briefing(page)).not.toContainText('守るもの');
  await page.keyboard.press('Escape');
  await expectWorkbench(page);
  await expect(page.locator('.workbench')).not.toContainText(incident);
  // 依頼の文と目標は導入に置き、道具には繰り返さない
  await expect(page.locator('.tools')).not.toContainText(incident);
  await expect(page.locator('.tools')).not.toContainText(goal);
  await expect(page.getByRole('tab', { name: '状況' })).toHaveCount(0);
  await reopenBriefing(page);
  await expect(briefing(page)).toBeVisible();
  await expect(launchButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expectWorkbench(page);
  await expect(briefing(page)).toBeHidden();
  expect(await frame.evaluate((element, previous) => element === previous, original)).toBe(true);
});

for (const phase of ['調査', '対策'] as const) {
  test(`${phase}で「設定」の直前から依頼をキー操作で開き、元の作業に戻れる`, async ({ page }) => {
    await openHome(page);
    await openMission(page, 'idor');
    const request = page.getByRole('button', { name: '依頼を読み直す', exact: true, includeHidden: true });
    await expect(request).toHaveCount(1);
    await expect(request).toBeHidden();
    await launchButton(page).click();
    await openExercisePhase(page, phase);

    const header = page.locator('header.ticket');
    await expect(header.getByRole('button', { name: '依頼を読み直す', exact: true })).toBeVisible();
    await header.getByRole('button', { name: '設定', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(request).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(briefing(page)).toBeVisible();
    await expect(briefing(page)).toContainText('知らない人の非公開メモが出てきました');
    await expect(request).toBeHidden();
    await expect(launchButton(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expectWorkbench(page);
    await expect(page.getByRole('region', { name: phase, exact: true })).toBeVisible();
    await expect(request).toBeVisible();
  });
}

test('同じ課題の再挑戦では導入を再び表示し、続きからは飛ばし、別の課題でも表示する', async ({ page }) => {
  await openHome(page);
  await openMission(page, 'test-pack');
  await launchButton(page).click();
  await backToList(page).click();
  await openMission(page, 'test-pack');
  await expect(briefing(page)).toBeVisible();
  // 続きから始められるのは、達成印が 1 つ付いてから
  await launchButton(page).click();
  await openExercisePhase(page, '調査');
  await reproduceNoteLeak(page);
  await backToList(page).click();
  await openMission(page, 'test-pack', { resume: true });
  await expectWorkbench(page);
  await backToList(page).click();
  await openMission(page, 'stored-xss');
  await expect(briefing(page)).toBeVisible();
});

for (const missionId of ['idor', 'sqli', 'stored-xss', 'onboarding']) {
  test(`${missionId}の導入は動きを減らしてもすぐ読めてスキップできる`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHome(page);
    await showAdvancedMissions(page);
    await openMission(page, missionId);
    await expect(briefing(page).locator('.incident')).not.toBeEmpty();
    await expect(briefing(page).locator('.briefing-goal')).not.toBeEmpty();
    await expect(launchButton(page)).toBeFocused();
    await launchButton(page).click();
    await expectWorkbench(page);
  });
}

test('練習課題を始め直しても導入を表示し、閉じると導入は済みのまま読み直してもガイドは進まない', async ({ page }) => {
  await openHome(page);
  await openMission(page, 'onboarding');
  await page.keyboard.press('Escape');
  await backToList(page).click();
  await openMission(page, 'onboarding');
  await expect(briefing(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expectWorkbench(page);
  const guide = page.getByRole('complementary', { name: '操作ガイド' });
  await expect(guide.locator('.guide-count')).toHaveText('1 / 5');
  await expect(guide.getByRole('heading', { level: 3 })).toHaveText('不具合を体験してみよう');
  await expect(guide.getByRole('list', { name: '練習の手順' })).toContainText('何が起きたか読んでみよう：済み');
  await reopenBriefing(page);
  await page.keyboard.press('Escape');
  await expectWorkbench(page);
  await expect(guide.locator('.guide-count')).toHaveText('1 / 5');
  await expect(guide.getByRole('heading', { level: 3 })).toHaveText('不具合を体験してみよう');
});

test('再現を達成した練習を再読み込みして続きから始めると、導入を飛ばしてなおし方を選ぼうを開く', async ({ page }) => {
  await openHome(page);
  await openMission(page, 'onboarding');
  await launchButton(page).click();
  await openExercisePhase(page, '調査');
  await page.getByRole('button', { name: '送る', exact: true }).click();
  await expect(ticketSeals(page)).toContainText('再現：達成');
  await backToList(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'PatchQuest', exact: true })).toBeVisible();
  await page.reload();
  await openHome(page);
  await openMission(page, 'onboarding', { resume: true });
  await expectWorkbench(page);
  const guide = page.getByRole('complementary', { name: '操作ガイド' });
  await expect(guide.locator('.guide-count')).toHaveText('2 / 5');
  await expect(guide.getByRole('heading', { level: 3 })).toHaveText('なおし方を選ぼう');
});

test('ブラウザに保存できない場合は同じ課題でも毎回導入を表示する', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await openHome(page);
  for (let round = 0; round < 2; round++) {
    await openMission(page, 'onboarding');
    await expect(briefing(page)).toBeVisible();
    await launchButton(page).click();
    await backToList(page).click();
  }
});
