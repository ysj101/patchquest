// メモアプリの画面。隔離 iframe の中で動き、データはすべて ctx.request（Host 経由）で取得する。
// 教材データは textContent で表示する。コメント本文だけは交換点 comment.render が描き、描画後の文字列を記録する
import type { AppResponse } from '../../platform/contract';
import type { ViewContext } from '../../runtimes/browser/app-module';
import { el, sentenceLines } from '../shared/dom';
import type { PickNeighbors, PrepareTitleInput, RenderComment } from './hooks';
import { IMPORT_MAX_LENGTH, PLAIN_XML } from './import-xml';
import { BODY_MAX_LENGTH, COMMENT_MAX_LENGTH, QUERY_MAX_LENGTH } from './model';
import { profileView } from './profile-view';
import { closeStampScreen, stampScreen } from './stamp-view';
import { tokenView } from './token-view';

/** 画面内の移動はフレームを遷移させず、アプリ内で描画し直す */
function linkButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', { type: 'button', className: 'link' }, label);
  button.addEventListener('click', onClick);
  return button;
}

function errorMessage(res: AppResponse): string {
  const body = res.body as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `エラー（${res.status}）`;
}

const alert = (message: string) => el('p', { className: 'error' }, message);

async function header(root: HTMLElement, ctx: ViewContext): Promise<boolean> {
  root.append(el('p', { className: 'badge' }, '学習用の架空サービス'));
  if (!ctx.viewer) {
    root.append(el('h1', {}, 'メモ帳'), el('p', { className: 'muted' }, ...sentenceLines('ログインしていません。演習画面で利用者を選んでください。')));
    return false;
  }
  const me = await ctx.request({ method: 'GET', path: '/api/me' });
  const name = me.status === 200 ? (me.body as { user: { name: string } }).user.name : ctx.viewer;
  root.append(
    el('h1', {}, 'メモ帳'),
    el('p', { className: 'muted' }, `${name} さんとしてログイン中`),
    el(
      'nav',
      { className: 'row', ariaLabel: 'アプリ内の移動' },
      linkButton('メモ', () => ctx.navigate('/memos')),
      linkButton('共有ページ', () => ctx.navigate('/pages')),
      linkButton('検索', () => ctx.navigate('/search')),
      linkButton('表示名', () => ctx.navigate('/profile')),
      linkButton('取り込み', () => ctx.navigate('/import')),
      linkButton('ログイントークン', () => ctx.navigate('/token')),
    ),
  );
  return true;
}

/** 閲覧者自身のメモ（新しい順）。取得できなければ理由の表示を返す */
async function ownMemos(ctx: ViewContext): Promise<{ id: number; title: string }[] | HTMLElement> {
  const res = await ctx.request({ method: 'GET', path: '/api/memos' });
  return res.status === 200 ? (res.body as { memos: { id: number; title: string }[] }).memos : alert(errorMessage(res));
}

async function list(root: HTMLElement, ctx: ViewContext): Promise<void> {
  const memos = await ownMemos(ctx);
  if (!Array.isArray(memos)) return void root.append(memos);
  root.append(el('div', { className: 'row' }, linkButton('＋ 新しいメモ', () => ctx.navigate('/memos/new'))));
  if (memos.length === 0) return void root.append(el('p', { className: 'muted' }, 'メモはまだありません。'));
  root.append(el('ul', { className: 'memo-list' }, ...memos.map((m) => el('li', {}, linkButton(m.title, () => ctx.navigate(`/memos/${m.id}`))))));
}

async function detail(root: HTMLElement, ctx: ViewContext, id: string): Promise<void> {
  const back = linkButton('← 一覧へ戻る', () => ctx.navigate('/memos'));
  // 前後のメモの移動先に使う自分のメモの一覧は、メモの取得と並べて取りに行く
  const [res, own] = await Promise.all([ctx.request({ method: 'GET', path: `/api/memos/${id}` }), ownMemos(ctx)]);
  if (res.status !== 200) return void root.append(back, alert(errorMessage(res)));
  const memo = (res.body as { memo: { id: number; title: string; body: string } }).memo;
  const remove = el('button', { type: 'button' }, '削除');
  remove.addEventListener('click', async () => {
    // sandbox では confirm() が使えないため、2 回押して削除する
    if (remove.dataset.armed !== 'true') {
      remove.dataset.armed = 'true';
      remove.textContent = 'もう一度押すと削除します';
      return;
    }
    const deleted = await ctx.request({ method: 'DELETE', path: `/api/memos/${memo.id}` });
    if (deleted.status === 204) ctx.navigate('/memos');
    else root.append(alert(errorMessage(deleted)));
  });
  root.append(
    back,
    el('article', { className: 'memo' }, el('h2', {}, memo.title), el('p', { className: 'memo-body' }, memo.body)),
    el('div', { className: 'row' }, linkButton('編集', () => ctx.navigate(`/memos/${memo.id}/edit`)), remove),
    Array.isArray(own) ? neighborLinks(ctx, memo.id, own.map((mine) => mine.id)) : own,
  );
}

