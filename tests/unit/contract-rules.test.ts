// 契約の小さな規則（版の範囲・演習状態の遷移）を確かめる
import { describe, expect, it } from 'vitest';
import { TRANSITIONS, canTransition, keysOf, satisfies, type ExerciseState } from '../../platform/contract';

describe('satisfies', () => {
  it.each([
    ['1.2.0', '1.2.0', true],
    ['1.2.1', '1.2.0', false],
    ['1.2.0', '^1.0.0', true],
    ['1.0.5', '^1.1.0', false],
    ['2.0.0', '^1.0.0', false],
    ['1.0', '^1.0.0', false],
  ])('%s は %s を満たすか: %s', (version, range, expected) => {
    expect(satisfies(version, range)).toBe(expected);
  });
});

describe('演習状態の遷移', () => {
  it('Passed には検証か理解確認を経てのみ到達し、Blocked からは事前検証のやり直しだけができる', () => {
    const into = (to: ExerciseState) => keysOf(TRANSITIONS).filter((from) => canTransition(from, to));
    expect(into('Passed').sort()).toEqual(['Repairing', 'Verifying']);
    expect(TRANSITIONS.Blocked).toEqual(['Preflight']);
    expect(canTransition('Selected', 'Prepared')).toBe(false);
  });
});
