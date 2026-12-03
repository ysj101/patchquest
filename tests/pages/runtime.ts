// RuntimeAdapter の E2E 用ページ。演習用（プレビュー表示あり）と検証用（非表示）の 2 インスタンスを置く
import type { Exchange } from '../../platform/contract';
import { BrowserRuntimeAdapter } from '../../runtimes/browser/adapter';
import { settle, type Settled } from './shared/settle';

const assetsBase = new URL('/assets/', location.origin);
const exchanges: Exchange[] = [];
const adapters = {
  exercise: new BrowserRuntimeAdapter({ container: document.getElementById('preview')!, assetsBase, onExchange: (x) => exchanges.push(x) }),
  verifier: new BrowserRuntimeAdapter({ assetsBase }),
};

type Name = keyof typeof adapters;

const runtimeTest = {
  /** アダプターのメソッドを呼び、例外も含めて結果を返す（RuntimeError の code を E2E から確かめるため） */
  call(name: Name, method: string, ...args: unknown[]): Promise<Settled<unknown>> {
    const adapter = adapters[name];
    return settle(
      (async (): Promise<unknown> => {
        const run: unknown = Reflect.get(adapter, method);
        if (typeof run !== 'function') throw new Error(`アダプターに ${method} はありません`);
        const result: unknown = Reflect.apply(run, adapter, args);
        return await Promise.resolve(result);
      })(),
    );
  },
  exchanges: () => exchanges,
  rejected: (name: Name) => adapters[name].rejectedFrameMessages,
};

declare global {
  interface Window {
    runtimeTest: typeof runtimeTest;
  }
}
window.runtimeTest = runtimeTest;
document.body.dataset.ready = 'true';
