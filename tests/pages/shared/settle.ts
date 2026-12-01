// 検証ページの共通処理。例外も含めて結果を返し、RuntimeError の code を E2E から確かめられるようにする
export type Settled<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

export async function settle<T>(work: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await work };
  } catch (e) {
    const code: unknown = typeof e === 'object' && e !== null ? Reflect.get(e, 'code') : undefined;
    return { ok: false, code: typeof code === 'string' ? code : 'unknown', message: e instanceof Error ? e.message : String(e) };
  }
}
