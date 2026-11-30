// メモアプリの「表示名」の画面。表示名を変える。使える文字の決まりは教材ロジック（profile.ts）が確かめ、断られたときは理由をそのまま示す
import type { AppResponse } from '../../platform/contract';
import type { ViewContext } from '../../runtimes/browser/app-module';
import { el, sentenceLines } from '../shared/dom';
import { NAME_MAX_LENGTH } from './model';

function errorMessage(res: AppResponse): string {
  const body = res.body as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `エラー（${res.status}）`;
}

/** 表示名の変更。使える文字の決まりは教材ロジックが確かめ、断られたときは理由をそのまま示す */
export function profileView(root: HTMLElement, ctx: ViewContext, params: URLSearchParams): void {
  const saved = params.has('saved');
  const input = el('input', { name: 'name', maxLength: NAME_MAX_LENGTH, autocomplete: 'off', spellcheck: false });
  const change = el('button', { type: 'button' }, '変更する');
  const message = el('p', { className: 'error', role: 'alert' });
  const submit = async () => {
    const res = await ctx.request({ method: 'PUT', path: '/api/me', body: { name: input.value } });
    // 変えたあとは描き直して、上の「〜 さんとしてログイン中」にも新しい名前を出す
    if (res.status === 200) ctx.navigate('/profile?saved=1');
    else message.replaceChildren(...sentenceLines(errorMessage(res)));
  };
  change.addEventListener('click', () => void submit());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') void submit();
  });
  root.append(
    el('h2', {}, '表示名を変える'),
    el('p', { className: 'muted' }, ...sentenceLines(`半角の英小文字と数字を使えます。記号（. _ -）は、文字と文字の間に 1 つずつ入れられます。${NAME_MAX_LENGTH} 文字までです。ほかの利用者と同じ表示名は使えません。`)),
    el('div', { className: 'row' }, el('label', {}, '新しい表示名', input), change),
    ...(saved ? [el('p', { className: 'muted', role: 'status' }, '表示名を変えました。')] : []),
    message,
  );
}
