// 時間のかかるテストの対象を、CI の別々のランナーへ配るために、組に分ける

/**
 * items のうち、spec（「何番目/全体」。例：1/2）の組に入るものを返す。spec がなければ、すべて返す。
 * どの対象も、ちょうど 1 つの組に入る（並び順の番号を、組の数で割った余りで決める）
 */
export function shardOf<T>(items: readonly T[], spec: string | undefined): T[] {
  if (spec === undefined || spec === '') return [...items];
  const match = /^(\d+)\/(\d+)$/.exec(spec);
  const index = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || total < 1 || index < 1 || index > total) throw new Error(`組の指定「${spec}」を読めません。「何番目/全体」（例：1/2）で書いてください`);
  return items.filter((_, position) => position % total === index - 1);
}
