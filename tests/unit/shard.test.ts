import { describe, expect, it } from 'vitest';
import { shardOf } from '../support/shard';

describe('shardOf', () => {
  const packs = ['a', 'b', 'c', 'd', 'e'];

  it('指定がなければ、すべてを返す', () => {
    expect(shardOf(packs, undefined)).toEqual(packs);
    expect(shardOf(packs, '')).toEqual(packs);
  });

  it('組の数がいくつでも、どの対象もちょうど 1 つの組に入る', () => {
    for (let total = 1; total <= packs.length + 2; total++) {
      const shards = Array.from({ length: total }, (_, at) => shardOf(packs, `${at + 1}/${total}`));
      expect(shards.flat().sort()).toEqual(packs);
    }
  });

  it('並び順の番号を組の数で割った余りで、組を決める', () => {
    expect(shardOf(packs, '1/2')).toEqual(['a', 'c', 'e']);
    expect(shardOf(packs, '2/2')).toEqual(['b', 'd']);
  });

  it('読めない指定・範囲の外の指定は、黙って全部を返さずに失敗する', () => {
    for (const spec of ['0/2', '3/2', '1/0', '1', 'a/b', '1/2/3', '-1/2', ' 1/2']) expect(() => shardOf(packs, spec), spec).toThrow('組の指定');
  });
});