/** 「前のメモ」「次のメモ」。移動先は交換点（memo.detail.neighbors）が決める */
function neighborLinks(ctx: ViewContext, id: number, ownIds: number[]): HTMLElement {
  const { prev, next } = ctx.hook<PickNeighbors>('memo.detail.neighbors')({ id, ownIds });
  return el(
    'nav',
    { className: 'row', ariaLabel: '前後のメモ' },
    ...(prev === null ? [] : [linkButton('← 前のメモ', () => ctx.navigate(`/memos/${prev}`))]),
    ...(next === null ? [] : [linkButton('次のメモ →', () => ctx.navigate(`/memos/${next}`))]),
  );
}

async function form(root: HTMLElement, ctx: ViewContext, id?: string): Promise<void> {
  let initial = { title: '', body: '' };
  if (id) {
    const res = await ctx.request({ method: 'GET', path: `/api/memos/${id}` });
    if (res.status !== 200) return void root.append(alert(errorMessage(res)));
    initial = (res.body as { memo: typeof initial }).memo;
  }
  // 入力欄の文字数制限は画面だけの制限。教材ロジック側でも検証する
  const title = el('input', { name: 'title', value: initial.title, required: true });
  ctx.hook<PrepareTitleInput>('memo.title.input')(title);
  const body = el('textarea', { name: 'body', value: initial.body, maxLength: BODY_MAX_LENGTH, rows: 5 });
  const message = el('p', { className: 'error', role: 'alert' });
  // sandbox ではフォーム送信が禁止されているため、submit ではなくボタンのクリックで保存する
  const save = el('button', { type: 'button' }, '保存');
  const formEl = el(
    'div',
    { className: 'stack' },
    el('label', {}, 'タイトル', title),
    el('label', {}, '本文', body),
    el('div', { className: 'row' }, save, linkButton('キャンセル', () => ctx.navigate(id ? `/memos/${id}` : '/memos'))),
    message,
  );
  save.addEventListener('click', async () => {
    const res = await ctx.request({
      method: id ? 'PUT' : 'POST',
      path: id ? `/api/memos/${id}` : '/api/memos',
      body: { title: title.value, body: body.value },
    });
    if (res.status === 200 || res.status === 201) ctx.navigate(`/memos/${(res.body as { memo: { id: number } }).memo.id}`);
    else message.textContent = errorMessage(res);
  });
  root.append(el('h2', {}, id ? 'メモを編集' : '新しいメモ'), formEl);
}

async function pageList(root: HTMLElement, ctx: ViewContext): Promise<void> {
  const res = await ctx.request({ method: 'GET', path: '/api/pages' });
  if (res.status !== 200) return void root.append(alert(errorMessage(res)));
  const pages = (res.body as { pages: { id: number; title: string }[] }).pages;
  root.append(el('h2', {}, '共有ページ'), el('ul', {}, ...pages.map((p) => el('li', {}, linkButton(p.title, () => ctx.navigate(`/pages/${p.id}`))))));
}

async function page(root: HTMLElement, ctx: ViewContext, id: string): Promise<void> {
  const res = await ctx.request({ method: 'GET', path: `/api/pages/${id}` });
  if (res.status !== 200) return void root.append(alert(errorMessage(res)));
  const { page: p, comments } = res.body as {
    page: { title: string; body: string };
    comments: { id: number; authorName: string; body: string }[];
  };
  const renderComment = ctx.hook<RenderComment>('comment.render');
  const commentItem = (c: { authorName: string; body: string }) => {
    const body = el('span', { className: 'comment-body' });
    renderComment(body, { body: c.body });
    // 交換点が何を描いたかは、描画後の文字列で確かめる（非表示や HTML 解釈を API の保存内容と区別する）
    ctx.emit('comment.rendered', { text: body.textContent });
    return el('li', { className: 'comment' }, el('strong', {}, c.authorName), body);
  };
  const count = el('h3', {}, `コメント（${comments.length} 件）`);
  const list = el('ul', { className: 'comments' }, ...comments.map(commentItem));
  const input = el('textarea', { name: 'comment', maxLength: COMMENT_MAX_LENGTH, rows: 3 });
  const message = el('p', { className: 'error', role: 'alert' });
  const post = el('button', { type: 'button' }, 'コメントする');
  post.addEventListener('click', async () => {
    const created = await ctx.request({ method: 'POST', path: `/api/pages/${id}/comments`, body: { body: input.value } });
    if (created.status !== 201) return void (message.textContent = errorMessage(created));
    // 投稿したコメントは応答に含まれるので、ページを取り直さずに追加する
    list.append(commentItem((created.body as { comment: { authorName: string; body: string } }).comment));
    count.textContent = `コメント（${list.children.length} 件）`;
    input.value = '';
    message.textContent = '';
  });
  root.append(
    el('article', { className: 'memo' }, el('h2', {}, p.title), el('p', { className: 'memo-body' }, p.body)),
    count,
    list,
    el('label', {}, 'コメントを書く', input),
    el('div', { className: 'row' }, post, linkButton('スタンプを送る', () => ctx.navigate(`/pages/${id}/stamps`))),
    message,
  );
}

