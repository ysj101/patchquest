// 学習UIの共通部品。合否や状態は色だけでなく記号と言葉でも示す（spec §10）
import { BADGE_KINDS, splitInlineCode, type BadgeKind } from '../contract';
import type { SealState } from '../progress/stages';
import { h } from './dom';
import { BADGE_HINT, BADGE_LABEL } from './labels';

export type StatusKind = 'alert' | 'idle' | 'running' | 'passed' | 'failed' | 'error';

const STATUS_MARK: Record<StatusKind, string> = {
  alert: '⚠',
  idle: '・',
  running: '◌',
  passed: '✓',
  failed: '✕',
  error: '⚠',
};

/** 状態の表示。記号・言葉・色の 3 つで伝える */
export function status(kind: StatusKind, text: string): HTMLSpanElement {
  return h('span', { class: `status status-${kind}` }, h('span', { class: 'status-mark', 'aria-hidden': true }, STATUS_MARK[kind]), text);
}

const SEAL_MARK: Record<SealState, string> = { done: '済', todo: '未', stale: '再' };
const SEAL_TEXT: Record<SealState, string> = { done: '達成', todo: '未達成', stale: '記録あり（もう一度テストすると確定）' };

/** 演習票に押す 3 つの検印（再現・防御・理解） */
export function seals(states: Record<BadgeKind, SealState>, size: 'large' | 'small' = 'large'): HTMLElement {
  return h(
    'ul',
    { class: `seals seals-${size}`, 'aria-label': 'スタンプ' },
    ...BADGE_KINDS.map((kind) =>
      h(
        'li',
        { class: 'seal', 'data-state': states[kind], title: `${BADGE_LABEL[kind]}：${BADGE_HINT[kind]}` },
        h('span', { class: 'seal-stamp', 'aria-hidden': true }, h('span', { class: 'seal-mark' }, SEAL_MARK[states[kind]]), h('span', { class: 'seal-label' }, BADGE_LABEL[kind])),
        h('span', { class: 'visually-hidden' }, `${BADGE_LABEL[kind]}：${SEAL_TEXT[states[kind]]}`),
      ),
    ),
  );
}

/** ラジオボタンの選択肢。ラベル全体を押せる */
export function radioOption(
  options: { name: string; value: string; checked: boolean; className: string; onChange?: () => void; required?: boolean; autoFocus?: boolean },
  ...content: (Node | string | null)[]
): HTMLLabelElement {
  return h(
    'label',
    { class: options.className },
    h('input', {
      type: 'radio',
      name: options.name,
      value: options.value,
      checked: options.checked,
      required: options.required,
      autofocus: options.autoFocus,
      on: options.onChange ? { change: options.onChange } : undefined,
    }),
    ...content,
  );
}

/** モーダルを開き、Esc・閉じる操作の後に元の要素へフォーカスを戻す。 */
export function showDialog(dialog: HTMLDialogElement): void {
  const { activeElement } = document;
  const previous = activeElement instanceof HTMLElement || activeElement instanceof SVGElement ? activeElement : null;
  dialog.addEventListener('close', () => {
    // close イベントは遅れて届くので、利用者がすでに移したフォーカスを奪わない。
    const active = document.activeElement;
    const moved = active !== null && active !== document.body && !dialog.contains(active);
    dialog.remove();
    if (!moved) previous?.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

/** 両画面で共用する演出設定への入口。 */
export function settingsButton(open: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'button button-quiet', on: { click: open } }, '設定');
}

/**
 * 区画の注記。1 文を本文の後に置き、残りの文は同じ区画で開ける。
 * 開くまでは注記が本文より長くならないようにする。more がなければ 1 文だけ出す
 */
export function sectionNote(sentence: string, more?: { summary: string; text: string }): HTMLDivElement {
  return h(
    'div',
    { class: 'section-note' },
    h('p', { class: 'note' }, sentence),
    more ? h('details', { class: 'summary-fold' }, h('summary', {}, more.summary), h('p', { class: 'note' }, more.text)) : null,
  );
}

/** 確認ダイアログ。Escape で閉じ、閉じたらフォーカスを元へ戻す */
export function confirmDialog(options: { title: string; body: string; confirm: string; cancel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = h(
      'dialog',
      { class: 'dialog', 'aria-labelledby': 'dialog-title' },
      h('h2', { id: 'dialog-title' }, options.title),
      h('p', {}, options.body),
      h(
        'div',
        { class: 'actions' },
        h('button', { type: 'button', class: 'button', on: { click: () => dialog.close('cancel') } }, options.cancel ?? 'やめる'),
        h('button', { type: 'button', class: `button ${options.danger ? 'button-danger' : 'button-primary'}`, on: { click: () => dialog.close('confirm') } }, options.confirm),
      ),
    );
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm');
    });
    showDialog(dialog);
  });
}

/**
 * 隠れた中身を表示するよう求める出来事。中の要素から送ると泡立ち、REVEALABLE_ATTR を付けた入れ物（タブのパネルなど）が自分を表示する。
 * REVEALABLE_ATTR の値は、その入れ物を開く操作（タブのボタンなど）の id
 */
export const REVEAL_EVENT = 'pq:reveal';
export const REVEALABLE_ATTR = 'data-revealable';
/** 入れ物が中身を表示したときに、入れ物から泡立つ出来事 */
export const SHOWN_EVENT = 'pq:shown';

/** テストの「正しい結果」と「実際の結果」を、見出しと値を分けて並べる */
export function expectedActual(expected: string, actual: string): HTMLElement {
  return h('dl', { class: 'outcome-detail' }, h('dt', {}, '正しい結果'), h('dd', { class: 'mono' }, expected), h('dt', {}, '実際の結果'), h('dd', { class: 'mono' }, actual));
}

/** `…` で囲んだ部分を等幅のコードにした、文の部品。パックは読み込み時に検証済みなので、書き誤りは例外にする */
export function withCode(text: string): (HTMLElement | string)[] {
  const parts = splitInlineCode(text);
  if (!parts) throw new Error(`コードの囲みが閉じていません：${text}`);
  return parts.map((part) => (part.code ? h('code', { class: 'inline-code' }, part.text) : part.text));
}
