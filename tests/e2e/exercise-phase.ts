import { expect, type Page } from '@playwright/test';

const workPhase = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

export async function openExercisePhase(page: Page, phase: '調査' | '対策' | '振り返り'): Promise<void> {
  if (await workPhase(page, phase).isVisible()) return;
  if (phase === '対策') {
    await page.getByRole('button', { name: /^(対策へ進む|対策へ戻る)$/ }).click();
  } else if (phase === '調査') {
    await openExercisePhase(page, '対策');
    await page.getByRole('button', { name: '調査へ戻る', exact: true }).click();
  } else {
    await openExercisePhase(page, '対策');
    await page.getByRole('button', { name: '振り返りへ進む', exact: true }).click();
  }
  await expect(workPhase(page, phase)).toBeVisible();
}

/** 対策の「最初の状態に戻す」を押し、確認して戻す */
export async function resetToInitial(page: Page): Promise<void> {
  const reset = page.locator('[data-anchor="reset"]');
  if ((await reset.getAttribute('open')) === null) await reset.locator('summary').click();
  await reset.getByRole('button', { name: '最初の状態に戻す', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '最初の状態に戻す' }).click();
}
