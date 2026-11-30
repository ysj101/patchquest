// 画面を持つエディタ（vim）で編集した前後の行の違いを、エディタでの編集にする処理（apps/shell/line-diff.ts）
import { describe, expect, it } from 'vitest';
import { applyEdits, parseEdits } from '../../apps/shell/edits';
import { diffEdits } from '../../apps/shell/line-diff';
import { random } from '../../apps/shared/random';

describe('前後の行の違いを、編集にする', () => {
  it('違いがなければ、編集はない', () => {
    expect(diffEdits(['a', 'b'], ['a', 'b'])).toEqual([]);
    expect(diffEdits([], [])).toEqual([]);
  });

  it('変わった行は書き換え、なくなった行は削除、増えた行は追加にする', () => {
    expect(diffEdits(['a', 'b', 'c'], ['a', 'B', 'c'])).toEqual([{ line: 2, text: 'B' }]);
    expect(diffEdits(['a', 'b', 'c'], ['a', 'c'])).toEqual([{ line: 2, remove: true }]);
    expect(diffEdits(['a', 'c'], ['a', 'b', 'c'])).toEqual([{ after: 1, text: 'b' }]);
  });

  it('先頭と末尾への追加、空のファイルへの追加', () => {
    expect(diffEdits(['a'], ['x', 'a'])).toEqual([{ after: 0, text: 'x' }]);
    expect(diffEdits(['a'], ['a', 'x', 'y'])).toEqual([{ after: 1, text: 'x' }, { after: 1, text: 'y' }]);
    expect(diffEdits([], ['x', 'y'])).toEqual([{ after: 0, text: 'x' }, { after: 0, text: 'y' }]);
  });

  it('1 行を数行に書き換えたときは、書き換えと、その行の下への追加にする。数行を 1 行にしたときは、書き換えと削除にする', () => {
    expect(diffEdits(['a', 'b', 'c'], ['a', 'x', 'y', 'c'])).toEqual([{ line: 2, text: 'x' }, { after: 2, text: 'y' }]);
    expect(diffEdits(['a', 'b', 'c', 'd'], ['a', 'x', 'd'])).toEqual([{ line: 2, text: 'x' }, { line: 3, remove: true }]);
  });

  it('離れた場所の変更は、それぞれ別の編集にする（間の同じ行には触れない）', () => {
    expect(diffEdits(['a', 'b', 'c', 'd', 'e'], ['a', 'B', 'c', 'x', 'd'])).toEqual([{ line: 2, text: 'B' }, { after: 3, text: 'x' }, { line: 5, remove: true }]);
  });

  it('行が多すぎて突き合わせられないときは、変わった範囲をまるごと書き換える', () => {
    const before = Array.from({ length: 600 }, (_, index) => `old ${index}`);
    const after = ['same', ...Array.from({ length: 600 }, (_, index) => `new ${index}`)];
    const edits = diffEdits(['same', ...before], after);
    expect(edits).toHaveLength(600);
    expect(applyEdits(['same', ...before], edits)).toEqual(after);
  });

  it('どんな書き換えでも、編集を当てはめると編集したあとの行になり、編集は保存の要求として受け取れる形になる', () => {
    const next = random(20261130);
    const pick = (max: number) => Math.floor(next() * max);
    for (let round = 0; round < 300; round += 1) {
      const before = Array.from({ length: pick(8) }, () => `行${pick(4)}`);
      const after = before.flatMap((line) => [[], [line], [line], [`行${pick(4)}`], [line, `行${pick(4)}`]][pick(5)] ?? []);
      if (pick(3) === 0) after.unshift(`行${pick(4)}`);
      const edits = diffEdits(before, after);
      expect(applyEdits(before, edits), JSON.stringify({ before, after })).toEqual(after);
      if (edits.length > 0) expect(parseEdits(edits)).toEqual({ edits });
    }
  });
});
