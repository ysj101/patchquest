import type { JsonValue } from './json';

/** v が options のどれかと同じ値か。as で決め付けずに、選択肢の型へ絞り込む */
export const isOneOf = <T>(options: readonly T[], value: unknown): value is T => options.some((option) => option === value);

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isJsonObject(value);
}

export function isJsonObject(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(isJsonValue);
}

/** Object.keys はキーを string[] に広げるので、キーの型を保ったまま一覧にする */
export const keysOf = <T extends object>(obj: T): (keyof T & string)[] =>
  Object.keys(obj).filter((key): key is keyof T & string => key in obj);

/** keys のすべてに make の値を持つ記録を作る */
export function recordOf<K extends string, V>(keys: readonly K[], make: (key: K) => V): Record<K, V> {
  const record: Partial<Record<K, V>> = {};
  for (const key of keys) record[key] = make(key);
  if (!hasEveryKey(record, keys)) throw new Error(`記録に欠けたキーがあります: ${keys.join(', ')}`);
  return record;
}

const hasEveryKey = <K extends string, V>(record: Partial<Record<K, V>>, keys: readonly K[]): record is Record<K, V> =>
  keys.every((key) => key in record);
