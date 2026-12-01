// 配布物の確認（Issue #14）。外部ネットワークを遮断し、新しいブラウザ環境（冷えたキャッシュ）で開く
import { expect, test } from '../e2e/fixtures';

test('展開した配布物を localhost で開くと課題一覧が表示され、エラーが出ない', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'PatchQuest', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('演習に必要なファイルがすべて同梱され、検証用のページは含まれない', async ({ page, request }) => {
  await page.goto('/');
  for (const path of ['/assets/main.js', '/assets/styles.css', '/assets/runtime-worker.js', '/assets/libxml2.js', '/assets/preview.html', '/README.md']) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
  for (const path of ['/assets/avatars/patch.svg', '/assets/avatars/requester.svg']) {
    const avatar = await request.get(path);
    expect(avatar.status(), path).toBe(200);
    expect(avatar.headers()['content-type'], path).toBe('image/svg+xml');
  }
  const wasm = await request.get('/assets/sqlite3.wasm');
  expect(wasm.status()).toBe(200);
  expect(wasm.headers()['content-type']).toBe('application/wasm');
  expect((await request.get('/test/runtime.html')).status()).toBe(404);
});

test('正規表現エンジン PCRE2 と、その版・ソースコードの入手先・ライセンスの全文が同梱されている', async ({ request }) => {
  const wasm = await request.get('/assets/pcre2.wasm');
  expect(wasm.status()).toBe(200);
  expect(wasm.headers()['content-type']).toBe('application/wasm');
  const legal = await request.get('/assets/pcre2.LEGAL.txt');
  expect(legal.status()).toBe(200);
  const text = await legal.text();
  expect(text).toContain('ライセンス：BSD-3-Clause WITH PCRE2-exception');
  expect(text).toContain('https://github.com/PCRE2Project/pcre2/releases/download/');
  expect(text).toContain('Redistributions in binary form must reproduce the above copyright');
  // README からも、同じファイルを案内する
  expect(await (await request.get('/README.md')).text()).toContain('assets/pcre2.LEGAL.txt');
});

test('演習用の機械に入っているソフトウェアの一覧・ソースコードの入手先・ライセンスの全文が同梱されている', async ({ request }) => {
  const legal = await request.get('/assets/linux-machine.LEGAL.txt');
  expect(legal.status()).toBe(200);
  const text = await legal.text();
  expect(text).toContain('■ Linux カーネル 6.18.64（Alpine Linux の linux-virt）\n  ライセンス：GPL-2.0-only');
  expect(text).toContain('https://github.com/ysj101/patchquest/releases/tag/machine-sources-1');
  expect(text).toContain('GNU GENERAL PUBLIC LICENSE\n\t\t       Version 2, June 1991');
  // README からも、同じ場所とファイルを案内する
  const readme = await (await request.get('/README.md')).text();
  expect(readme).toContain('assets/linux-machine.LEGAL.txt');
  expect(readme).toContain('https://github.com/ysj101/patchquest/releases/tag/machine-sources-1');
});

test('XML のパーサー libxml2 のライセンスの全文とソースコードの入手先が同梱されている', async ({ request }) => {
  const legal = await request.get('/assets/libxml2.LEGAL.txt');
  expect(legal.status()).toBe(200);
  const text = await legal.text();
  expect(text).toContain('libxml2-wasm 0.7.2');
  expect(text).toContain('https://github.com/jameslan/libxml2-wasm');
  // ラッパーと libxml2 のそれぞれの著作権表示と、許諾の文
  expect(text).toContain('Copyright (c) 2023 James Lan');
  expect(text).toContain('Copyright (C) 1998-2012 Daniel Veillard.  All Rights Reserved.');
  expect(text).toContain('Permission is hereby granted, free of charge');
  expect(await (await request.get('/README.md')).text()).toContain('assets/libxml2.LEGAL.txt');
});

test('値の形を確かめるライブラリ Zod のライセンスの全文とソースコードの入手先が同梱されている', async ({ request }) => {
  const legal = await request.get('/assets/zod.LEGAL.txt');
  expect(legal.status()).toBe(200);
  const text = await legal.text();
  expect(text).toContain('https://github.com/colinhacks/zod');
  expect(text).toContain('Copyright (c) 2025 Colin McDonnell');
  expect(text).toContain('Permission is hereby granted, free of charge');
  expect(await (await request.get('/README.md')).text()).toContain('assets/zod.LEGAL.txt');
});
