import { describe, expect, it } from 'vitest';
import * as zod from 'zod/mini';
import type { AppResponse } from '../../platform/contract';
import { checked } from '../../apps/shared/checked';
import { errorText } from '../../apps/shared/http';

const Row = zod.object({ id: zod.number(), title: zod.string() });

describe('checked', () => {
  it('形の合う値は、スキーマの形にして返す（スキーマにない項目は落とす）', () => {
    expect(checked(Row, { id: 1, title: 'メモ', extra: true }, 'SELECT')).toEqual({ id: 1, title: 'メモ' });
    expect(checked(zod.optional(Row), undefined, 'SELECT')).toBeUndefined();
    expect(checked(zod.array(Row), [], 'SELECT')).toEqual([]);
  });

  it('形の合わない値は、どこの値か（source）と、合わない項目の場所を添えて例外にする', () => {
    const cases: [string, unknown][] = [['項目が欠けている', { id: 1 }], ['型が違う', { id: '1', title: 'メモ' }], ['null', null], ['配列', [{ id: 1, title: 'メモ' }]]];
    for (const [label, value] of cases) expect(() => checked(Row, value, 'SELECT id, title FROM memos'), label).toThrow(/^SELECT id, title FROM memos の値の形が合いません：/);
    expect(() => checked(Row, { id: 1 }, 'GET /api/memos')).toThrow(/at title/);
  });
});

describe('errorText', () => {
  it('本文の error が文字列なら、その文を返す', () => {
    expect(errorText({ status: 403, body: { error: '権限がありません' } })).toBe('権限がありません');
  });

  it('本文に error の文がなければ、状態コードを示す', () => {
    const bodies: AppResponse['body'][] = [null, '', 'error', [], { error: 1 }, { message: 'x' }];
    for (const body of bodies) expect(errorText({ status: 500, body }), JSON.stringify(body)).toBe('エラー（500）');
  });
});
