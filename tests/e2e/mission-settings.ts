// 一覧に出す課題を絞る設定（ベータ版・応用の表示）を、E2E から切り替える
import type { Page } from '@playwright/test';
import { expect, openHome, settingsButton } from './fixtures';

export const missionRows = (page: Page) => page.getByRole('list', { name: '課題の一覧' }).locator('.mission-row');

/** 課題一覧を開いて、出ている行を数えてから、設定を開く。数は、表示を切り替える前の行数 */
export async function openSettingsFromList(page: Page): Promise<number> {
  await openHome(page);
  await expect(missionRows(page).first()).toBeVisible();
  const shownRows = await missionRows(page).count();
  await settingsButton(page).click();
  return shownRows;
}

async function checkMissionSetting(page: Page, name: string): Promise<void> {
  await settingsButton(page).click();
  await page.getByRole('dialog', { name: '設定' }).getByRole('checkbox', { name }).check();
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
}

/** 設定で「ベータ版の課題を表示する」を有効にする。ベータ版の課題を開く E2E の最初に呼ぶ */
export const showBetaMissions = (page: Page): Promise<void> => checkMissionSetting(page, 'ベータ版の課題を表示する');

/** 設定で「応用の課題を表示する」を有効にする。応用の課題を開く E2E の最初に呼ぶ */
export const showAdvancedMissions = (page: Page): Promise<void> => checkMissionSetting(page, '応用の課題を表示する');
