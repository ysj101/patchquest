// 課題「検索の結果に、関係ないメモが混ざるのを直す」の開発用の検証データ。
// 持ち主の条件と言葉の条件を OR でつなぐ誤った修正を、共通の出荷前検証が breaks-normal と判定できることを確かめる。配布物には含めない
import type { PackVerificationData } from '../../../tests/support/verification-data';
import { BUILD_SEARCH_QUERY } from '../../../apps/memo/hook-points';
import { searchOrWord } from '../implementations';

export const sqlWhereVerification: PackVerificationData = {
  packId: 'sql-where',
  implementations: {
    'sql-where/wrong-fix-or-word': BUILD_SEARCH_QUERY.implement(searchOrWord),
  },
  candidates: [{ id: 'wrong-fix-or-word', apply: [{ hook: 'memo.search.query', implementation: 'sql-where/wrong-fix-or-word' }], expected: 'breaks-normal' }],
  answerTerms: ['AND', '条件を足'],
};
