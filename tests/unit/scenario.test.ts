import { describe, expect, it } from 'vitest';
import type { Condition, Exchange, ObservedEvent, Step } from '../../platform/contract';
import { checkEvents, checkResponse, expand, expandRequest, matchesExchange, runSteps, select, type ScenarioInvoker } from '../../platform/evaluator/scenario';

const scope = { 'users.alice.id': 101, 'memos.alice.private.body': '合言葉' };

describe('expand', () => {
  it('文字列全体が 1 つの {{キー}} なら値の型を保ち、それ以外は文字列に埋め込む', () => {
    expect(expand({ id: '{{users.alice.id}}', path: '/api/users/{{users.alice.id}}' }, scope)).toEqual({ id: 101, path: '/api/users/101' });
  });

  it('未定義のキーは例外にする', () => {
    expect(() => expand('{{missing}}', scope)).toThrow(/未定義の値 \{\{missing\}\}/);
  });
});

describe('expandRequest', () => {
  it('パスは、文字列全体が 1 つの {{キー}} でも文字列にし、本文は値の型を保つ', () => {
    expect(expandRequest({ method: 'POST', path: '{{users.alice.id}}', body: { id: '{{users.alice.id}}' } }, scope)).toEqual({ method: 'POST', path: '101', body: { id: 101 } });
    expect(expandRequest({ method: 'GET', path: '/api/users/{{users.alice.id}}' }, scope)).toEqual({ method: 'GET', path: '/api/users/101' });
  });
});

describe('select', () => {
  it("'*' で配列の全要素を集める", () => {
    expect(select({ memos: [{ ownerId: 1 }, { ownerId: 2 }] }, 'memos.*.ownerId')).toEqual({ values: [1, 2], wildcard: true });
    expect(select({ a: [10, 20] }, 'a.1')).toEqual({ values: [20], wildcard: false });
    expect(select({ a: 1 }, '')).toEqual({ values: [{ a: 1 }], wildcard: false });
  });
});

describe('checkResponse', () => {
  it('status と本文の条件を確かめ、違いを説明する', () => {
    const res = { status: 200, body: { memo: { body: '合言葉' } } };
    expect(checkResponse(res, { status: [403, 404] }, scope)).toEqual(['status が 403 か 404 ではない（実際は 200）']);
    expect(checkResponse(res, { body: [{ path: '', is: { notContains: '{{memos.alice.private.body}}' } }] }, scope)).toHaveLength(1);
    expect(checkResponse(res, { status: 200, body: [{ path: 'memo.body', is: { equals: '{{memos.alice.private.body}}' } }] }, scope)).toEqual([]);
  });

  it('応答ヘッダ（名前は小文字）の条件を確かめ、違いをヘッダの名前つきで説明する。ヘッダのない応答は、値がないものとして扱う', () => {
    const moved = { status: 302, body: '', headers: { location: '//evil.example/login' } };
    expect(checkResponse(moved, { headers: [{ path: 'location', is: { equals: '//evil.example/login' } }] }, scope)).toEqual([]);
    expect(checkResponse(moved, { headers: [{ path: 'location', is: { notContains: 'evil.example' } }] }, scope)).toEqual(['応答ヘッダ location に "evil.example" が含まれている（実際は "//evil.example/login"）']);
    expect(checkResponse({ status: 200, body: '' }, { headers: [{ path: 'location', is: { exists: false } }] }, scope)).toEqual([]);
  });

  it('満たさなかった条件は、調べた値の名前を主語にした文で説明する', () => {
    const res = { status: 200, body: { name: 'alice', tags: ['a'] } };
    const unmet = (path: string, is: Condition) => checkResponse(res, { body: [{ path, is }] }, scope);
    expect(unmet('name', { equals: 'bob' })).toEqual(['name が "bob" ではない（実際は "alice"）']);
    expect(unmet('name', { notEquals: 'alice' })).toEqual(['name が "alice" になっている（実際は "alice"）']);
    expect(unmet('name', { oneOf: ['bob', 'carol'] })).toEqual(['name が "bob" か "carol" のどれでもない（実際は "alice"）']);
    expect(unmet('name', { contains: 'bob' })).toEqual(['name に "bob" が含まれていない（実際は "alice"）']);
    expect(unmet('', { notContains: 'alice' })).toEqual(['全体 に "alice" が含まれている（実際は {"name":"alice","tags":["a"]}）']);
    expect(unmet('tags', { minLength: 2 })).toEqual(['tags の長さが 2 より短い（実際は ["a"]）']);
    expect(unmet('name', { maxLength: 3 })).toEqual(['name の長さが 3 より長い（実際は "alice"）']);
    expect(unmet('email', { exists: true })).toEqual(['email がない（実際は null）']);
    expect(unmet('name', { exists: false })).toEqual(['name がある（実際は "alice"）']);
  });

  it("'*' の条件は全要素に求め、空配列は満たす", () => {
    const ok = { status: 200, body: { memos: [{ ownerId: 101 }] } };
    const leak = { status: 200, body: { memos: [{ ownerId: 101 }, { ownerId: 202 }] } };
    const matcher = [{ path: 'memos.*.ownerId', is: { equals: '{{users.alice.id}}' } }];
    expect(checkResponse(ok, { body: matcher }, scope)).toEqual([]);
    expect(checkResponse(leak, { body: matcher }, scope)).toHaveLength(1);
    expect(checkResponse({ status: 200, body: { memos: [] } }, { body: matcher }, scope)).toEqual([]);
  });
});

