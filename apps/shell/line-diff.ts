// 画面を持つエディタ（vim）で編集したあとの行と、開いたときの行の違いを、エディタでの編集（行の書き換え・削除・追加）にする。
// 保存は、この編集を元のコマンド行に付けて送る（編集画面での保存と同じ形になり、修正の記録と再生にそのまま使える）
import type { LineEdit } from './edits';

/** 行どうしを突き合わせる表の大きさの上限（行数の積）。超えるときは、変わった範囲をまるごと書き換えとして扱う */
const MAX_TABLE = 250_000;

/** 開いたときの行（before）と編集したあとの行（after）で、同じ行として残すものの組（どちらも添え字。前から順） */
function matches(before: readonly string[], after: readonly string[]): [number, number][] {
  if (before.length * after.length > MAX_TABLE) return [];
  // lengths[i][j] は、before の i 行目以降と after の j 行目以降で、順番を保ったまま一致させられる行の数
  const lengths = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  const at = (i: number, j: number): number => lengths[i]?.[j] ?? 0;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const row = lengths[i];
    if (!row) continue;
    for (let j = after.length - 1; j >= 0; j -= 1) row[j] = before[i] === after[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) pairs.push([i++, j++]);
    else if (at(i + 1, j) >= at(i, j + 1)) i += 1;
    else j += 1;
  }
  return pairs;
}

/**
 * 変わった範囲 1 つを編集にする。removed は開いたときの行番号（1 から。連続）、added は代わりに入る行。
 * 行番号の若い順に書き換えへ当て、余った行は削除、余った追加は、範囲の最後の行（なければ直前の行）の下への追加にする
 */
function hunk(removed: readonly number[], added: readonly string[], previous: number): LineEdit[] {
  const replaced = removed.slice(0, added.length).map((line, index): LineEdit => ({ line, text: added[index] ?? '' }));
  const dropped = removed.slice(added.length).map((line): LineEdit => ({ line, remove: true }));
  const after = removed.at(-1) ?? previous;
  return [...replaced, ...dropped, ...added.slice(removed.length).map((text): LineEdit => ({ after, text }))];
}

/** before を after にする編集。applyEdits(before, 編集) は after と同じになる。違いがなければ空 */
export function diffEdits(before: readonly string[], after: readonly string[]): LineEdit[] {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const oldEnd = before.length - tail;
  const newEnd = after.length - tail;
  // 変わった範囲の中の、同じ行の組。最後に、範囲の終わりを表す組を足す
  const end: [number, number] = [oldEnd, newEnd];
  const kept = [...matches(before.slice(head, oldEnd), after.slice(head, newEnd)).map(([i, j]): [number, number] => [i + head, j + head]), end];
  const edits: LineEdit[] = [];
  let oldAt = head;
  let newAt = head;
  for (const [i, j] of kept) {
    const removed = Array.from({ length: i - oldAt }, (_, index) => oldAt + index + 1);
    edits.push(...hunk(removed, after.slice(newAt, j), oldAt));
    oldAt = i + 1;
    newAt = j + 1;
  }
  return edits;
}
