// 社内ポータルのページ。サーバが HTML の文書として描き、リンクとフォームで動く。文書の組み立ては、ページを返すアプリの共通の部品を使う。
// リンクとフォームの行き先は、いま開いているページ（route）からの相対で書く（ページの URL には、開いた回ごとの札が入るため）
import { splitSentences, type AppResponse } from '../../platform/contract';
import { escapeHtml, pageDocument, pageLink } from '../../runtimes/browser/pages/document';

export const HOME_ROUTE = '/';
export const LOGIN_ROUTE = '/login';
export const ADDRESS_ROUTE = '/address';
const STYLESHEET = 'portal-pages.css';

/** だれがこのブラウザを使っていて、サインインしているか */
export interface Visitor {
  /** 演習の画面で選んだ利用者。未ログインは null */
  key: string | null;
  signedIn: boolean;
}

/** 案内文を句点（。）ごとに分け、文と文のあいだに改行を入れた HTML にする（利用者が書いたデータには使わない） */
const sentences = (text: string): string => splitSentences(text).map(escapeHtml).join('<br>');

function account(route: string, visitor: Visitor): string {
  if (visitor.key === null) return '<span class="muted">利用者を選んでいません</span>';
  if (!visitor.signedIn) return `<a href="${pageLink(route, LOGIN_ROUTE)}">サインイン</a>`;
  return `<form method="post" action="${pageLink(route, '/logout')}"><span>${escapeHtml(visitor.key)} さん</span><button>サインアウト</button></form>`;
}

function page(route: string, status: number, title: string, visitor: Visitor, main: string): AppResponse {
  const body = `<header><span><a class="site" href="${pageLink(route, HOME_ROUTE)}">社内ポータル</a> <a href="${pageLink(route, ADDRESS_ROUTE)}">アドレスの入力</a></span>${account(route, visitor)}</header>
<main><h1>${escapeHtml(title)}</h1>${main}</main>`;
  return { status, body: pageDocument({ appId: 'portal', route, title: `${title}｜社内ポータル`, stylesheet: STYLESHEET, body }) };
}

/** 本文のない 302 の応答。ブラウザは Location のアドレスへ移動する */
export function redirectTo(location: string): AppResponse {
  return { status: 302, headers: { location }, body: '' };
}

const noticePath = (id: number): string => `/notices/${String(id)}`;

export function homePage(visitor: Visitor, notices: { id: number; title: string }[]): AppResponse {
  const items = notices.map((notice) => `<li><a href="${pageLink(HOME_ROUTE, noticePath(notice.id))}">${escapeHtml(notice.title)}</a></li>`).join('');
  const lead = visitor.signedIn ? '' : `<p class="muted">${sentences('お知らせを読むには、サインインが要ります。')}</p>`;
  return page(HOME_ROUTE, 200, 'お知らせ', visitor, `${lead}<ul>${items}</ul>`);
}

export function noticePage(visitor: Visitor, id: number, notice: { title: string; body: string }): AppResponse {
  const route = noticePath(id);
  return page(route, 200, notice.title, visitor, `<p class="card">${escapeHtml(notice.body)}</p><p><a href="${pageLink(route, HOME_ROUTE)}">お知らせの一覧へ戻る</a></p>`);
}

/** サインインの画面の案内。すでにサインインしている人には、サインインを求めず、もう一度できることを伝える */
function signInLead(signedInAs: string | null, next: string | null): string {
  const first = signedInAs === null ? '続けるには、サインインしてください。' : `いまは、${signedInAs} としてサインインしています。もう一度サインインすることもできます。`;
  return sentences(next === null ? first : `${first}サインインのあとは、もとのページへ戻ります。`);
}

/** サインインの画面。next（サインインのあとの行き先）があれば、フォームに入れて一緒に送る */
export function signInPage(visitor: Visitor, next: string | null): AppResponse {
  if (visitor.key === null) return page(LOGIN_ROUTE, 200, 'サインイン', visitor, `<p>${sentences('だれとしてサインインするかが決まっていません。演習の画面の「表示する利用者」で、利用者を選んでください。')}</p>`);
  const hidden = next === null ? '' : `<input type="hidden" name="next" value="${escapeHtml(next)}">`;
  const lead = signInLead(visitor.signedIn ? visitor.key : null, next);
  const form = `<form method="post" action="${pageLink(LOGIN_ROUTE, LOGIN_ROUTE)}">${hidden}<button class="primary">${escapeHtml(visitor.key)} としてサインインする</button></form>`;
  return page(LOGIN_ROUTE, 200, 'サインイン', visitor, `<p>${lead}</p>${form}<p class="muted">${sentences('この教材では、パスワードの入力を省いています。')}</p>`);
}

/**
 * アドレスの入力。サインインの画面のアドレスに付ける next の値を、自分で書いて開く（ブラウザのアドレス欄の代わり。教材用）。
 * メールやチャットのリンクを作る人は、next の値を好きに書ける
 */
export function addressPage(visitor: Visitor): AppResponse {
  const form = `<form method="get" action="${pageLink(ADDRESS_ROUTE, LOGIN_ROUTE)}">
<label for="next"><code>${escapeHtml(LOGIN_ROUTE)}?next=</code> のあとに付ける値</label>
<input id="next" name="next" autocomplete="off" spellcheck="false" placeholder="/notices/1">
<button type="submit">このアドレスを開く</button>
</form>`;
  const lead = sentences('サインインの画面のアドレスは、/login?next=（サインインのあとに戻るページ）の形です。next の値を書いて、そのアドレスを開きます。');
  const note = sentences('これは、ブラウザのアドレス欄の代わりに置いた、教材用の入力欄です。実際のブラウザでは、アドレス欄に直接書きます。');
  return page(ADDRESS_ROUTE, 200, 'アドレスの入力', visitor, `<p>${lead}</p>${form}<p class="muted">${note}</p>`);
}

export function messagePage(route: string, status: number, title: string, visitor: Visitor, message: string): AppResponse {
  return page(route, status, title, visitor, `<p>${sentences(message)}</p><p><a href="${pageLink(route, HOME_ROUTE)}">お知らせの一覧へ戻る</a></p>`);
}
