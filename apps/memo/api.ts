import * as zod from 'zod/mini';
import { MemoRow, UserRow } from './model';

export const MemoTitleRow = zod.object({ id: zod.number(), ownerId: zod.number(), title: zod.string() });
export const PageTitleRow = zod.object({ id: zod.number(), title: zod.string() });
export const PageRow = zod.object({ id: zod.number(), title: zod.string(), body: zod.string() });
export const CommentRow = zod.object({ id: zod.number(), authorId: zod.number(), authorName: zod.string(), body: zod.string() });
/** 検索の SQL は交換点が組み立て、攻撃の入力では別の表の値も返る。列はそろうが、値の型は決まらない */
const SqlCell = zod.union([zod.string(), zod.number(), zod.null()]);
export const SearchRow = zod.object({ id: SqlCell, ownerId: SqlCell, title: SqlCell });
const ImportedMemo = zod.object({ id: zod.number(), title: zod.string(), body: zod.string() });

export const MeBody = zod.object({ user: UserRow });
export const MemosBody = zod.object({ memos: zod.array(MemoTitleRow) });
export const MemoBody = zod.object({ memo: MemoRow });
export const PagesBody = zod.object({ pages: zod.array(PageTitleRow) });
export const PageBody = zod.object({ page: PageRow, comments: zod.array(CommentRow) });
export const CommentBody = zod.object({ comment: CommentRow });
export const SearchBody = zod.object({ results: zod.array(SearchRow) });
export const ImportedBody = zod.object({ imported: zod.array(ImportedMemo) });
export const TokenBody = zod.object({ token: zod.string() });
export const TokenMemosBody = zod.object({ user: UserRow, memos: zod.array(MemoRow) });
