import type { Page } from '@playwright/test';
import { readApproachCards } from './fixtures';

/** 調査の「調べ方」か、対策の「操作のしかた」のカードを 1 枚目から順に送り、出てきたコードの文字を集める */
export async function guideCodes(page: Page, name: '調べ方' | '操作のしかた'): Promise<string[]> {
  const optional = page.locator('.investigation-approach:not([open]) summary');
  if (name === '調べ方' && await optional.isVisible()) await optional.click();
  return (await readApproachCards(page.getByRole('region', { name }))).flatMap((card) => card.codes);
}
