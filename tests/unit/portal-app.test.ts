// 社内ポータルの基準実装（状態 S）が共通テストをすべて通すこと（spec A01）と、行き先の判断・観測ログの表示・画面の HTML
import { describe, expect, it } from 'vitest';
import { portalApp } from '../../apps/portal';
import { describeEvent, describeExchange } from '../../apps/portal/events';
import { isExternal, redirectSameSite, withinSite } from '../../apps/portal/hooks';
import type { PrepareOptions } from '../../platform/contract';
import { VERIFICATION_SEEDS } from '../../platform/orchestrator/pack-verification';
import { AppEngine } from '../../runtimes/browser/engine';
import { nodeEvaluator } from '../support/engine-runtime';

const options = (seed: number): PrepareOptions => ({
  attemptId: `portal-${seed}`,
  app: { id: 'portal', version: portalApp.descriptor.version },
  fixture: { generator: 'portal.default', seed },
  implementations: {},
});

describe('社内ポータルの基準実装', () => {
  it.each(VERIFICATION_SEEDS)('seed %i で、共通テストをすべて通す', async (seed) => {
    const evaluator = nodeEvaluator();
    const report = await evaluator.runSuite(options(seed), portalApp.tests, [], `portal-${seed}`, '');
    await evaluator.dispose();
    expect(report.outcomes.filter((outcome) => !outcome.passed).map((outcome) => `${outcome.testId}：${outcome.actual}`)).toEqual([]);
    expect(report.outcomes).toHaveLength(portalApp.tests.length);
  });
});

describe('初期データ', () => {
  it('同じ seed なら同じ、違う seed ならお知らせの番号が変わる', async () => {
    const engine = new AppEngine();
    const first = await engine.prepare(options(1));
    const again = await engine.prepare(options(1));
    const other = await engine.prepare(options(2));
    expect(again).toEqual(first);
    expect(other.refs['notices.first.id']).not.toBe(first.refs['notices.first.id']);
  });
});

const html = (response: { body: unknown } | undefined): string => (typeof response?.body === 'string' ? response.body : '');

/** bob のセッションを用意する。login は、bob がサインインの画面（path）を開いたときの HTML を返す */
async function asBob() {
  const engine = new AppEngine();
  await engine.prepare(options(1));
  const session = (await engine.invoke({ kind: 'session', actor: 'bob' })).session ?? null;
  const login = async (path: string) => html((await engine.invoke({ kind: 'request', session, request: { method: 'GET', path } })).response);
  return { engine, session, login };
}

describe('応答の形', () => {
  it('どのリクエストにも、HTML の本文を返す（GET・POST 以外や、ないアドレスにも）。リダイレクトは本文のない 302 で、Location を持つ', async () => {
    const engine = new AppEngine();
    await engine.prepare(options(1));
    const session = (await engine.invoke({ kind: 'session', actor: 'bob' })).session ?? null;
    for (const request of [
      { method: 'GET', path: '/' },
      { method: 'GET', path: '/login' },
      { method: 'GET', path: '/address' },
      { method: 'PUT', path: '/login' },
      { method: 'DELETE', path: '/nowhere' },
      { method: 'POST', path: '/nowhere' },
    ] as const) {
      const { response } = await engine.invoke({ kind: 'request', session, request });
      expect(html(response), `${request.method} ${request.path}`).toContain('<!doctype html>');
    }
    const { response } = await engine.invoke({ kind: 'request', session, request: { method: 'POST', path: '/logout' } });
    expect(response).toEqual({ status: 302, headers: { location: '/' }, body: '' });
  });

  it('利用者を選んでいないときのサインインの画面は、フォームを出さずに選び方を案内する', async () => {
    const engine = new AppEngine();
    await engine.prepare(options(1));
    const { response } = await engine.invoke({ kind: 'request', session: null, request: { method: 'GET', path: '/login?next=%2F' } });
    expect(response?.status).toBe(200);
    expect(html(response)).toContain('「表示する利用者」で、利用者を選んでください。');
    expect(html(response)).not.toContain('<form method="post"');
  });

  it('サインインの画面の案内は、サインインしていない人にはサインインを求め、すでにサインインしている人には、だれとしてサインインしているかを伝える', async () => {
    const { engine, session, login } = await asBob();
    expect(await login('/login')).toContain('<p>続けるには、サインインしてください。</p>');
    expect(await login('/login?next=%2F')).toContain('<p>続けるには、サインインしてください。<br>サインインのあとは、もとのページへ戻ります。</p>');
    await engine.invoke({ kind: 'request', session, request: { method: 'POST', path: '/login', body: {} } });
    const signedIn = await login('/login?next=%2F');
    expect(signedIn).not.toContain('続けるには、サインインしてください。');
    expect(signedIn).toContain('<p>いまは、bob としてサインインしています。<br>もう一度サインインすることもできます。<br>サインインのあとは、もとのページへ戻ります。</p>');
    expect(signedIn).toContain('bob としてサインインする</button>');
    expect(await login('/login')).toContain('<p>いまは、bob としてサインインしています。<br>もう一度サインインすることもできます。</p>');
  });

  it('サインインの画面は、渡された行き先を文字としてフォームに入れる（タグとして働かない）。空の行き先は、渡されなかったものとして扱う', async () => {
    const { engine, session, login } = await asBob();
    expect(await login(`/login?next=${encodeURIComponent('"><b>x</b>')}`)).toContain('value="&quot;&gt;&lt;b&gt;x&lt;/b&gt;"');
    expect(await login('/login?next=')).not.toContain('name="next"');
    const { response } = await engine.invoke({ kind: 'request', session, request: { method: 'POST', path: '/login', body: { next: '' } } });
    expect(response).toEqual({ status: 302, headers: { location: '/' }, body: '' });
  });

  it('お知らせの一覧は、サインインしていない人にだけ「サインインが要ります」と案内する', async () => {
    const engine = new AppEngine();
    await engine.prepare(options(1));
    const session = (await engine.invoke({ kind: 'session', actor: 'bob' })).session ?? null;
    const home = async () => html((await engine.invoke({ kind: 'request', session, request: { method: 'GET', path: '/' } })).response);
    expect(await home()).toContain('お知らせを読むには、サインインが要ります。');
    await engine.invoke({ kind: 'request', session, request: { method: 'POST', path: '/login', body: {} } });
    expect(await home()).not.toContain('サインインが要ります');
  });

  it('アドレスの入力は、サインインの画面へ next の値を付けて開くフォーム（GET）を出す。リンクとフォームは、いまのページからの相対で書く', async () => {
    const engine = new AppEngine();
    await engine.prepare(options(1));
    const { response } = await engine.invoke({ kind: 'request', session: null, request: { method: 'GET', path: '/address' } });
    expect(html(response)).toContain('<form method="get" action="login">');
    expect(html(response)).toContain('<input id="next" name="next"');
    const notice = await engine.invoke({ kind: 'request', session: null, request: { method: 'GET', path: '/nowhere/deep' } });
    expect(html(notice.response)).toContain('href="../"');
  });
});

