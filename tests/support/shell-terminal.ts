// 擬似シェルのユニットテストで使う、端末のやり取りの部品。教材ロジックを直接動かし、コマンド行と visudo の保存を送る
import { expect } from 'vitest';
import { shellApp } from '../../apps/shell';
import { visudoSave } from '../../apps/shell/scenario';
import type { LineEdit } from '../../apps/shell/edits';
import * as zod from 'zod/mini';
import { checked } from '../../apps/shared/checked';
import { EditorFile } from '../../apps/shell/shell';
import type { AppRequest, AppResponse, JsonValue, ObservedEvent, PrepareOptions } from '../../platform/contract';
import type { AppEngine } from '../../runtimes/browser/engine';

/** 運用担当向けの sudo の設定ファイル */
export const OPERATORS = '/etc/sudoers.d/operators';

/** 擬似シェルを seed から用意するときの指定 */
export const shellOptions = (seed: number, implementations: Record<string, string> = {}): PrepareOptions => ({
  attemptId: `shell-${seed}`,
  app: { id: 'shell', version: shellApp.descriptor.version },
  fixture: { generator: 'shell.default', seed },
  implementations,
});

export const Result = zod.object({ stdout: zod.string(), stderr: zod.string(), exit: zod.number(), cwd: zod.string(), changed: zod.boolean(), editor: zod.optional(EditorFile) });
export type Result = zod.infer<typeof Result>;

/** 利用者としてやり取りを 1 回送る */
export async function send(engine: AppEngine, actor: string, request: { method: AppRequest['method']; path: string; body?: JsonValue }): Promise<{ response: AppResponse; events: ObservedEvent[] }> {
  const session = (await engine.invoke({ kind: 'session', actor })).session ?? null;
  const { response, events } = await engine.invoke({ kind: 'request', session, request });
  if (!response) throw new Error('応答がない');
  return { response, events };
}

/** コマンド行を 1 つ実行し、端末の出力を返す */
export async function sh(engine: AppEngine, actor: string, line: string, cwd?: string): Promise<Result & { events: ObservedEvent[] }> {
  const { response, events } = await send(engine, actor, { method: 'POST', path: '/sh', body: cwd === undefined ? { line } : { line, cwd } });
  expect(response.status).toBe(200);
  return { ...checked(Result, response.body, 'POST /sh'), events };
}

/** visudo の編集画面で行を書き換えて保存する（端末の画面が保存のときに送るものと同じ形） */
export async function save(engine: AppEngine, actor: string, file: string, edits: LineEdit[]): Promise<Result & { events: ObservedEvent[] }> {
  const { response, events } = await send(engine, actor, visudoSave(file, edits));
  expect(response.status).toBe(200);
  return { ...checked(Result, response.body, 'POST /sh'), events };
}
