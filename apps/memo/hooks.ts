// メモアプリが公開する交換点（フック）と、その安全な基準実装
import * as zod from 'zod/mini';
import type { HookDescriptor, ImplementationRegistry, JsonValue } from '../../platform/contract';
import type { ServerContext } from '../../runtimes/browser/app-module';
import { XmlParseOption, type XmlParseResult } from '../../runtimes/browser/xml';
import { TITLE_MAX_LENGTH, emitDecision, findMemo, lengthError, type Memo, type User } from './model';
import { NAME_PATTERN, respondWithFixedMessage, validateNameWith } from './profile';
import { checkTokenSignature } from './token';
import { ACCEPT_STAMP, BUILD_SEARCH_QUERY, CHECK_TOKEN, DECIDE_OWNER, PARSE_IMPORT, PICK_NEIGHBORS, PREPARE_TITLE_INPUT, READ_MEMO, RENDER_COMMENT, RESPOND_TO_NAME_FAILURE, VALIDATE_NAME, VALIDATE_TITLE } from './hook-points';

export type ReadResult = { status: 'ok'; memo: Memo } | { status: 'unauthenticated' | 'not-found' | 'forbidden' };

/** ID 指定でメモを取得する処理（認可を含む）。契約 1 */
export type ReadMemo = (ctx: ServerContext, request: { id: number; user: User | null }) => ReadResult;

/**
 * 自分のメモを探す検索クエリを組み立てる処理。教材ロジックが実行し、クエリ形・バインド値・返却行の所有者を記録する。
 * クエリは列 id・ownerId・title を返す。契約 1
 */
export type BuildSearchQuery = (input: { userId: number; q: string }) => { sql: string; bind: (string | number)[] };

/** 共有ページのコメント 1 件を描画する処理（画面側）。契約 1 */
export type RenderComment = (el: CommentSlot, comment: { body: string }) => void;
/** コメントを描く場所。中身を HTML として入れるか、文字として入れるかだけを選ぶ */
export type CommentSlot = Pick<HTMLElement, 'innerHTML' | 'textContent'>;

/**
 * 保存するメモのタイトル（空でない文字列）を検証する処理。問題があれば利用者に示す説明を返す。
 * 型と未入力の検査は教材ロジックが先に行う。契約 1
 */
export type ValidateTitle = (title: string) => { ok: true } | { ok: false; message: string };

/**
 * 作るメモの持ち主を決める処理。input は要求の本文に書かれた項目（本文がオブジェクトでなければ空）で、送る人が自由に書ける。
 * 持ち主にする利用者の ID を返す。作成を断るときは、利用者に示す説明を error で返す。契約 1
 */
export type DecideOwner = (ctx: ServerContext, request: { user: User; input: Record<string, JsonValue> }) => { ownerId: number } | { error: string };

/** メモの作成・編集画面のタイトル入力欄を整える処理（画面側）。契約 1 */
export type PrepareTitleInput = (input: HTMLInputElement) => void;

/**
 * メモの詳細画面に出す「前のメモ」「次のメモ」の移動先を決める処理（画面側）。移動先がなければ null。
 * ownIds は閲覧者自身のメモの ID。画面のリンクを決めるだけで、取得してよいかの判断（認可）はしない。契約 1
 */
export type PickNeighbors = (input: { id: number; ownIds: number[] }) => { prev: number | null; next: number | null };

/**
 * 取り込む XML を、パーサー（libxml2）に渡す処理。parse の第 2 引数が、パーサーのオプション（XmlParseOption の組み合わせ）。
 * 解析の結果をそのまま返す。取り込みを断るときは、parse を呼ばずに ok: false の結果を返す。契約 1
 */
export type ParseImport = (parse: (source: string, options: number) => XmlParseResult, source: string) => XmlParseResult;

/** 課題パックが、パーサーのオプションを名前で書くためのもの */
export { XmlParseOption };
/** スタンプの部品で選べるスタンプ。押すと、この文字がコメントとして書き込まれる */
export const STAMPS = ['いいね！', 'ありがとう！', 'おつかれさま！'] as const;

