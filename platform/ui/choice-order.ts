// 選択肢を出す順。定義の順（正解が先頭になりやすい）のままにせず、演習の seed で決める
import { random } from '../contract';

/** 対策の選択肢を並べる場所 */
export const DEFENSE_PLACE = 0;

/** 理解確認の設問の選択肢を並べる場所。position は、課題の定義での設問の位置（0 から） */
export const questionPlace = (position: number): number => position + 1;

/**
 * seed と place から決まる順に並べ替えた写しを返す。同じ seed と place なら、いつも同じ順になる。
 * place は、同じ演習の中で並びを分ける番号（場所ごとに違う値にする）
 */
export function seededOrder<T>(items: readonly T[], seed: number, place: number): T[] {
  const next = random(seed + place);
  return items
    .map((item) => ({ item, rank: next() }))
    .sort((left, right) => left.rank - right.rank)
    .map(({ item }) => item);
}
