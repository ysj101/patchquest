// メモアプリの交換点の札。実装の登録と取り出しは、札を通す
import { Hook } from '../../platform/contract';
import type { AcceptStamp, BuildSearchQuery, DecideOwner, ParseImport, PickNeighbors, PrepareTitleInput, ReadMemo, RenderComment, ValidateTitle } from './hooks';
import type { RespondToNameFailure, ValidateName } from './profile';
import type { CheckToken } from './token';

export const READ_MEMO = new Hook<ReadMemo>('memo.read.authorize');
export const BUILD_SEARCH_QUERY = new Hook<BuildSearchQuery>('memo.search.query');
export const RENDER_COMMENT = new Hook<RenderComment>('comment.render');
export const VALIDATE_TITLE = new Hook<ValidateTitle>('memo.title.validate');
export const DECIDE_OWNER = new Hook<DecideOwner>('memo.create.owner');
export const PREPARE_TITLE_INPUT = new Hook<PrepareTitleInput>('memo.title.input');
export const PICK_NEIGHBORS = new Hook<PickNeighbors>('memo.detail.neighbors');
export const VALIDATE_NAME = new Hook<ValidateName>('profile.name.validate');
export const RESPOND_TO_NAME_FAILURE = new Hook<RespondToNameFailure>('profile.name.failure');
export const PARSE_IMPORT = new Hook<ParseImport>('memo.import.parse');
export const ACCEPT_STAMP = new Hook<AcceptStamp>('stamp.message.accept');
export const CHECK_TOKEN = new Hook<CheckToken>('memo.token.verify');
