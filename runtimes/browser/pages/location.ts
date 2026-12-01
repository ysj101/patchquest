// ページを返すアプリ（http-pages）の応答の Location の扱い。Service Worker が使う、DOM にも Service Worker にも触れない処理
import { escapeHtml } from './document';

/**
 * 教材アプリは、自分がサイトの最上位（/）にあると思って Location を書く。このアドレスを土台に、Location がアプリの中を指すか外を指すかを、
 * ブラウザが Location を読むのと同じ読み方（URL の解析）で決める。// や /\ で始まる値も、ここで外のサイトと読まれる
 */
const APP_BASE = 'https://app.invalid';

/** inside は、アプリの中のパス（クエリを含む）。outside は、外のサイトのアドレス */
export type Movement = { kind: 'inside'; path: string } | { kind: 'outside'; url: string };

/** Location の値を読む。読めない値と、http・https 以外のアドレス（ブラウザがリダイレクトの行き先として受け付けない）は null */
export function classifyLocation(value: string): Movement | null {
  if (!URL.canParse(value, APP_BASE)) return null;
  const target = new URL(value, APP_BASE);
  if (target.origin === APP_BASE) return { kind: 'inside', path: `${target.pathname}${target.search}` };
  return target.protocol === 'http:' || target.protocol === 'https:' ? { kind: 'outside', url: target.href } : null;
}

const NOTICE_STYLE =
  'body{margin:0;padding:24px;font-family:system-ui,sans-serif;line-height:1.6;background:#fff8e1;color:#4a3800}h1{font-size:1.2rem}code{display:block;padding:8px 10px;background:#fff;border:1px solid #e0c97a;border-radius:6px;overflow-wrap:anywhere}a{color:#1a4fb3}';

/** 基盤が教材アプリの応答の代わりに返すページ。lines は本文の HTML。backHref は、アプリのトップへ戻るリンク */
function notice(title: string, lines: string[], backHref: string): string {
  return [
    '<!doctype html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${NOTICE_STYLE}</style>`,
    '</head>',
    '<body>',
    `<h1>${escapeHtml(title)}</h1>`,
    ...lines,
    `<p><a href="${escapeHtml(backHref)}">教材アプリのトップへ戻る</a></p>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/**
 * 教材アプリの応答が外のサイトへ移動させようとしたときに、移動の代わりに返すページ。
 * 本物のブラウザなら、そのアドレスの画面が開く。教材は外へ通信しないので、行き先を知らせるだけにする
 */
export function externalNotice(url: string, backHref: string): string {
  return notice(
    '教材アプリの外へ移動するところでした',
    [
      '<p>教材アプリの応答が、ブラウザを次のアドレスへ移動させようとしました。</p>',
      `<p><code>${escapeHtml(url)}</code></p>`,
      '<p>本物のサービスなら、ここでこのアドレスの画面が開きます。<br>この教材は外へ通信しないので、移動はここで止めています。</p>',
    ],
    backHref,
  );
}

/** 教材アプリの応答を HTTP 応答にできなかったとき（移動先がページのアドレスではない、など）に返すページ。reason は、できなかった理由 */
export function failureNotice(reason: string, backHref: string): string {
  return notice('教材アプリの応答を、ページとして開けませんでした', [`<p><code>${escapeHtml(reason)}</code></p>`], backHref);
}
