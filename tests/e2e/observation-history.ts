import { expect, type Locator, type Page } from '@playwright/test';

export async function showObservation(page: Page, entry: Locator): Promise<void> {
  await expect(entry).toBeAttached();
  if (await entry.isHidden()) await page.getByRole('button', { name: '以前の記録を表示', exact: true }).click();
  await expect(entry).toBeVisible();
}
