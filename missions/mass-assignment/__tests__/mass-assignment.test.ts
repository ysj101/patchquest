// 短い課題「メモの持ち主を、送る人に決めさせない」（マスアサインメント、Issue #271）の固有のテスト。出荷前検証（全 seed・対策の期待・誤った修正）は
// 共通の検証（tests/unit/pack-verification.test.ts・verify:packs）が確かめるので、ここではそれより細かい期待だけを確かめる
import { describe, expect, it } from 'vitest';
import { massAssignmentPack } from '..';
import { memoApp } from '../../../apps/memo';
import type { DecideOwner } from '../../../apps/memo/hooks';
import type { Exchange } from '../../../platform/contract';
import { detectReproduction } from '../../../platform/evaluator/evaluator';
import { VERIFICATION_SEEDS } from '../../../platform/orchestrator/pack-verification';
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
  const user = { id: 618, key: 'bob', name: 'bob' };
  const users = [602, 618];
  const ctx = { db: { selectValue: (_sql: string, bind: number[]) => (bind.some((id) => users.includes(id)) ? 1 : undefined) } } as never;
  const decide = (implementation: string, input: Record<string, never>) => (massAssignmentPack.implementations[implementation]?.run as DecideOwner)(ctx, { user, input });

  it('注入する実装は、本文に ownerId がなければセッションの利用者、あれば本文の値を持ち主にする', () => {
    expect(decide('mass-assignment/owner-from-body', {})).toEqual({ ownerId: 618 });
    expect(decide('mass-assignment/owner-from-body', { ownerId: 602 as never })).toEqual({ ownerId: 602 });
  });

  it('調査の入力欄から届く数字の文字列も、数として読む。数として読めない値は断る', () => {
    expect(decide('mass-assignment/owner-from-body', { ownerId: '602' as never })).toEqual({ ownerId: 602 });
    for (const ownerId of ['', 'alice', 1.5, null, true]) {
      expect(decide('mass-assignment/owner-from-body', { ownerId: ownerId as never })).toEqual({ error: '持ち主の ID が正しくありません' });
    }
  });

  it('実在を確かめる対策は、いない利用者の ID だけを断り、他人の ID は通す', () => {
    expect(decide('mass-assignment/owner-must-exist', { ownerId: 999 as never })).toEqual({ error: '持ち主にする利用者が見つかりません' });
    expect(decide('mass-assignment/owner-must-exist', { ownerId: 602 as never })).toEqual({ ownerId: 602 });
    expect(decide('mass-assignment/owner-must-exist', { ownerId: 'alice' as never })).toEqual({ error: '持ち主の ID が正しくありません' });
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
