import * as zod from 'zod/mini';

/** 外から来た値（データベースの行・応答の本文）を schema で確かめる。形が合わなければ、どこの値かを添えて例外にする */
export function checked<S extends zod.ZodMiniType>(schema: S, value: unknown, source: string): zod.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(`${source} の値の形が合いません：${zod.prettifyError(result.error)}`);
  return result.data;
}
