// マスアサインメントのパックの実装。注入する脆弱な実装と、足りない対策の実装（正しい対策は教材アプリの基準実装 memo/create-owner-session を使う）
import type { ImplementationRegistry } from '../../platform/contract';
import type { DecideOwner } from '../../apps/memo/hooks';
import { DECIDE_OWNER } from '../../apps/memo/hook-points';

/** 利用者の ID として保存できる値（整数）に読む。フォームから届く数字の文字列は、データベースと同じように数として読む。読めなければ null */
function asUserId(value: unknown): number | null {
  const id = typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isInteger(id) ? id : null;
}

const INVALID_OWNER = { error: '持ち主の ID が正しくありません' };

/**
 * 要求の本文の項目を、選ばずに、保存する項目へ重ねて持ち主を読む（{ ownerId: user.id, ...req.body } と同じ）。
 * 本文に ownerId があれば、セッションの利用者より、そちらが勝つ
 */
export const claimedOwner: DecideOwner = (_ctx, { user, input }) => {
  const memo: Record<string, unknown> = { ownerId: user.id, ...input };
  const ownerId = asUserId(memo.ownerId);
  return ownerId === null ? INVALID_OWNER : { ownerId };
};

/** 対策（足りない）：本文の ownerId が実在する利用者の ID かを確かめてから使う。他人の ID も実在するので、そのまま通る */
const existingOwner: DecideOwner = (ctx, request) => {
  const owner = claimedOwner(ctx, request);
  if ('error' in owner) return owner;
  const exists = ctx.db.selectValue('SELECT 1 FROM users WHERE id = ?', [owner.ownerId]) === 1;
  return exists ? owner : { error: '持ち主にする利用者が見つかりません' };
};

export const IMPLEMENTATIONS: ImplementationRegistry = {
  'mass-assignment/owner-from-body': DECIDE_OWNER.implement(claimedOwner),
  'mass-assignment/owner-must-exist': DECIDE_OWNER.implement(existingOwner),
};
