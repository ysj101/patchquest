// CSP のパックが注入する実装。応答ヘッダの付け忘れ（設定の初期値）と、コメントをそのまま HTML に入れる描画
import { PROVISION_HEADERS, RENDER_COMMENT } from '../../apps/board/hooks';
import type { ImplementationRegistry } from '../../platform/contract';

export const IMPLEMENTATIONS: ImplementationRegistry = {
  // 配備のとき、掲示板のページの応答にヘッダを何も付けない
  'csp/no-policy': PROVISION_HEADERS.implement(() => ({})),
  // コメントの本文を、そのまま HTML に入れる（表示の直しが済んでいない状態）
  'csp/comment-raw': RENDER_COMMENT.implement((body) => body),
};