/** スタンプの部品が画面へ送るメッセージの形 */
const StampMessage = zod.object({ type: zod.literal('stamp'), stamp: zod.enum(STAMPS) });
export type StampMessage = zod.infer<typeof StampMessage>;

/**
 * 「スタンプを送る」画面に届いたメッセージ（本物の MessageEvent）を、スタンプとして受け入れるかを決める処理（画面側）。
 * 受け入れるならスタンプの文字、捨てるなら null を返す。picker は、画面がスタンプの部品を開いた iframe。契約 1
 */
export type AcceptStamp = (event: StampEvent, picker: StampPicker) => string | null;
/** 届いたメッセージのうち、受け入れるかを決めるのに使う部分。送り主の窓は、同じ窓かどうかだけを比べる */
export type StampEvent = Pick<MessageEvent, 'origin' | 'data'> & { source: unknown };
export type StampPicker = { contentWindow: unknown };

/** メッセージの中身が、選べるスタンプを 1 つ指す形（StampMessage）なら、そのスタンプを返す。課題パックの実装もこれで中身を確かめる */
export function readStamp(data: unknown): string | null {
  const message = StampMessage.safeParse(data);
  return message.success ? message.data.stamp : null;
}

export const HOOKS: HookDescriptor[] = [
  {
    id: READ_MEMO.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/read-owner-check',
    description: 'ID 指定でメモを取得する処理。取得してよいかの判断（認可）を含む',
  },
  {
    id: BUILD_SEARCH_QUERY.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/search-parameterized',
    description: '自分のメモを探す検索クエリを組み立てる処理',
  },
  {
    id: RENDER_COMMENT.id,
    realm: 'view',
    contract: 1,
    baseline: 'memo/comment-text',
    description: '共有ページのコメントを画面に描画する処理',
  },
  {
    id: VALIDATE_TITLE.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/title-max-length',
    description: '保存するメモのタイトルを検証する処理（文字数の上限）',
  },
  {
    id: DECIDE_OWNER.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/create-owner-session',
    description: '作るメモの持ち主を決める処理',
  },
  {
    id: PREPARE_TITLE_INPUT.id,
    realm: 'view',
    contract: 1,
    baseline: 'memo/title-input-max-length',
    description: 'メモの作成・編集画面のタイトル入力欄を整える処理（文字数の上限）',
  },
  {
    id: PICK_NEIGHBORS.id,
    realm: 'view',
    contract: 1,
    baseline: 'memo/neighbors-own',
    description: 'メモの詳細画面の「前のメモ」「次のメモ」の移動先を決める処理',
  },
  {
    id: VALIDATE_NAME.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/name-pattern',
    description: '変更する表示名の入力チェック（使える文字と並び）',
  },
  {
    id: RESPOND_TO_NAME_FAILURE.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/name-failure-fixed-message',
    description: '表示名の保存をデータベースが断ったときに、利用者へ返す応答を作る処理',
  },
  {
    id: PARSE_IMPORT.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/import-no-xxe',
    description: '取り込む XML を、パーサー（libxml2）に渡す処理（パーサーのオプション）',
  },
  {
    id: ACCEPT_STAMP.id,
    realm: 'view',
    contract: 1,
    baseline: 'memo/stamp-from-picker',
    description: '「スタンプを送る」画面に届いたメッセージを、スタンプとして受け入れるかを決める処理',
  },
  {
    id: CHECK_TOKEN.id,
    realm: 'server',
    contract: 1,
    baseline: 'memo/token-verify-signature',
    description: '受け取ったログイントークンを受け付けてよいかを決める処理（署名の検証）',
  },
];

/**
 * ID 指定の取得処理を組み立てる。未ログインは断り、メモがなければ not-found を返す。
 * 取得してよいかは decide が決め、その判断（許可・拒否と理由）を観測イベントに記録する。課題パックの実装もこれで作る
 */
