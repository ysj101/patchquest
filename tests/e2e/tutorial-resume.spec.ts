import type { Page } from '@playwright/test';
import { idorPack } from '../../missions/idor';
import type { AttemptRecord } from '../../platform/contract';
import { makeAttempt } from '../support/attempt';
import { attemptOf, backToList, enterWorkbench, expect, importProgressFile, openHome, test, ticketSeals } from './fixtures';

const tutorialStartLabel = 'まずは練習（3 分）';
const reproduced = { reproduction: { achieved: true }, defense: { achieved: false }, understanding: { achieved: false } };

const importAttempts = (page: Page, attempts: AttemptRecord[]) => importProgressFile(page, {
  format: 'patchquest-progress',
  schemaVersion: 9,
  exportedAt: '2026-10-20T21:05:00.000Z',
  attempts,
  profile: { achievements: {} },
}, '記録から計算し直しました');

const completedTutorial = makeAttempt('completed-tutorial', {
  missionId: 'onboarding',
  appId: 'memo',
  state: 'Passed',
  badges: { ...reproduced, defense: { achieved: true }, understanding: { achieved: true } },
});

test('一覧の上のボタンから同じ練習に戻り、再現の達成印が残る', async ({ page }) => {
  await openHome(page);
  const hero = page.locator('.hero');
  const start = hero.getByRole('button', { name: tutorialStartLabel, exact: true });
  await expect(start).toBeVisible();
  await start.click();
  await enterWorkbench(page);
  const attempt = await attemptOf(page);
  await page.getByRole('button', { name: '送る', exact: true }).click();
  await expect(ticketSeals(page)).toContainText('再現：達成');

  await backToList(page).click();
  await hero.getByRole('button', { name: '練習を続きから始める', exact: true }).click();
  await expect(page.locator('.exercise')).toBeVisible();
  await expect(page.locator('.exercise')).toHaveAttribute('data-attempt', attempt);
  await expect(ticketSeals(page)).toBeVisible();
  await expect(ticketSeals(page)).toContainText('再現：達成');
});

test('教材の版が異なる途中の練習があれば、一覧の上から新しい演習を始める', async ({ page }) => {
  const oldTutorial = makeAttempt('old-tutorial', {
    missionId: 'onboarding',
    missionVersion: '0.0.0',
    appId: 'memo',
    state: 'Explored',
    badges: reproduced,
  });
  await importAttempts(page, [oldTutorial]);
  await expect(page.locator('[data-mission="onboarding"]').getByRole('button', { name: '最初から始める', exact: true })).toBeVisible();
  await page.locator('.hero').getByRole('button', { name: tutorialStartLabel, exact: true }).click();
  await enterWorkbench(page);
  expect(await attemptOf(page)).not.toBe(oldTutorial.attemptId);
  await expect(ticketSeals(page)).toContainText('再現：未達成');
});

test('練習を終えて再開できる課題があれば、一覧の上から同じ演習に戻る', async ({ page }) => {
  const { id, version, appCompatibility } = idorPack.manifest;
  const otherAttempt = makeAttempt('unfinished-idor', {
    missionId: id,
    missionVersion: version,
    appId: appCompatibility.appId,
    state: 'Explored',
    badges: reproduced,
  });
  await importAttempts(page, [completedTutorial, otherAttempt]);
  await page.locator('.hero').getByRole('button', { name: '続きから：IDOR', exact: true }).click();
  await enterWorkbench(page);
  await expect(page.locator('.exercise')).toHaveAttribute('data-attempt', otherAttempt.attemptId);
  await expect(ticketSeals(page)).toContainText('再現：達成');
});

test('練習を終えて再開できる課題がなければ、一覧の上には設定ボタンだけが出る', async ({ page }) => {
  await importAttempts(page, [completedTutorial]);
  await expect(page.locator('[data-mission="onboarding"]').getByRole('button', { name: 'もう一度解く', exact: true })).toBeVisible();
  const hero = page.locator('.hero');
  await expect(hero.getByRole('button', { name: '設定', exact: true })).toBeVisible();
  await expect(hero.getByRole('button')).toHaveCount(1);
});
