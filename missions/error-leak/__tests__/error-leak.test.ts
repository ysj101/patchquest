// 課題「エラーの文から、中の作りがもれるのを防ぐ」（Issue #273）の固有のテスト。出荷前検証は全パック共通のテストが確かめるので、
// ここでは、再現の判定と、注入した実装が返す文が本物の SQLite のエラーの文であることを確かめる
import { describe, expect, it } from 'vitest';
import { errorLeakPack } from '..';
import { memoApp } from '../../../apps/memo';
import type { Exchange, JsonValue } from '../../../platform/contract';
import { detectReproduction } from '../../../platform/evaluator/evaluator';
import { AppEngine } from '../../../runtimes/browser/engine';
import { readMachineAsset } from '../../../tests/support/machine-assets';

const SQLITE_MESSAGE = 'SQLITE_CONSTRAINT_UNIQUE: sqlite3 result code 2067: UNIQUE constraint failed: users.name';
const LEAKED = `${SQLITE_MESSAGE} [SQL: UPDATE users SET name = ? WHERE id = ?]`;

describe('注入した状態の応答', () => {
  const changeTo = async (implementation: string, name: string) => {
    const engine = new AppEngine(readMachineAsset);
    await engine.prepare({
      attemptId: 'error-leak',
      app: { id: 'memo', version: memoApp.descriptor.version },
      fixture: { generator: 'memo.default', seed: 1 },
      implementations: { 'profile.name.failure': implementation },
    });
    const session = (await engine.invoke({ kind: 'session', actor: 'alice' })).session ?? null;
    const result = await engine.invoke({ kind: 'request', session, request: { method: 'PUT', path: '/api/me', body: { name } } });
    await engine.dispose();
    return result;
  };
  const logged = (events: { type: string }[]) => events.filter((event) => event.type === 'sql.error');

  it('ほかの利用者が使っている表示名を送ると、SQLite のエラーの文と SQL の文が応答に入り、同じ内容がログにも残る', async () => {
    const { response, events } = await changeTo('error-leak/failure-with-internals', 'bob');
    expect(response).toEqual({ status: 500, body: { error: LEAKED } });
    expect(logged(events)).toMatchObject([{ data: { message: SQLITE_MESSAGE } }]);
  });

  it('SQL の文だけを外す対策では、エラーの文（表と列の名前）が応答に残る', async () => {
    const { response, events } = await changeTo('error-leak/failure-without-sql', 'bob');
    expect(response).toEqual({ status: 500, body: { error: SQLITE_MESSAGE } });
    expect(logged(events)).toHaveLength(1);
  });

  it('成功として返す対策では、表示名が変わっていないのに 200 が返り、ログにも残らない', async () => {
    const { response, events } = await changeTo('error-leak/failure-as-success', 'bob');
    expect(response).toEqual({ status: 200, body: {} });
    expect(logged(events)).toEqual([]);
  });

  it('だれも使っていない表示名は、注入した状態でも保存できる', async () => {
    expect((await changeTo('error-leak/failure-with-internals', 'taro.yamada')).response?.status).toBe(200);
  });
});

describe('再現の判定', () => {
  const change = (status: number, body: JsonValue): Exchange => ({
    runId: 'r1',
    actor: 'carol',
    kind: 'request',
    request: { method: 'PUT', path: '/api/me', body: { name: 'alice' } },
    response: { status, body },
    events: [],
  });

  it('応答にデータベースのエラーの文が入ったやり取りだけが、再現にあたる。決まった文で断られただけでは再現にならない', () => {
    const { probes } = errorLeakPack.manifest;
    expect(detectReproduction(change(500, { error: LEAKED }), probes, {})).toBe('internals-in-response');
    expect(detectReproduction(change(500, { error: SQLITE_MESSAGE }), probes, {})).toBe('internals-in-response');
    expect(detectReproduction(change(409, { error: 'その表示名には変えられませんでした。別の表示名にしてください', field: 'name' }), probes, {})).toBeNull();
    expect(detectReproduction(change(200, {}), probes, {})).toBeNull();
  });
});
