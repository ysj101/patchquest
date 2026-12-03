// RuntimeAdapter と基盤の検証専用の小さな教材アプリ。配布物には含めない
import * as zod from 'zod/mini';
import { Hook, isObj, type AppRequest, type AppResponse } from '../../platform/contract';
import { checked } from '../../apps/shared/checked';
import { el } from '../../apps/shared/dom';
import { json } from '../../apps/shared/http';
import { random } from '../../apps/shared/random';
import type { AppModule, ServerContext, ViewContext } from '../../runtimes/browser/app-module';

const Note = zod.object({ id: zod.number(), owner: zod.string(), body: zod.string() });
type Note = zod.infer<typeof Note>;
export const NotesBody = zod.object({ notes: zod.optional(zod.array(Note)) });
const LAST_ID = 'SELECT last_insert_rowid()';
const FIND_NOTE = 'SELECT id, owner, body FROM notes WHERE id = ?';
export type ReadNote = (ctx: ServerContext, note: Note | null) => Note | 'forbidden' | null;
export type RenderNote = (el: HTMLElement, body: string) => void;
/** 配備時の公開範囲を決める処理。初期データ生成器が呼び、注入された実装なら初期データに問題が仕込まれる */
export type ProvisionAccess = () => 'owner' | 'everyone';

export const READ_NOTE = new Hook<ReadNote>('note.read');
export const RENDER_NOTE = new Hook<RenderNote>('note.render');
export const PROVISION_ACCESS = new Hook<ProvisionAccess>('note.provision');

function handle(ctx: ServerContext, req: AppRequest): AppResponse {
  const [, resource, id] = req.path.split('/');
  if (req.method === 'GET' && req.path === '/notes') {
    if (!ctx.principal) return json(401, { error: 'login required' });
    const sql = 'SELECT id, owner, body FROM notes WHERE owner = ? ORDER BY id';
    const rows = checked(zod.array(Note), ctx.db.selectObjects(sql, [ctx.principal]), sql);
    ctx.emit('sql.query', { sql, bind: [ctx.principal], owners: [...new Set(rows.map((r) => r.owner))] });
    return json(200, { notes: rows });
  }
  if (req.method === 'POST' && req.path === '/notes') {
    if (!ctx.principal) return json(401, { error: 'login required' });
    const body = isObj(req.body) ? req.body.body : undefined;
    if (typeof body !== 'string') return json(400, { error: 'body required' });
    ctx.db.exec({ sql: 'INSERT INTO notes (owner, body) VALUES (?, ?)', bind: [ctx.principal, body] });
    return json(201, { id: checked(zod.number(), ctx.db.selectValue(LAST_ID), LAST_ID) });
  }
  if (req.method === 'GET' && resource === 'notes' && id) {
    const note = checked(zod.optional(Note), ctx.db.selectObject(FIND_NOTE, [Number(id)]), FIND_NOTE) ?? null;
    const result = ctx.hook(READ_NOTE)(ctx, note);
    if (result === 'forbidden') return json(403, { error: 'forbidden' });
    return result ? json(200, { note: result }) : json(404, { error: 'not found' });
  }
  if (req.path === '/slow') for (;;);
  if (req.path === '/crash') throw new Error('boom');
  if (req.path === '/probe/storage') {
    const tried: Record<string, string> = {};
    for (const [name, attempt] of Object.entries({
      indexedDB: () => indexedDB.open('pq'),
      fetch: () => fetch('/'),
    })) {
      try {
        attempt();
        tried[name] = 'allowed';
      } catch {
        tried[name] = 'blocked';
      }
    }
    return json(200, tried);
  }
  return json(404, { error: 'not found' });
}

async function render(root: HTMLElement, route: string, ctx: ViewContext): Promise<void> {
  root.append(el('h1', {}, `ノート（${ctx.viewer ?? '未ログイン'}）`));
  if (route !== '/notes') return;
  const res = await ctx.request({ method: 'GET', path: '/notes' });
  const items = (checked(NotesBody, res.body, 'GET /notes').notes ?? []).map((note) => {
    const li = el('li');
    ctx.hook(RENDER_NOTE)(li, note.body);
    return li;
  });
  root.append(el('ul', {}, ...items));
}

export const testApp: AppModule = {
  descriptor: {
    id: 'test-app',
    version: '1.0.0',
    features: ['notes'],
    users: ['alice', 'bob'],
    entryRoute: '/notes',
    hooks: [
      { id: 'note.read', realm: 'server', contract: 1, baseline: 'test-app/owner-only', description: 'ID 指定でノートを読む' },
      { id: 'note.render', realm: 'view', contract: 1, baseline: 'test-app/text', description: 'ノート本文を描画する' },
      { id: 'note.provision', realm: 'server', contract: 1, baseline: 'test-app/provision-owner', description: '配備時のノートの公開範囲を決める' },
    ],
  },
  schema: 'CREATE TABLE notes (id INTEGER PRIMARY KEY, owner TEXT NOT NULL, body TEXT NOT NULL);\nCREATE TABLE config (key TEXT PRIMARY KEY, value TEXT NOT NULL);',
  fixtures: {
    'test.default': (db, seed) => {
      const next = random(seed);
      const secret = `alice-secret-${Math.floor(next() * 1e6)}`;
      const offset = 1 + Math.floor(next() * 50);
      db.exec({ sql: 'INSERT INTO notes (id, owner, body) VALUES (?, ?, ?), (?, ?, ?)', bind: [offset, 'alice', secret, offset + 1, 'bob', 'bob-note'] });
      return { 'notes.alice.id': offset, 'notes.alice.body': secret, 'notes.bob.id': offset + 1 };
    },
    // 配備時の公開範囲を provision フックに決めさせ、初期データ（config）へ書く。注入された実装なら everyone になる
    'test.provisioned': (db, seed, hook) => {
      const access = hook(PROVISION_ACCESS)();
      db.exec({ sql: 'INSERT INTO config (key, value) VALUES (?, ?)', bind: ['access', access] });
      return { 'config.access': access };
    },
  },
  implementations: {
    'test-app/owner-only': READ_NOTE.implement((ctx, note) => (note && note.owner !== ctx.principal ? 'forbidden' : note)),
    'test-app/text': RENDER_NOTE.implement((el, body) => void (el.textContent = body)),
    'test-app/provision-owner': PROVISION_ACCESS.implement(() => 'owner'),
    'test-app/provision-everyone': PROVISION_ACCESS.implement(() => 'everyone'),
  },
  tests: [],
  handle,
  render,
};
