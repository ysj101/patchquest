// 掲示板のデータの読み書き
import * as zod from 'zod/mini';
import type { Database } from '../../runtimes/browser/sqlite';
import { checked } from '../shared/checked';

const CommentRow = zod.object({ id: zod.number(), author: zod.string(), body: zod.string() });
export type Comment = zod.infer<typeof CommentRow>;
const HeaderRow = zod.object({ name: zod.string(), value: zod.string() });

const LIST_COMMENTS = 'SELECT id, author, body FROM comments ORDER BY id';
const LIST_HEADERS = 'SELECT name, value FROM response_headers ORDER BY name';

/** サーバの設定で決められる応答ヘッダの値の長さの上限 */
export const HEADER_VALUE_MAX_LENGTH = 300;

export function listComments(db: Database): Comment[] {
  return checked(zod.array(CommentRow), db.selectObjects(LIST_COMMENTS), LIST_COMMENTS);
}

/** 掲示板のページの応答に付けるヘッダ（名前は小文字） */
export function responseHeaders(db: Database): Record<string, string> {
  const rows = checked(zod.array(HeaderRow), db.selectObjects(LIST_HEADERS), LIST_HEADERS);
  return Object.fromEntries(rows.map(({ name, value }) => [name, value]));
}

/** ヘッダの値を決める。空なら、そのヘッダを付けない */
export function setResponseHeader(db: Database, name: string, value: string): void {
  db.exec({ sql: 'DELETE FROM response_headers WHERE name = ?', bind: [name] });
  if (value !== '') db.exec({ sql: 'INSERT INTO response_headers (name, value) VALUES (?, ?)', bind: [name, value] });
}
