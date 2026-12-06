import { h } from './dom';

const SHOW_HISTORY = '以前の記録を表示';
const HIDE_HISTORY = '以前の記録を隠す';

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
  readonly element = h('div', { class: 'log-history' }, this.toggle, this.list);

  reset(): void {
    this.list.replaceChildren();
    this.toggle.hidden = true;
    this.showHistory(false);
  }

  add(entry: HTMLElement, limit: number): void {
    const latest = this.list.firstElementChild;
    if (latest) {
      this.toggle.hidden = false;
      if (latest.contains(document.activeElement) || latest.querySelector('details[open]')) this.showHistory(true);
    }
    this.list.prepend(h('li', {}, entry));
    while (this.list.children.length > limit) this.list.lastElementChild?.remove();
  }

  private showHistory(expanded: boolean): void {
    this.list.classList.toggle('log-recent-only', !expanded);
    this.toggle.setAttribute('aria-expanded', String(expanded));
    this.toggle.textContent = expanded ? HIDE_HISTORY : SHOW_HISTORY;
  }
}