describe('行き先の判断', () => {
  it('ブラウザと同じ読み方で、このサイトの外への行き先を見分ける', () => {
    expect(['https://evil.example/login', '//evil.example/login', '/\\evil.example/login', 'https://portal.example.attacker.example/'].map(isExternal)).toEqual([true, true, true, true]);
    expect(['/', '/notices/3?from=mail', 'notices/3', 'https://portal.example/notices/3', 'https://[', 'javascript:alert(1)'].map(isExternal)).toEqual([false, false, false, false, false, false]);
  });

  it('基準実装は、このサイトの中の行き先にだけ従い、外のサイト・読めない値・値なしはトップへ送る', () => {
    expect(['/notices/3', 'https://portal.example/notices/3'].map(redirectSameSite)).toEqual(['/notices/3', 'https://portal.example/notices/3']);
    expect(['https://evil.example/login', '//evil.example/login', '/\\evil.example/login', 'javascript:alert(1)', 'https://[', null].map(redirectSameSite)).toEqual(['/', '/', '/', '/', '/', '/']);
  });

  it('このサイトの中の行き先はパスだけの形にし、外の行き先と読めない値はそのまま返す', () => {
    expect(['https://portal.example/notices/3?x=1', '/a/../b', 'https://evil.example/login', 'https://['].map(withinSite)).toEqual(['/notices/3?x=1', '/b', 'https://evil.example/login', 'https://[']);
  });
});

describe('観測ログの表示', () => {
  it('リダイレクトは、行き先と、このサイトの中か外かを示す', () => {
    expect(describeEvent({ type: 'portal.redirect', data: { location: 'https://evil.example/login', external: true } })).toBe('リダイレクト：行き先 https://evil.example/login（このサイトの外）');
    expect(describeEvent({ type: 'portal.redirect', data: { location: '/notices/3', external: false } })).toBe('リダイレクト：行き先 /notices/3（このサイトの中）');
    expect(describeEvent({ type: 'portal.redirect', data: {} })).toBeNull();
    expect(describeEvent({ type: 'app.error', data: { message: 'x' } })).toBeNull();
  });

  it('やり取りは、リクエスト・応答のステータスとヘッダ・本文に分けて示す', () => {
    expect(describeExchange({ method: 'POST', path: '/login', body: { next: '/notices/3', count: 2 } }, { status: 302, headers: { location: '/notices/3', 'content-type': 'text/html' }, body: '' })).toEqual({
      mark: { ok: true, text: '302' },
      blocks: [
        { title: 'リクエスト', text: 'POST /login\n\nnext=/notices/3\ncount=2' },
        { title: '応答（ステータス 302）のヘッダ', text: 'Location: /notices/3\nContent-Type: text/html' },
      ],
    });
    expect(describeExchange({ method: 'GET', path: '/nowhere' }, { status: 404, body: '<p>ない</p>' })).toEqual({
      mark: { ok: false, text: '404' },
      blocks: [
        { title: 'リクエスト', text: 'GET /nowhere' },
        { title: '応答（ステータス 404）のヘッダ', text: '（アプリが付けたヘッダはありません）' },
        { title: '応答の本文（HTML）', text: '<p>ない</p>' },
      ],
    });
  });
});
