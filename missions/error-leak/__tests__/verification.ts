// 課題「エラーの文から、中の作りがもれるのを防ぐ」の開発用の検証データ。問い合わせに出てきた表示名（bob）のときだけ決まった文を返す誤った修正を、
// 共通の出荷前検証で insufficient（攻撃阻止のテストだけが失敗）と判定できることを確かめる。配布物には含めない
import { respondWithFixedMessage, type RespondToNameFailure } from '../../../apps/memo/profile';
import type { PackVerificationData } from '../../../tests/support/verification-data';
import { failureWithInternals } from '../implementations';
import { RESPOND_TO_NAME_FAILURE } from '../../../apps/memo/hook-points';

/** 送られた表示名が bob のときだけ、決まった文を返す。ほかの表示名では、エラーの文と SQL の文が応答に出たまま */
const fixedOnlyForBob: RespondToNameFailure = (ctx, failure) => (failure.bind[0] === 'bob' ? respondWithFixedMessage(ctx, failure) : failureWithInternals(ctx, failure));

export const errorLeakVerification: PackVerificationData = {
  packId: 'error-leak',
  implementations: {
    'error-leak/wrong-fix-only-bob': RESPOND_TO_NAME_FAILURE.implement(fixedOnlyForBob),
  },
  candidates: [{ id: 'wrong-fix-only-bob', apply: [{ hook: 'profile.name.failure', implementation: 'error-leak/wrong-fix-only-bob' }], expected: 'insufficient' }],
  answerTerms: ['決まった文'],
};
