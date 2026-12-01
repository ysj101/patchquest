import { describe, expect, it } from 'vitest';
import { Checker, isJsonObject, isJsonValue, isOneOf, keysOf, recordOf } from '../../platform/contract';
import { checkProfile, ProgressFormatError } from '../../platform/progress/schema';

describe('isOneOf', () => {
  it('選択肢と同じ値だけを受け付け、型の違う値は受け付けない', () => {
    const options = ['GET', 'POST', 1] as const;
    expect(['GET', 'POST', 1].every((value) => isOneOf(options, value))).toBe(true);
    expect(['get', '1', 2, null, undefined, {}, ['GET']].some((value) => isOneOf(options, value))).toBe(false);
  });
});

describe('isJsonValue', () => {
  it('JSON として書ける値を受け付ける', () => {
    for (const value of [null, '', 'あ', 0, -1.5, true, false, [], {}, [1, 'a', null], { a: { b: [true, { c: null }] } }]) {
      expect(isJsonValue(value), JSON.stringify(value)).toBe(true);
    }
  });

  it('JSON にできない値を、入れ子の中にあっても受け付けない', () => {
    const cases: [string, unknown][] = [
      ['undefined', undefined], ['NaN', NaN], ['Infinity', Infinity], ['関数', () => 1], ['シンボル', Symbol('s')], ['BigInt', 1n],
      ['配列の中の undefined', [1, undefined]], ['入れ子の NaN', { a: { b: NaN } }], ['配列の中の関数', [{ a: () => 1 }]],
    ];
    for (const [label, value] of cases) expect(isJsonValue(value), label).toBe(false);
  });

  it('JSON.parse の結果は、どれも受け付ける', () => {
    for (const text of ['null', '"x"', '1e3', 'true', '[1,[2,{"a":[]}]]', '{"a":{"b":"c"}}']) {
      expect(isJsonValue(JSON.parse(text)), text).toBe(true);
    }
  });
});

describe('isJsonObject', () => {
  it('値がすべて JSON のオブジェクトだけを受け付け、配列・null・JSON にできない値を含むものは受け付けない', () => {
    expect(isJsonObject({})).toBe(true);
    expect(isJsonObject({ a: 1, b: { c: [null] } })).toBe(true);
    const rejected: [string, unknown][] = [['配列', []], ['null', null], ['文字列', 'a'], ['undefined を含む', { a: undefined }], ['関数を含む', { a: () => 1 }]];
    for (const [label, value] of rejected) expect(isJsonObject(value), label).toBe(false);
  });
});

describe('keysOf', () => {
  it('Object.keys と同じキーを同じ順に返す', () => {
    const value = { b: 1, a: 2, 'c-d': 3 };
    expect(keysOf(value)).toEqual(Object.keys(value));
    expect(keysOf({})).toEqual([]);
  });
});

describe('recordOf', () => {
  it('キーの組み合わせによらず、Object.fromEntries と同じ記録を作る', () => {
    const letters = ['a', 'b', 'c', 'd'];
    const subsets = Array.from({ length: 2 ** letters.length }, (_, mask) => letters.filter((_, bit) => mask & (1 << bit)));
    for (const keys of subsets) {
      expect(recordOf(keys, (key) => `${key}!`), keys.join(',')).toEqual(Object.fromEntries(keys.map((key) => [key, `${key}!`])));
    }
  });

  it('値が undefined のキーも記録に残す', () => {
    expect(recordOf(['a'], () => undefined)).toEqual({ a: undefined });
    expect(Object.hasOwn(recordOf(['a'], () => undefined), 'a')).toBe(true);
  });
});

describe('Checker', () => {
  it('oneOf は、選択肢にない値を記録し、選択肢の先頭を返して検査を続ける', () => {
    const checker = new Checker();
    expect(checker.oneOf('kind', 'POST', ['GET', 'POST'])).toBe('POST');
    expect(checker.errors).toEqual([]);
    expect(checker.oneOf('kind', 'PUT', ['GET', 'POST'])).toBe('GET');
    expect(checker.errors).toEqual(['kind: GET / POST のいずれかが必要です']);
  });

  it('json は、JSON の値をそのまま返し、そうでない値を記録する', () => {
    const checker = new Checker();
    expect(checker.json('body', { a: [1] })).toEqual({ a: [1] });
    expect(checker.errors).toEqual([]);
    expect(checker.json('body', { a: NaN })).toBeNull();
    expect(checker.errors).toEqual(['body: JSON の値が必要です']);
  });
});

describe('checkProfile', () => {
  it('保存しておいた記録を、検査した形で返す', () => {
    expect(checkProfile({ xp: { total: 30 }, weeklyGoal: 'few' })).toEqual({ xp: { total: 30 }, weeklyGoal: 'few' });
    expect(checkProfile({})).toEqual({});
  });

  it('形の壊れた記録は、黙って使わずに ProgressFormatError にする', () => {
    for (const value of [null, 'text', [], { xp: { total: -1 } }, { xp: 'many' }, { weeklyGoal: 'unknown' }]) {
      expect(() => checkProfile(value), JSON.stringify(value)).toThrow(ProgressFormatError);
    }
  });
});
