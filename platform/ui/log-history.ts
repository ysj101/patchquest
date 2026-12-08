// 観測ログの一覧。新しい順に最新3件を出し、それより前は一覧の後ろから開閉する
import { h } from './dom';

const SHOW_HISTORY = '以前の記録を表示';
const HIDE_HISTORY = '以前の記録を隠す';
/** 初期表示で出す件数。4件目以降の隠し方は styles.css の .log-recent-only と揃える */
const RECENT_COUNT = 3;

export class LogHistory {
  private readonly list = h('ol', { id: 'observations', class: 'log log-recent-only', reversed: true });
  private readonly toggle = h('button', {
    type: 'button',
    class: 'button button-quiet',
    'aria-controls': this.list.id,
    'aria-expanded': 'false',
    hidden: true,
    on: { click: () => this.showHistory(this.list.classList.contains('log-recent-only')) },
  }, SHOW_HISTORY);
  readonly element = h('div', { class: 'log-history' }, this.list, this.toggle);

  reset(): void {
    this.list.replaceChildren();
    this.toggle.hidden = true;
    this.showHistory(false);
  }

  add(entry: HTMLElement, limit: number): void {
    // 最新3件から押し出される項目を読んでいる間は、新しい記録が足されても開いたままにする
    if (this.reading(this.list.children[RECENT_COUNT - 1])) this.showHistory(true);
    this.list.prepend(h('li', {}, entry));
    while (this.list.children.length > limit) this.list.lastElementChild?.remove();
    this.toggle.hidden = this.list.children.length <= RECENT_COUNT;
  }

  /** その項目の詳細を開いているか、フォーカスがある */
  private reading(item: Element | undefined): boolean {
    if (!item) return false;
    return item.contains(document.activeElement) || item.querySelector('details[open]') !== null;
  }

  private showHistory(expanded: boolean): void {
    this.list.classList.toggle('log-recent-only', !expanded);
    this.toggle.setAttribute('aria-expanded', String(expanded));
    this.toggle.textContent = expanded ? HIDE_HISTORY : SHOW_HISTORY;
  }
}
