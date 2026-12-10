import type { Locator, Page } from '@playwright/test';
import { expect, openTestPage, tabTo, test } from '../../../tests/e2e/fixtures';

async function openGuide(page: Page): Promise<Locator> {
  await openTestPage(page, 'guide-focus');
  const guide = page.getByRole('complementary', { name: '操作ガイド' });
  await expect(guide.getByRole('heading', { name: 'たしかめよう' })).toBeVisible();
  return guide;
}

async function positionOfFocus(page: Page, guide: Locator, target: Locator) {
  await expect(target).toBeFocused();
  const viewport = page.viewportSize();
  const [band, button] = await Promise.all([guide.boundingBox(), target.boundingBox()]);
  if (!band || !button || !viewport) throw new Error('ガイドとボタンの位置が取れません');
  return {
    gap: button.y - (band.y + band.height),
    fullyVisible: button.y >= 0 && button.y + button.height <= viewport.height,
  };
}

async function focusMoves(page: Page, guide: Locator) {
  const target = page.locator('[data-anchor="verify"]');
  await page.getByRole('radio', { name: /保存するときに文字数を確かめる/ }).focus();
  await tabTo(page, target);
  const tab = await positionOfFocus(page, guide, target);
  await page.getByRole('button', { name: '調査へ戻る', exact: true }).click();
  await expect(target).toBeHidden();
  await guide.getByRole('button', { name: '場所を表示', exact: true }).click();
  return { tab, show: await positionOfFocus(page, guide, target) };
}

test('640×400でガイドの固定を外すと、Tabと「場所を表示」で移った先が隠れない', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  const guide = await openGuide(page);
  await expect(guide).toHaveCSS('position', 'static');
  const { tab, show } = await focusMoves(page, guide);
  for (const result of [tab, show]) {
    expect(result.fullyVisible).toBe(true);
    expect(result.gap).toBeGreaterThanOrEqual(0);
  }
});

test('640×400でガイドを固定して高さ分の余白を取る案も、同じ操作で比較する', async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 400 });
  const guide = await openGuide(page);
  await guide.evaluate((element) => {
    element.style.position = 'sticky';
    document.documentElement.style.scrollPaddingTop = `${element.getBoundingClientRect().height}px`;
  });
  await expect(guide).toHaveCSS('position', 'sticky');
  const result = await focusMoves(page, guide);
  await info.attach('browser-comparison', {
    body: JSON.stringify(result), contentType: 'application/json',
  });
});

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`${viewport.width}×${viewport.height}ではガイドを固定し、スキップと閉じる操作も使える`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const guide = await openGuide(page);
    await expect(guide).toHaveCSS('position', 'sticky');
    await guide.getByRole('button', { name: 'このステップを飛ばす', exact: true }).click();
    await expect(guide.getByRole('heading', { name: 'ふりかえろう' })).toBeVisible();
    await guide.getByRole('button', { name: 'ガイドを閉じる', exact: true }).click();
    await expect(guide).toBeHidden();
  });
}
