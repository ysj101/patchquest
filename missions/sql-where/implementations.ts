// 課題「検索の結果に、関係ないメモが混ざるのを直す」の実装。検索の言葉を使わない注入と、足りない対策・正常系を壊す対策。
// 正しい対策は教材アプリの基準実装 memo/search-parameterized を使う
import type { ImplementationRegistry } from '../../platform/contract';
import type { BuildSearchQuery } from '../../apps/memo/hooks';
import { BUILD_SEARCH_QUERY } from '../../apps/memo/hook-points';

const SELECT_OWN = 'SELECT id, owner_id AS ownerId, title FROM memos WHERE owner_id = ?';
const likePattern = (word: string) => `%${word}%`;

/** 注入する実装：持ち主の条件だけで行を返し、検索の言葉を使わない */
const searchIgnoresWord: BuildSearchQuery = ({ userId }) => ({ sql: `${SELECT_OWN} ORDER BY id`, bind: [userId] });

/** 対策（足りない）：返す行を先頭の 3 件までにする。条件はないので、関係ない行も返る */
const searchLimit: BuildSearchQuery = ({ userId }) => ({ sql: `${SELECT_OWN} ORDER BY id LIMIT 3`, bind: [userId] });

/** 対策（正常系が壊れる）：タイトルの条件だけを足す。本文にだけある言葉では見つからない */
const searchTitleOnly: BuildSearchQuery = ({ userId, q }) => ({ sql: `${SELECT_OWN} AND title LIKE ? ORDER BY id`, bind: [userId, likePattern(q)] });

/** 検証だけの誤った修正：持ち主の条件と言葉の条件を OR でつなぐ。ほかの人の行まで返る */
export const searchOrWord: BuildSearchQuery = ({ userId, q }) => ({
  sql: 'SELECT id, owner_id AS ownerId, title FROM memos WHERE owner_id = ? OR (title LIKE ? OR body LIKE ?) ORDER BY id',
  bind: [userId, likePattern(q), likePattern(q)],
});

export const IMPLEMENTATIONS: ImplementationRegistry = {
  'sql-where/search-ignores-word': BUILD_SEARCH_QUERY.implement(searchIgnoresWord),
  'sql-where/search-limit': BUILD_SEARCH_QUERY.implement(searchLimit),
  'sql-where/search-title-only': BUILD_SEARCH_QUERY.implement(searchTitleOnly),
};
