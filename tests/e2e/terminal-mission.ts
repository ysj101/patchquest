import { openExercisePhase } from './exercise-phase';
// 端末で調べて直す課題の E2E で共通に使う、画面の見つけ方と確かめ
import type { Page } from '@playwright/test';
import { expect, repairPanel, terminalOutput } from './fixtures';

/** 対策タブの「あなたが加えた変更」に並んだ操作 */
export const repairChanges = (page: Page) => repairPanel(page).locator('.repair-log li');

/** 端末の出力のうち、最後のコマンドの標準出力 */
export const lastTerminalOutput = (page: Page) => terminalOutput(page).locator('.term-out').last();

/** 端末の出力のうち、最後のエラー出力 */
export const lastTerminalError = (page: Page) => terminalOutput(page).locator('.term-err').last();

/** 対策タブを開いて、まだ何も変えていないことを確かめる（調べただけでは「加えた変更」に並ばない） */
export async function expectNoChangesYet(page: Page): Promise<void> {
  await openExercisePhase(page, '対策');
  await expect(repairPanel(page)).toContainText('加えた変更はまだありません');
}
