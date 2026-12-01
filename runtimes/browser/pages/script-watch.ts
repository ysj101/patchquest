// 配ったページが、ページのスクリプト（page.js）を読みこむか・動き始めたかの記録。DOM にも Service Worker にも触れない
import type { AppResponse } from '../../../platform/contract';
import { readsPageScript } from './document';

/** 配ったページ 1 枚ぶんの記録 */
export interface ServedPage {
  /** ブラウザがこの応答を開くと、page.js を読みこむはずか */
  readonly expectsScript: boolean;
  /** page.js から、動き始めた知らせが届いたか */
  scriptStarted: boolean;
  /** 動かなかったことを、すでに記録したか（同じページで 2 回記録しない） */
  notRunRecorded: boolean;
}

/** 応答を配ったときの記録を作る。移動（location）の応答は、ブラウザが本文を開かないので、page.js を読みこまない */
export function servedPage(response: AppResponse): ServedPage {
  const { body } = response;
  const opened = typeof body === 'string' && response.headers?.location === undefined;
  return { expectsScript: opened && readsPageScript(body), scriptStarted: false, notRunRecorded: false };
}

/** 読み込みが終わったページで、読みこむはずの page.js が動かなかったか。まだ記録していないときだけ true */
export const scriptDidNotRun = (page: ServedPage): boolean => page.expectsScript && !page.scriptStarted && !page.notRunRecorded;
