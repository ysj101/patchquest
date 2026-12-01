// 配ったページが、ページのスクリプト（page.js）を読みこむか・動き始めたかの記録（runtimes/browser/pages/script-watch.ts）
import { describe, expect, it } from 'vitest';
import type { AppResponse } from '../../platform/contract';
import { pageDocument, readsPageScript } from '../../runtimes/browser/pages/document';
import { externalNotice } from '../../runtimes/browser/pages/location';
import { scriptDidNotRun, servedPage } from '../../runtimes/browser/pages/script-watch';

const PAGE = pageDocument({ appId: 'board', route: '/board', title: '掲示板', stylesheet: 'board-pages.css', body: '<p>本文</p>' });
const page = (response: Partial<AppResponse> = {}): AppResponse => ({ status: 200, body: PAGE, ...response });

describe('ページのスクリプトを読みこむページの見分け', () => {
  it('pageDocument が作った HTML は、ページのスクリプトを読みこむ', () => {
    expect(readsPageScript(PAGE)).toBe(true);
    expect(readsPageScript(pageDocument({ appId: 'portal', route: '/', title: 'トップ', stylesheet: 'portal-pages.css', body: '' }))).toBe(true);
  });

  it('基盤が作るページ・空の本文・スクリプトの名前を文字として書いただけの本文は、読みこまない', () => {
    expect(readsPageScript(externalNotice('https://evil.example/', './'))).toBe(false);
    expect(readsPageScript('')).toBe(false);
    expect(readsPageScript('<p>page.js を読みこみます</p>')).toBe(false);
  });
});

describe('配ったページの記録', () => {
  it('ページを配った直後は、スクリプトを待っている（読み込みが終わっても知らせがなければ、動かなかった）', () => {
    expect(servedPage(page())).toEqual({ expectsScript: true, scriptStarted: false, notRunRecorded: false });
    expect(scriptDidNotRun(servedPage(page()))).toBe(true);
    expect(scriptDidNotRun(servedPage(page({ status: 400 })))).toBe(true);
  });

  it('動き始めた知らせが届いたページは、動かなかったとしない', () => {
    const served = servedPage(page());
    served.scriptStarted = true;
    expect(scriptDidNotRun(served)).toBe(false);
  });

  it('記録を済ませたページは、もう一度は記録しない', () => {
    const served = servedPage(page());
    served.notRunRecorded = true;
    expect(scriptDidNotRun(served)).toBe(false);
  });

  it.each<[string, AppResponse]>([
    ['移動させる応答（本文は開かれない）', page({ status: 303, headers: { location: '/admin/headers' }, body: '' })],
    ['外へ移動させる応答（知らせるページに置き換わる）', page({ status: 302, headers: { location: 'https://evil.example/' } })],
    ['本文が文字列でない応答', page({ body: { saved: true } })],
    ['ページのスクリプトを読みこまない HTML', page({ body: '<!doctype html><p>本文</p>' })],
  ])('%s は、スクリプトを待たない', (_, response) => {
    expect(servedPage(response)).toEqual({ expectsScript: false, scriptStarted: false, notRunRecorded: false });
    expect(scriptDidNotRun(servedPage(response))).toBe(false);
  });
});