export function readMemoWith(decide: (memo: Memo, user: User) => { allow: boolean; reason: string }): ReadMemo {
  return (ctx, { id, user }) => {
    if (!user) {
      emitDecision(ctx, 'read', null, null, 'deny', 'ログインしていない');
      return { status: 'unauthenticated' };
    }
    const memo = findMemo(ctx.db, id);
    if (!memo) return { status: 'not-found' };
    const { allow, reason } = decide(memo, user);
    emitDecision(ctx, 'read', user, memo, allow ? 'allow' : 'deny', reason);
    return allow ? { status: 'ok', memo } : { status: 'forbidden' };
  };
}

const readOwnerCheck = readMemoWith((memo, user) =>
  memo.ownerId === user.id ? { allow: true, reason: '所有者である' } : { allow: false, reason: '所有者ではない' },
);

/** LIKE の特殊文字（% と _）を文字として扱う */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** 検索語は値としてバインドし、所有者条件を必ず付ける */
const searchParameterized: BuildSearchQuery = ({ userId, q }) => {
  const pattern = `%${escapeLike(q)}%`;
  return {
    sql: "SELECT id, owner_id AS ownerId, title FROM memos WHERE owner_id = ? AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\') ORDER BY id",
    bind: [userId, pattern, pattern],
  };
};

/** コメントは文字として表示する（本文はプレーンテキスト仕様） */
const commentText: RenderComment = (el, comment) => {
  el.textContent = comment.body;
};

/** タイトルは上限の文字数まで */
const titleMaxLength: ValidateTitle = (title) => {
  const message = lengthError('タイトル', title, TITLE_MAX_LENGTH);
  return message ? { ok: false, message } : { ok: true };
};

/** 持ち主は、いつもセッションの利用者。要求の本文に書かれた項目（ownerId など）は見ない */
const createOwnerSession: DecideOwner = (_ctx, { user }) => ({ ownerId: user.id });

/** 入力欄でも上限を示す。画面だけの制限なので、保存時の検証の代わりにはならない */
const titleInputMaxLength: PrepareTitleInput = (input) => {
  input.maxLength = TITLE_MAX_LENGTH;
};

/** 前後の移動先は、閲覧者自身のメモの中から選ぶ */
const neighborsOwn: PickNeighbors = ({ id, ownIds }) => {
  const before = ownIds.filter((own) => own < id);
  const after = ownIds.filter((own) => own > id);
  return { prev: before.length > 0 ? Math.max(...before) : null, next: after.length > 0 ? Math.min(...after) : null };
};

/** 実体は置き換えるが、外部実体（別の資源を指す実体）と外部の DTD は読まない */
const importNoXxe: ParseImport = (parse, source) => parse(source, XmlParseOption.XML_PARSE_NOENT | XmlParseOption.XML_PARSE_NO_XXE);

/** 送り主の窓が、自分で開いたスタンプの部品のときだけ受け入れる。メッセージはどの窓からでも届くので、中身より先に送り主を確かめる */
const stampFromPicker: AcceptStamp = (event, picker) => {
  if (event.source !== picker.contentWindow) return null;
  return readStamp(event.data);
};

export const BASELINE: ImplementationRegistry = {
  'memo/read-owner-check': READ_MEMO.implement(readOwnerCheck),
  'memo/search-parameterized': BUILD_SEARCH_QUERY.implement(searchParameterized),
  'memo/comment-text': RENDER_COMMENT.implement(commentText),
  'memo/title-max-length': VALIDATE_TITLE.implement(titleMaxLength),
  'memo/create-owner-session': DECIDE_OWNER.implement(createOwnerSession),
  'memo/title-input-max-length': PREPARE_TITLE_INPUT.implement(titleInputMaxLength),
  'memo/neighbors-own': PICK_NEIGHBORS.implement(neighborsOwn),
  'memo/name-pattern': VALIDATE_NAME.implement(validateNameWith(NAME_PATTERN)),
  'memo/name-failure-fixed-message': RESPOND_TO_NAME_FAILURE.implement(respondWithFixedMessage),
  'memo/import-no-xxe': PARSE_IMPORT.implement(importNoXxe),
  'memo/stamp-from-picker': ACCEPT_STAMP.implement(stampFromPicker),
  'memo/token-verify-signature': CHECK_TOKEN.implement(checkTokenSignature),
};
