// vitest の照合子（expect.stringContaining など）は any を返す。期待値の中に置くときに型を決め付けずに済むよう、unknown として返す
import { expect } from 'vitest';

export const stringContaining = (text: string): unknown => expect.stringContaining(text);
export const arrayContaining = (items: unknown[]): unknown => expect.arrayContaining(items);
export const objectContaining = (shape: Record<string, unknown>): unknown => expect.objectContaining(shape);