describe('checkEvents', () => {
  const events: ObservedEvent[] = [{ type: 'authz.decision', data: { decision: 'deny', subject: 101 } }];

  it('条件に合う事象の有無を確かめる', () => {
    expect(checkEvents(events, [{ type: 'authz.decision', where: [{ path: 'decision', is: { equals: 'deny' } }] }], scope)).toEqual([]);
    expect(checkEvents(events, [{ type: 'dom.marker', presence: 'absent' }], scope)).toEqual([]);
    expect(checkEvents(events, [{ type: 'authz.decision', presence: 'absent' }], scope)).toEqual(['起きてはいけない出来事（authz.decision）が起きた']);
    expect(checkEvents(events, [{ type: 'dom.marker' }], scope)).toEqual(['起きるはずの出来事（dom.marker）が起きていない']);
  });

  it('出来事の名前を渡すと、種類の代わりにその名前で呼び、名前のない種類はそのまま示す', () => {
    const eventName = (type: string) => (type === 'authz.decision' ? '認可' : null);
    expect(checkEvents(events, [{ type: 'authz.decision', presence: 'absent' }], scope, eventName)).toEqual(['起きてはいけない出来事（認可）が起きた']);
    expect(checkEvents(events, [{ type: 'authz.decision', where: [{ path: 'decision', is: { equals: 'allow' } }] }], scope, eventName)).toEqual(['起きるはずの出来事（認可）が起きていない']);
    expect(checkEvents(events, [{ type: 'dom.marker' }], scope, eventName)).toEqual(['起きるはずの出来事（dom.marker）が起きていない']);
  });
});

