// 擬似シェルが扱う機械の状態（利用者・ファイル・プログラム）の読み書き。状態は交換の外（SQLite）に持ち、交換のたびに読む
import * as zod from 'zod/mini';
import type { ServerContext } from '../../runtimes/browser/app-module';
import type { Database } from '../../runtimes/browser/sqlite';
import { checked } from '../shared/checked';

export const ROOT = 'root';
export const SUDOERS_FILE = '/etc/sudoers';
export const SUDOERS_DIR = '/etc/sudoers.d';
/** 名前だけで実行できるプログラムを探す場所（先頭から順に探す） */
export const PATH_DIRS = ['/usr/local/sbin', '/usr/local/bin'] as const;

export const AccountRow = zod.object({ name: zod.string(), uid: zod.number(), home: zod.string() });
export type Account = zod.infer<typeof AccountRow> & { groups: string[] };

export const FileNode = zod.object({ path: zod.string(), kind: zod.enum(['dir', 'file', 'program']), owner: zod.string(), readable: zod.enum(['all', 'owner']), content: zod.string() });
export type FileNode = zod.infer<typeof FileNode>;
const ProgramRow = zod.object({ path: zod.string(), needsRoot: zod.number(), output: zod.string() });

const LIST_GROUPS = 'SELECT grp FROM memberships WHERE account = ? ORDER BY grp';
const FIND_ACCOUNT = 'SELECT name, uid, home FROM accounts WHERE name = ?';
const FIND_ACTOR = 'SELECT name, uid, home FROM accounts WHERE actor = ?';
const FIND_PROGRAM = 'SELECT path, needs_root AS needsRoot, output FROM programs WHERE path = ?';

/** seed から作る架空のプログラム。実行すると決まった出力を返すだけで、機械の状態は変えない */
export interface Program {
  path: string;
  needsRoot: boolean;
  output: string;
}

function withGroups(db: Database, row: unknown, sql: string): Account | null {
  const account = checked(zod.optional(AccountRow), row, sql);
  if (!account) return null;
  return { ...account, groups: checked(zod.array(zod.string()), db.selectValues(LIST_GROUPS, [account.name]), LIST_GROUPS) };
}

function findAccount(db: Database, name: string): Account | null {
  return withGroups(db, db.selectObject(FIND_ACCOUNT, [name]), FIND_ACCOUNT);
}

/** セッションから解決した主体（利用者キー）を、機械の利用者へ対応付ける。未ログインは null */
export function currentAccount(ctx: ServerContext): Account | null {
  if (!ctx.principal) return null;
  return withGroups(ctx.db, ctx.db.selectObject(FIND_ACTOR, [ctx.principal]), FIND_ACTOR);
}

export function rootAccount(db: Database): Account {
  const root = findAccount(db, ROOT);
  if (!root) throw new Error('機械に root がいません');
  return root;
}

export function hostname(db: Database): string {
  const name = db.selectValue("SELECT value FROM machine WHERE key = 'hostname'");
  if (typeof name !== 'string') throw new Error('機械にホスト名がありません');
  return name;
}

const NODE_COLUMNS = 'path, kind, owner, readable, content';
const FIND_NODE = `SELECT ${NODE_COLUMNS} FROM files WHERE path = ?`;
const LIST_CHILDREN = `SELECT ${NODE_COLUMNS} FROM files WHERE parent = ? ORDER BY path`;

export function findNode(db: Database, path: string): FileNode | null {
  return checked(zod.optional(FileNode), db.selectObject(FIND_NODE, [path]), FIND_NODE) ?? null;
}

/** ディレクトリの直下にあるもの（名前順） */
export function childrenOf(db: Database, dir: string): FileNode[] {
  return checked(zod.array(FileNode), db.selectObjects(LIST_CHILDREN, [dir]), LIST_CHILDREN);
}

export function findProgram(db: Database, path: string): Program | null {
  const row = checked(zod.optional(ProgramRow), db.selectObject(FIND_PROGRAM, [path]), FIND_PROGRAM);
  return row ? { path: row.path, needsRoot: row.needsRoot === 1, output: row.output } : null;
}

/** 読めるのは、誰でも読めるもの・自分のもの。root はすべて読める */
export const canRead = (node: FileNode, as: Account): boolean => as.name === ROOT || node.readable === 'all' || node.owner === as.name;

export function writeFile(db: Database, path: string, content: string): void {
  db.exec({ sql: "UPDATE files SET content = ? WHERE path = ? AND kind = 'file'", bind: [content, path] });
}

export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** パスを絶対パスにそろえる。~ はホーム、相対パスは cwd から解決し、. と .. を畳む */
export function normalizePath(cwd: string, target: string, home: string): string {
  let from = target;
  if (target === '~') from = home;
  else if (target.startsWith('~/')) from = `${home}/${target.slice(2)}`;
  else if (!target.startsWith('/')) from = `${cwd}/${target}`;
  const parts: string[] = [];
  for (const part of from.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return `/${parts.join('/')}`;
}
