// ページを返すアプリが、応答の HTML を組み立てるための部品。Worker の中（教材ロジック）で使う
import { splitSentences } from '../../../platform/contract';
import { PAGE_SCRIPT_FILE } from './protocol';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** 文字列を、HTML の本文と属性値に文字として入れられる形にする */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

/** 案内文を、HTML に文字として入れられる形にし、句点（。）ごとに改行する。利用者が書いたデータには使わない */
export const sentenceLines = (text: string): string => splitSentences(text).map(escapeHtml).join('<br>');

/** ページのパスにある / の数。ブラウザは // を 1 つにまとめないので、空の区切りも数える */
const depth = (route: string): number => (route.split('?')[0] ?? '').split('/').length - 1;

/** いまのページ（from）から、アプリの中の別のパス（to。/ で始まる）への相対リンク。ページの URL には開いた回ごとの札が入るので、絶対パスでは書けない */
export function pageLink(from: string, to: string): string {
  return `${'../'.repeat(Math.max(depth(from) - 1, 0))}${to.slice(1)}` || './';
}

/** pageDocument が作った HTML か（ページのスクリプトを読みこむか）。基盤が作るページや、本文のない応答は読みこまない */
export const readsPageScript = (html: string): boolean => html.includes(`${PAGE_SCRIPT_FILE}" data-app="`);

export interface PageDocument {
  appId: string;
  /** このページのパス（/ で始まる） */
  route: string;
  title: string;
  /** assets/ に置いたスタイルシートのファイル名（apps/<アプリ>/pages.css は <アプリ>-pages.css として配られる） */
  stylesheet: string;
  /** body の中身（HTML）。文字として入れる値は escapeHtml を通す */
  body: string;
}

/**
 * ページの HTML。スクリプトとスタイルは、ページと同じ場所（オリジン）から配る静的ファイルを読み込む。
 * 文書の中にスクリプトを書かないので、CSP で「同じ場所のファイルだけ」に絞ってもアプリ自身のスクリプトは動く
 */
export function pageDocument({ appId, route, title, stylesheet, body }: PageDocument): string {
  // ページの URL は <札>/<route>。トップ（/）も札の下のフォルダの中にあるので、少なくとも 2 つ上がる
  const assets = '../'.repeat(Math.max(depth(route), 1) + 1);
  return [
    '<!doctype html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`,
    `<link rel="stylesheet" href="${assets}${escapeHtml(stylesheet)}">`,
    `<script src="${assets}${PAGE_SCRIPT_FILE}" data-app="${escapeHtml(appId)}"></script>`,
    '</head>',
    `<body>${body}</body>`,
    '</html>',
  ].join('\n');
}
