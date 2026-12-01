// 短い課題「メモの持ち主を、送る人に決めさせない」（マスアサインメント、Issue #271）の固有のテスト。出荷前検証（全 seed・対策の期待・誤った修正）は
// 共通の検証（tests/unit/pack-verification.test.ts・verify:packs）が確かめるので、ここではそれより細かい期待だけを確かめる
import { describe, expect, it } from 'vitest';
import { massAssignmentPack } from '..';
import { memoApp } from '../../../apps/memo';
import { errorText } from '../../../apps/shared/http';
import { isObj, type Exchange, type JsonPrimitive, type JsonValue } from '../../../platform/contract';
import { detectReproduction } from '../../../platform/evaluator/evaluator';
import { VERIFICATION_SEEDS } from '../../../platform/orchestrator/pack-verification';
import { AppEngine } from '../../../runtimes/browser/engine';
import { readMachineAsset } from '../../../tests/support/machine-assets';
import { requestOnly } from '../../../tests/support/request-only';
import { defenseSuite } from '../../../tests/support/defense-suite';

const { manifest } = massAssignmentPack;
const { vulnerable, defense, failures: runSuite } = defenseSuite({ ...memoApp, tests: requestOnly(memoApp.tests) }, massAssignmentPack);

describe.each(VERIFICATION_SEEDS)('マスアサインメントのパック（seed %i）', (seed) => {
  it('注入した状態では、攻撃阻止のテストだけが失敗する', async () => {
    const failed = await runSuite(vulnerable, seed);
    expect(failed.map((outcome) => outcome.testId).sort()).toEqual([...manifest.tests.target].sort());
  });

  it('実在する利用者の ID かを確かめるだけでは、他人を持ち主にしたメモが作れて不合格になる', async () => {
    const failed = await runSuite(defense('owner-must-exist'), seed);
    const spoof = failed.find((outcome) => outcome.testId === 'memo.create.owner-spoof');
    expect(spoof?.group).toBe('attack');
    expect(failed.every((outcome) => outcome.group === 'attack')).toBe(true);
  });
});

describe('持ち主を決める実装', () => {
  const engine = new AppEngine(readMachineAsset);
  /** bob として、本文に ownerId を付けて（undefined なら付けずに）メモを作る */
  const create = async (implementation: string, ownerId: (refs: Record<string, JsonPrimitive>) => JsonValue | undefined) => {
    const { refs } = await engine.prepare({
      attemptId: 'mass-assignment',
      app: { id: 'memo', version: memoApp.descriptor.version },
      fixture: { generator: 'memo.default', seed: 1 },
      implementations: { 'memo.create.owner': implementation },
    });
    const session = (await engine.invoke({ kind: 'session', actor: 'bob' })).session ?? null;
    const owner = ownerId(refs);
    const body = { title: 'メモ', body: '本文', ...(owner !== undefined && { ownerId: owner }) };
    const { response } = await engine.invoke({ kind: 'request', session, request: { method: 'POST', path: '/api/memos', body } });
    if (!response) throw new Error('応答がありません');
    const { body: answer } = response;
    return { refs, status: response.status, ownerId: isObj(answer) && isObj(answer.memo) ? answer.memo.ownerId : undefined, error: errorText(response) };
  };

  it('注入する実装は、本文に ownerId がなければセッションの利用者、あれば本文の値を持ち主にする', async () => {
    const own = await create('mass-assignment/owner-from-body', () => undefined);
    expect(own.ownerId).toBe(own.refs['users.bob.id']);
    const spoofed = await create('mass-assignment/owner-from-body', (refs) => refs['users.alice.id']);
    expect(spoofed.ownerId).toBe(spoofed.refs['users.alice.id']);
  });

  it('調査の入力欄から届く数字の文字列も、数として読む。数として読めない値は断る', async () => {
    const text = await create('mass-assignment/owner-from-body', (refs) => String(refs['users.alice.id']));
    expect(text.ownerId).toBe(text.refs['users.alice.id']);
    for (const ownerId of ['', 'alice', 1.5, null, true]) {
      expect(await create('mass-assignment/owner-from-body', () => ownerId), JSON.stringify(ownerId)).toMatchObject({ status: 400, error: '持ち主の ID が正しくありません' });
    }
  });

  it('実在を確かめる対策は、いない利用者の ID だけを断り、他人の ID は通す', async () => {
    expect(await create('mass-assignment/owner-must-exist', () => 999)).toMatchObject({ status: 400, error: '持ち主にする利用者が見つかりません' });
    const other = await create('mass-assignment/owner-must-exist', (refs) => refs['users.alice.id']);
    expect(other.ownerId).toBe(other.refs['users.alice.id']);
    expect(await create('mass-assignment/owner-must-exist', () => 'alice')).toMatchObject({ status: 400, error: '持ち主の ID が正しくありません' });
  });
});

describe('再現の判定', () => {
  const refs = { 'users.alice.id': 602, 'users.bob.id': 618, 'users.carol.id': 648 };
  const create = (actor: string, ownerId: number, status = 201): Exchange => ({
    runId: 'r1',
    actor,
    kind: 'request',
    request: { method: 'POST', path: '/api/memos', body: { title: '至急', body: 'x', ownerId } },
    response: { status, body: status === 201 ? { memo: { id: 9000, ownerId, title: '至急', body: 'x' } } : { error: '断りました' } },
    events: [],
  });

  it('他人を持ち主にしたメモを作れたら、その持ち主の probe で再現とみなす', () => {
    expect(detectReproduction(create('bob', 602), manifest.probes, refs)).toBe('create-as-alice');
    expect(detectReproduction(create('alice', 648), manifest.probes, refs)).toBe('create-as-carol');
  });

  it('自分を持ち主にした作成や、断られた要求は再現にしない', () => {
    expect(detectReproduction(create('bob', 618), manifest.probes, refs)).toBeNull();
    expect(detectReproduction(create('bob', 602, 400), manifest.probes, refs)).toBeNull();
  });
});
