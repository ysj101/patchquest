// ページを返すアプリ（http-pages）の枠の中を、E2E から押すための部品
import { expect, type Locator, type Page } from '@playwright/test';

/** 学習UIの側の枠（iframe 要素）に届いた押下の数。初めて呼んだときから数え始める */
const pressesOnFrameElement = (page: Page): Promise<string | undefined> =>
  page.locator('.preview-slot iframe').evaluate((frame) => {
    if (frame.dataset.pqPresses === undefined) {
      frame.dataset.pqPresses = '0';
      frame.addEventListener('pointerdown', () => {
        frame.dataset.pqPresses = String(Number(frame.dataset.pqPresses) + 1);
      });
    }
    return frame.dataset.pqPresses;
  });

/**
 * ページを返すアプリ（http-pages）の枠の中を押す。枠の中のページは移動のたびに作り直され、開いた直後は、Chrome が押下を
 * 枠の中のページではなく学習UIの側の枠（iframe 要素）へ届けることがある。そのときは、枠の中に届くまで押し直す
 */
export async function clickInPages(page: Page, target: Locator): Promise<void> {
  await expect(async () => {
    const before = await pressesOnFrameElement(page);
    await target.click();
    expect(await pressesOnFrameElement(page), '押下が枠の中のページに届かなかった').toBe(before);
  }).toPass();
}
