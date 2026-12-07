// 選択肢を出す順（platform/ui/choice-order.ts）。演習の seed で決まり、定義の先頭がいつも先頭にはならない
import { describe, expect, it } from 'vitest';
import { DEFENSE_PLACE, questionPlace, seededOrder } from '../../platform/ui/choice-order';

const CHOICES = ['正解', '誤答 1', '誤答 2', '誤答 3'] as const;
const SEEDS = Array.from({ length: 200 }, (_, seed) => seed * 7919);

describe('選択肢を出す順', () => {
  it.each(SEEDS)('seed %i でも、選択肢を増やさず、減らさず、元の並びを書き換えない', (seed) => {
    const defined = [...CHOICES];
    const shown = seededOrder(defined, seed, DEFENSE_PLACE);
    expect([...shown].sort()).toEqual([...CHOICES].sort());
    expect(defined).toEqual([...CHOICES]);
  });

  it('同じ seed と場所なら、何度並べても同じ順になる', () => {
    for (const seed of SEEDS) expect(seededOrder(CHOICES, seed, questionPlace(0))).toEqual(seededOrder(CHOICES, seed, questionPlace(0)));
  });

  it('seed が変わると、どの選択肢も先頭になることがある', () => {
    const firsts = new Set(SEEDS.map((seed) => seededOrder(CHOICES, seed, DEFENSE_PLACE)[0]));
    expect([...firsts].sort()).toEqual([...CHOICES].sort());
  });

  it('同じ演習でも、場所が違えば並びが分かれることがある', () => {
    const differs = SEEDS.some((seed) => seededOrder(CHOICES, seed, questionPlace(0)).join() !== seededOrder(CHOICES, seed, questionPlace(1)).join());
    expect(differs).toBe(true);
  });

  it('対策と設問の場所は重ならない', () => {
    expect(questionPlace(0)).not.toBe(DEFENSE_PLACE);
    expect(questionPlace(1)).not.toBe(questionPlace(0));
  });

  it('選択肢がない・1 つだけのときは、そのまま返す', () => {
    expect(seededOrder([], 1, DEFENSE_PLACE)).toEqual([]);
    expect(seededOrder(['1 つだけ'], 1, DEFENSE_PLACE)).toEqual(['1 つだけ']);
  });
});