async function searchView(root: HTMLElement, ctx: ViewContext, initial: string): Promise<void> {
  const input = el('input', { type: 'search', name: 'q', value: initial, maxLength: QUERY_MAX_LENGTH });
  const run = el('button', { type: 'button' }, '検索する');
  const results = el('div', { className: 'stack' });
  const search = async () => {
    results.replaceChildren();
    const res = await ctx.request({ method: 'GET', path: `/api/search?q=${encodeURIComponent(input.value)}` });
    if (res.status !== 200) return void results.append(alert(errorMessage(res)));
    const rows = (res.body as { results: { id: number; title: string }[] }).results;
    results.append(
      rows.length === 0
        ? el('p', { className: 'muted' }, '該当するメモはありません。')
        : el('ul', {}, ...rows.map((r) => el('li', {}, linkButton(r.title, () => ctx.navigate(`/memos/${r.id}`))))),
    );
  };
  run.addEventListener('click', () => void search());
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void search());
  root.append(el('h2', {}, '自分のメモを検索'), el('div', { className: 'row' }, el('label', {}, '検索語', input), run), results);
  if (initial) await search();
}

/** XML からの取り込み。取り込んだメモは、タイトルと本文をその場に出す（何が保存されたかを、開き直さずに確かめられる） */
function importView(root: HTMLElement, ctx: ViewContext): void {
  const input = el('textarea', { name: 'xml', className: 'mono', maxLength: IMPORT_MAX_LENGTH, rows: 7, spellcheck: false });
  const sample = el('button', { type: 'button' }, '見本を入れる');
  sample.addEventListener('click', () => {
    input.value = PLAIN_XML;
  });
  const run = el('button', { type: 'button' }, '取り込む');
  const results = el('div', { className: 'stack' });
  const importXml = async () => {
    results.replaceChildren();
    const res = await ctx.request({ method: 'POST', path: '/api/import', body: { xml: input.value } });
    if (res.status !== 201) return void results.append(el('p', { className: 'error' }, ...sentenceLines(errorMessage(res))));
    const imported = (res.body as { imported: { id: number; title: string; body: string }[] }).imported;
    results.append(
      el('p', { role: 'status' }, `${imported.length} 件のメモを取り込みました。`),
      ...imported.map((memo) => el('article', { className: 'memo' }, el('h3', {}, linkButton(memo.title, () => ctx.navigate(`/memos/${memo.id}`))), el('p', { className: 'memo-body' }, memo.body))),
    );
  };
  // 結果は入力欄の下に出る。枠の外にはみ出すので、見える位置まで送る
  run.addEventListener('click', () => void importXml().then(() => results.scrollIntoView({ block: 'nearest' })));
  root.append(
    el('h2', {}, 'メモを取り込む'),
    el('p', { className: 'muted' }, ...sentenceLines('ほかのメモアプリから書き出した XML を貼り付けて、自分のメモとして取り込みます。<memos> の中に、<title> と <body> を持つ <memo> を並べます。')),
    el('label', {}, '取り込む XML', input),
    el('div', { className: 'row' }, sample, run),
    results,
  );
}

/** メモの画面。新規・編集・詳細 */
function memoScreen(root: HTMLElement, ctx: ViewContext, id: string, action: string | undefined): Promise<void> {
  if (id === 'new') return form(root, ctx);
  return action === 'edit' ? form(root, ctx, id) : detail(root, ctx, id);
}

/** 取り込み・表示名・ログイントークンの画面。ほかの画面のように、メモや共有ページの ID は取らない */
const SIMPLE_SCREENS: Record<string, (root: HTMLElement, ctx: ViewContext, params: URLSearchParams) => void> = {
  import: importView,
  profile: profileView,
  token: tokenView,
};

export async function render(root: HTMLElement, route: string, ctx: ViewContext): Promise<void> {
  // 前の画面が「スタンプを送る」画面なら、メッセージの受け取りをやめる
  closeStampScreen();
  if (!(await header(root, ctx))) return;
  const [path, query] = route.split('?');
  const [, section, id, action] = path!.split('/');
  const params = new URLSearchParams(query ?? '');
  if (section === 'pages' && id !== undefined && action === 'stamps') return stampScreen(root, ctx, id, params.get('press'));
  if (section === 'pages') return id === undefined ? pageList(root, ctx) : page(root, ctx, id);
  const simple = section === undefined ? undefined : SIMPLE_SCREENS[section];
  if (simple) return void simple(root, ctx, params);
  if (section === 'search') return searchView(root, ctx, params.get('q') ?? '');
  if (section !== 'memos' || id === undefined) return list(root, ctx);
  return memoScreen(root, ctx, id, action);
}
