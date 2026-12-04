// タグのパックの実装。注入する描画と、足りない対策・正常系を壊す対策。
// 正しい対策（textContent）は教材アプリの基準実装 memo/comment-text を使う
import type { ImplementationRegistry } from '../../platform/contract';
import type { RenderComment } from '../../apps/memo/hooks';
import { RENDER_COMMENT } from '../../apps/memo/hook-points';

/** 注入する実装。コメントを HTML として読む（タグは要素になり、文字として残らない） */
const renderHtml: RenderComment = (el, comment) => {
  el.innerHTML = comment.body;
};

/** 対策（足りない）。<b> と </b> だけを消してから HTML として読む。ほかのタグは、そのままタグとして読まれる */
const stripBold: RenderComment = (el, comment) => {
  el.innerHTML = comment.body.replace(/<\/?b>/gi, '');
};

/** 対策（正常系が壊れる）。<…> に見える部分を全部消してから表示する。書いた <path> や <100> の文字も消える */
const stripAngleBrackets: RenderComment = (el, comment) => {
  el.innerHTML = comment.body.replace(/<[^<>]*>/g, '');
};

export const IMPLEMENTATIONS: ImplementationRegistry = {
  'html-tags/render-html': RENDER_COMMENT.implement(renderHtml),
  'html-tags/strip-bold': RENDER_COMMENT.implement(stripBold),
  'html-tags/strip-angle-brackets': RENDER_COMMENT.implement(stripAngleBrackets),
};
