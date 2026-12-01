import type { HookId, ImplementationEntry } from './runtime';

export type HookFunction = (...args: never[]) => unknown;

const issued = new WeakSet();

/** 札の implement で作った実装か。登録簿に直接書いた実装は、札から取り出せない */
export const isIssuedImplementation = (entry: unknown): boolean => typeof entry === 'object' && entry !== null && issued.has(entry);

/**
 * 交換点（フック）の札。実装は札の implement で作り、札の run で取り出す。札が作った実装と関数の対応を持つので、
 * 登録するときも受け取るときも、関数の形を TypeScript が確かめる。ほかの札で作った実装は受け取らない
 */
export class Hook<F extends HookFunction> {
  private readonly runs = new WeakMap<ImplementationEntry, F>();

  constructor(readonly id: HookId) {}

  implement(run: F): ImplementationEntry {
    const entry: ImplementationEntry = { hook: this.id, run };
    this.runs.set(entry, run);
    issued.add(entry);
    return entry;
  }

  run(entry: ImplementationEntry | undefined): F {
    const run = entry === undefined ? undefined : this.runs.get(entry);
    if (run === undefined) throw new Error(`フック ${this.id} の札で作った実装ではありません`);
    return run;
  }
}
