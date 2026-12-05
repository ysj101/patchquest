// 課題「検索の結果に、関係ないメモが混ざるのを直す」（Issue #320）の固有のテスト。出荷前検証（全 seed・対策の期待・誤った修正）は
// 共通の検証が確かめるので、ここではそれより細かい期待だけを確かめる
import { describe, expect, it } from 'vitest';
import { sqlWherePack } from '..';
import { memoApp } from '../../../apps/memo';
import type { Exchange } from '../../../platform/contract';
import { detectReproduction } from '../../../platform/evaluator/evaluator';
import { VERIFICATION_SEEDS } from '../../../platform/orchestrator/pack-verification';
import { requestOnly } from '../../../tests/support/request-only';
import { defenseSuite } from '../../../tests/support/defense-suite';

const { manifest } = sqlWherePack;
const searchApp = { ...memoApp, tests: requestOnly(memoApp.tests) };
const { vulnerable, defense, failures: runSuite } = defenseSuite(searchApp, sqlWherePack);

const failedIds = async (selection: Parameters<typeof runSuite>[0], seed: number) => (await runSuite(selection, seed)).map((outcome) => outcome.testId);

describe.each(VERIFICATION_SEEDS)('SQL の WHERE の課題（seed %i）', (seed) => {
  it('注入した状態では、攻撃阻止のテストだけが失敗する', async () => {
    expect((await failedIds(vulnerable, seed)).sort()).toEqual([...manifest.tests.target].sort());
  });

  it('返す行を 3 件までにする対策は、攻撃阻止のテストだけが失敗する', async () => {
    const failed = await runSuite(defense('limit-rows'), seed);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.every((outcome) => outcome.group === 'attack')).toBe(true);
  });

  it('タイトルの条件だけを足す対策は、本文にだけある言葉の検索で正常系が失敗する', async () => {
    expect(await failedIds(defense('title-only'), seed)).toEqual(['sql-where.body-only-word']);
  });
});

describe('再現の判定', () => {
  const refs = { 'users.alice.id': 602 };
  const search = (bind: (string | number)[], status = 200): Exchange => ({
    runId: 'r1',
    actor: 'alice',
    kind: 'request',
    request: { method: 'GET', path: '/api/search?q=%E9%80%B1%E5%A0%B1' },
    response: { status, body: { results: [] } },
    events: [{ type: 'sql.query', data: { sql: 'SELECT …', bind, rows: 0, owners: [] } }],
  });

  it('検索の言葉が値として渡らない検索を、再現とみなす。検索の言葉が当たる検索は、再現にしない', () => {
    expect(detectReproduction(search([602]), manifest.probes, refs)).toBe('search-ignores-word');
    expect(detectReproduction(search([602, '%週報%', '%週報%']), manifest.probes, refs)).toBeNull();
  });

  it('断られた検索は、再現にしない', () => {
    expect(detectReproduction(search([602], 400), manifest.probes, refs)).toBeNull();
  });
});
