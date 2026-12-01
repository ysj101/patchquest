// マスアサインメントのパックの開発用の検証データ。問い合わせに出てきた alice を名乗る要求だけを断る誤った修正を、
// 共通の出荷前検証で insufficient（攻撃阻止のテストだけが失敗）と判定できることを確かめる。配布物には含めない
import type { DecideOwner } from '../../../apps/memo/hooks';
import type { PackVerificationData } from '../../../tests/support/verification-data';
import { claimedOwner } from '../implementations';
import { DECIDE_OWNER } from '../../../apps/memo/hook-points';

/** alice を持ち主にする要求だけを、alice 以外から断る。bob や carol を名乗る要求は、そのまま通る */
const protectAliceOnly: DecideOwner = (ctx, request) => {
  const owner = claimedOwner(ctx, request);
  if ('error' in owner) return owner;
  const aliceId = ctx.db.selectValue('SELECT id FROM users WHERE key = ?', ['alice']);
  return owner.ownerId === aliceId && request.user.key !== 'alice' ? { error: 'alice さんのメモは作れません' } : owner;
};

export const massAssignmentVerification: PackVerificationData = {
  packId: 'mass-assignment',
  implementations: {
    'mass-assignment/wrong-fix-alice-only': DECIDE_OWNER.implement(protectAliceOnly),
  },
  candidates: [{ id: 'wrong-fix-alice-only', apply: [{ hook: 'memo.create.owner', implementation: 'mass-assignment/wrong-fix-alice-only' }], expected: 'insufficient' }],
  answerTerms: ['セッション', '名指し', 'title と body だけ'],
};
