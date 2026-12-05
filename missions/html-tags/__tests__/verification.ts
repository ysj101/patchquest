// タグのパックの開発用の検証データ。調べ方のカードに、答えを示す語が書かれていないことを確かめるための語だけを持つ。配布物には含めない
import type { PackVerificationData } from '../../../tests/support/verification-data';

export const htmlTagsVerification: PackVerificationData = {
  packId: 'html-tags',
  implementations: {},
  candidates: [],
  answerTerms: ['textContent', '文字として表示'],
};