describe('runSteps', () => {
  function invoker(responses: Record<string, { status: number; body: unknown }>): ScenarioInvoker & { calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      session: async (actor) => (actor === 'anonymous' ? null : `token-${actor}`),
      request: async (session, req) => {
        calls.push(`${session} ${req.method} ${req.path} ${JSON.stringify(req.body ?? null)}`);
        return { response: (responses[`${req.method} ${req.path}`] ?? { status: 404, body: null }) as never, events: [] };
      },
      render: async (_session, view) => {
        calls.push(`RENDER ${view.route}`);
        return { events: [] };
      },
    };
  }

  it('capture した値を後の手順で使い、全手順が期待どおりなら合格する', async () => {
    const inv = invoker({ 'POST /api/memos': { status: 201, body: { memo: { id: 7 } } }, 'GET /api/memos/7': { status: 200, body: {} } });
    const steps: Step[] = [
      { kind: 'request', as: 'alice', request: { method: 'POST', path: '/api/memos', body: { ownerId: '{{users.alice.id}}' } }, expect: { status: 201 }, capture: { id: 'memo.id' } },
      { kind: 'request', as: 'alice', request: { method: 'GET', path: '/api/memos/{{capture.id}}' }, expect: { status: 200 } },
    ];
    expect(await runSteps(steps, scope, inv)).toEqual({ passed: true, expected: 'alice が GET /api/memos/7 → status 200', actual: 'status 200' });
    expect(inv.calls).toEqual(['token-alice POST /api/memos {"ownerId":101}', 'token-alice GET /api/memos/7 null']);
  });

  it('最初に期待と違った手順で止め、期待と実測を返す', async () => {
    const inv = invoker({ 'GET /api/memos/1': { status: 200, body: {} } });
    const result = await runSteps(
      [
        { kind: 'request', as: 'bob', request: { method: 'GET', path: '/api/memos/1' }, expect: { status: [403, 404] } },
        { kind: 'request', as: 'bob', request: { method: 'GET', path: '/never' } },
      ],
      scope,
      inv,
    );
    expect(result).toEqual({ passed: false, expected: 'bob が GET /api/memos/1 → status 403 か 404', actual: 'status が 403 か 404 ではない（実際は 200）' });
    expect(inv.calls).toHaveLength(1);
  });

  it('教材アプリが手順を説明できるときは、期待と実測をそのアプリの言葉で示す', async () => {
    const describe = {
      request: (request: { path: string }) => (request.path === '/sh' ? '$ whoami' : null),
      expectation: (expectation: { body?: unknown[] }) => (expectation.body ? '終了コード 0' : null),
      exchange: (_request: unknown, response: { status: number }) => (response.status === 200 ? { mark: { ok: true, text: '終了コード 0' }, blocks: [] } : null),
      eventName: (type: string) => (type === 'shell.exec' ? 'プログラムの実行' : null),
    };
    const shell = (expect?: Extract<Step, { kind: 'request' }>['expect']): Step[] => [{ kind: 'request', as: 'alice', request: { method: 'POST', path: '/sh' }, ...(expect && { expect }) }];
    const ok = invoker({ 'POST /sh': { status: 200, body: { exit: 0, user: 'alice' } } });
    expect(await runSteps(shell({ status: 200, body: [{ path: 'exit', is: { equals: 0 } }] }), scope, ok, describe)).toEqual({ passed: true, expected: 'alice が $ whoami → 終了コード 0', actual: '終了コード 0' });
    // 期待を説明できない手順は、リクエストの表示だけにする（状態コードは足さない）
    expect((await runSteps(shell({ status: 200 }), scope, ok, describe)).expected).toBe('alice が $ whoami');
    expect((await runSteps(shell(), scope, ok, describe)).expected).toBe('alice が $ whoami');
    // 不合格の実測は、アプリの言葉での結果を先に示す。説明できない応答は、期待との差だけを示す
    expect((await runSteps(shell({ body: [{ path: 'user', is: { equals: 'bob' } }] }), scope, ok, describe)).actual).toBe('終了コード 0：user が "bob" ではない（実際は "alice"）');
    expect((await runSteps(shell({ status: 200 }), scope, invoker({}), describe)).actual).toBe('status が 200 ではない（実際は 404）');
    // 起きなかった出来事は、アプリが付けた名前で呼ぶ
    const withEvent: Step[] = [{ kind: 'request', as: 'alice', request: { method: 'POST', path: '/sh' }, events: [{ type: 'shell.exec' }] }];
    expect((await runSteps(withEvent, scope, ok, describe)).actual).toBe('終了コード 0：起きるはずの出来事（プログラムの実行）が起きていない');
    // 説明しないリクエストは、メソッド・パス・状態コードで示す
    const other: Step[] = [{ kind: 'request', as: 'alice', request: { method: 'GET', path: '/other' }, expect: { status: 404 } }];
    expect(await runSteps(other, scope, invoker({}), describe)).toEqual({ passed: true, expected: 'alice が GET /other → status 404', actual: 'status 404' });
  });

  it('未定義の値を参照する手順は不合格にする', async () => {
    const result = await runSteps([{ kind: 'request', as: 'alice', request: { method: 'GET', path: '/api/memos/{{nope}}' } }], scope, invoker({}));
    expect(result).toMatchObject({ passed: false, actual: expect.stringMatching(/未定義の値/) });
  });

  it('期待値が未定義の値を参照する手順も、検証を止めずに不合格にする', async () => {
    const inv = invoker({ 'GET /api/memos/101': { status: 200, body: { id: 101 } } });
    const result = await runSteps(
      [{ kind: 'request', as: 'alice', request: { method: 'GET', path: '/api/memos/101' }, expect: { body: [{ path: 'id', is: { equals: '{{nope}}' } }] } }],
      scope,
      inv,
    );
    expect(result).toEqual({ passed: false, expected: '手順の展開', actual: '未定義の値 {{nope}} を参照しています' });
  });

  it('画面の route に含まれる {{キー}} を展開してから描画する', async () => {
    const inv = invoker({});
    const result = await runSteps(
      [{ kind: 'render', as: 'alice', view: { route: '/pages/{{users.alice.id}}' }, events: [{ type: 'dom.marker', presence: 'absent' }] }],
      scope,
      inv,
    );
    expect(result).toEqual({ passed: true, expected: 'alice が画面 /pages/101 を表示', actual: '観測イベント 0 件' });
    expect(inv.calls).toEqual(['RENDER /pages/101']);
  });

  it('画面の route が未定義の値を参照したら不合格にする', async () => {
    const result = await runSteps([{ kind: 'render', as: 'alice', view: { route: '/pages/{{nope}}' } }], scope, invoker({}));
    expect(result.passed).toBe(false);
    expect(result.expected).toBe('手順の展開');
    expect(result.actual).toMatch(/未定義の値/);
  });
});

describe('matchesExchange', () => {
  const exchange: Exchange = {
    runId: 'r1',
    actor: 'bob',
    kind: 'request',
    request: { method: 'GET', path: '/api/memos/1234' },
    response: { status: 200, body: { memo: { ownerId: 101 } } },
    events: [],
  };

  it('利用者・パス・応答の条件がすべて合えば一致する', () => {
    const matcher = {
      actor: { not: 'alice' },
      request: { method: 'GET' as const, path: '/api/memos/*' },
      response: { status: 200, body: [{ path: 'memo.ownerId', is: { equals: '{{users.alice.id}}' } }] },
    };
    expect(matchesExchange(exchange, matcher, scope)).toBe(true);
    expect(matchesExchange({ ...exchange, actor: 'alice' }, matcher, scope)).toBe(false);
    expect(matchesExchange({ ...exchange, response: { status: 403, body: {} } }, matcher, scope)).toBe(false);
    expect(matchesExchange({ ...exchange, request: { method: 'GET', path: '/api/memos/1234/x' } }, matcher, scope)).toBe(false);
  });
});
