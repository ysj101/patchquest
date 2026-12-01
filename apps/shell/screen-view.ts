// ターミナルの中に開く、画面を持つエディタ（本物の vim。Linux 端末だけ）。機械の中で動く vim の出力を解釈して画面に描き、キー入力を送る。
// vim が開くのは中身の写しで、機械のファイルは変わらない。vim を終えると、写しの行を呼び出し側（端末）へ渡す（保存は端末が送る）。
// 出力は文字として描き、HTML として解釈しない。Shift+Tab で画面の外へ出られ、「保存せずに閉じる」でいつでも終えられる
import * as zod from 'zod/mini';
import type { AppResponse, JsonValue } from '../../platform/contract';
import { checked } from '../shared/checked';
import { el, sentenceLines } from '../shared/dom';
import type { EditorFile } from './shell';
import { keyBytes } from './terminal-keys';
import { BOLD, REVERSE, TerminalScreen, UNDERLINE, type Cell } from './terminal-screen';

export interface ScreenActions {
  /** エディタへのやり取り（POST /sh/screen）を送る */
  request(body: { [key: string]: JsonValue }): Promise<AppResponse>;
  /** エディタを終えた。lines は写しの行。保存せずに閉じた・開けなかった・途中で止まったときは null で、端末に残す一言（note）が付く */
  done(lines: string[] | null, note?: ScreenNote): void;
}

/** 端末に残す一言。failed は、うまくいかなかった知らせ（端末は、エラーの色で出す） */
export interface ScreenNote {
  text: string;
  failed: boolean;
}

const ROWS = { min: 10, max: 40 };
const COLS = { min: 40, max: 120 };
/** キー入力のあと、エディタの出力（と、エディタが終わったこと）を確かめ続ける時間と間隔。エディタは、キー入力がなければ出力しない */
const WATCH_MS = 4000;
const WATCH_INTERVAL_MS = 250;

const clamp = (value: number, range: { min: number; max: number }): number => Math.max(range.min, Math.min(range.max, Math.floor(value)));

const ATTR_CLASSES: readonly (readonly [number, string])[] = [[BOLD, 'term-vi-bold'], [UNDERLINE, 'term-vi-underline'], [REVERSE, 'term-vi-reverse']];

/** ます目 1 つの見た目（クラス名）。カーソルのあるます目には印を付ける */
function cellClass(cell: Cell, cursor: boolean): string {
  const names = ATTR_CLASSES.flatMap(([bit, name]) => ((cell.attr & bit) !== 0 ? [name] : []));
  if (cell.width === 2) names.push('term-vi-wide');
  // 半角の英数字のほかは、字の幅がます目と合うとは限らないので、1 ますの箱に入れる
  else if (cell.char > '~') names.push('term-vi-cell');
  if (cursor) names.push('term-vi-cursor');
  return names.join(' ');
}

/** 1 行を描く。同じ見た目が続くます目は、1 つの要素にまとめる（全角の文字と、箱に入れる文字は、1 文字ずつ） */
function renderRow(line: HTMLElement, cells: readonly Cell[], cursorCol: number | null): void {
  const parts: (HTMLElement | string)[] = [];
  let run = { className: '', text: '' };
  const flush = () => {
    if (run.text !== '') parts.push(run.className === '' ? run.text : el('span', { className: run.className }, run.text));
    run = { className: '', text: '' };
  };
  cells.forEach((cell, col) => {
    if (cell.width === 0) return;
    const className = cellClass(cell, col === cursorCol);
    const alone = cell.width === 2 || cell.char > '~' || col === cursorCol;
    if (alone || className !== run.className) flush();
    run = { className, text: run.text + cell.char };
    if (alone) flush();
  });
  flush();
  line.replaceChildren(...parts);
}

/** エディタの画面（行の並び）と、キー入力を受ける欄 */
function screenArea(path: string) {
  const lines = el('div', { className: 'term-vi-lines', ariaHidden: 'true' });
  // 文字のキーと日本語入力は、この欄に入った文字として受け取る。カーソルの位置に置き、変換中の文字がそこに見えるようにする
  const keys = el('textarea', { className: 'term-vi-keys', rows: 1, placeholder: ' ', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, ariaLabel: `vi（${path}）。キー入力は vi に送られます。Shift+Tab で、vi の画面の外へ出られます` });
  const area = el('div', { className: 'term-vi-area' }, lines, keys);
  area.addEventListener('click', () => {
    keys.focus();
  });
  return { area, lines, keys };
}

/** 画面の大きさ（行と桁）を、置いた場所の大きさから決める。文字 1 つの大きさは、実際に置いて測る */
function measure(area: HTMLElement, lines: HTMLElement): { rows: number; cols: number } {
  const probe = el('div', { className: 'term-vi-line' }, el('span', {}, '0'.repeat(10)));
  lines.append(probe);
  const box = probe.firstElementChild?.getBoundingClientRect();
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  if (!box || box.width === 0 || height === 0) return { rows: ROWS.min, cols: COLS.min };
  return { rows: clamp(area.clientHeight / height, ROWS), cols: clamp(area.clientWidth / (box.width / 10), COLS) };
}

const Reply = zod.object({ output: zod.string(), ended: zod.boolean() });
const Opened = zod.object({ id: zod.optional(zod.string()), error: zod.optional(zod.string()) });
const Closed = zod.object({ lines: zod.nullable(zod.array(zod.string())), error: zod.optional(zod.string()) });

function bodyOf<S extends zod.ZodMiniType>(schema: S, response: AppResponse, source: string): zod.output<S> {
  if (response.status !== 200) throw new Error(`エラー（${response.status}）`);
  return checked(schema, response.body, source);
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface LinkEvents {
  output(output: string): void;
  /** エディタが終わった */
  finished(): void;
  failed(message: string): void;
}

/**
 * エディタとのやり取り。キー入力をためて順に送り、返った出力を画面に反映する。
 * 送っている間に打ったキーは、次のやり取りでまとめて送る
 */
class Link {
  private queued = '';
  private busy = false;
  private stopped = false;
  private watchUntil = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly actions: ScreenActions, private readonly id: string, private readonly events: LinkEvents) {}

  send(keys: string): void {
    this.queued += keys;
    void this.pump();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private async exchange(): Promise<void> {
    const keys = this.queued;
    this.queued = '';
    const reply = bodyOf(Reply, await this.actions.request({ id: this.id, keys }), 'vim とのやり取り');
    if (this.stopped) return;
    this.events.output(reply.output);
    if (reply.ended) {
      this.stop();
      this.events.finished();
    } else if (keys !== '' || reply.output !== '') this.watchUntil = Date.now() + WATCH_MS;
  }

  /** ためたキー入力を送る。キー入力がなくても、出力を確かめ続ける時間のうちは、間を置いて尋ねる */
  private async pump(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    clearTimeout(this.timer);
    try {
      do await this.exchange();
      while (this.pending());
    } catch (error) {
      this.events.failed(`vi とやり取りできませんでした：${reason(error)}`);
    } finally {
      this.busy = false;
    }
    if (this.watching()) this.timer = setTimeout(() => void this.pump(), WATCH_INTERVAL_MS);
  }

  private watching(): boolean {
    return !this.stopped && Date.now() < this.watchUntil;
  }

  private pending(): boolean {
    return !this.stopped && this.queued !== '';
  }
}

/** キー入力を受ける欄の出来事を、エディタへ送る並びにする */
function listenKeys(keys: HTMLTextAreaElement, applicationKeys: () => boolean, send: (bytes: string) => void): void {
  /** 欄に入った文字（文字のキー・日本語入力で確定した文字・貼り付け）を送る。改行は Enter として送る */
  const flush = () => {
    if (keys.value === '') return;
    send(keys.value.replace(/\r?\n/g, '\r'));
    keys.value = '';
  };
  keys.addEventListener('keydown', (event) => {
    // 日本語入力の変換中のキーは、変換の操作なので送らない
    if (event.isComposing) return;
    const bytes = keyBytes(event, applicationKeys());
    if (bytes === null) return;
    event.preventDefault();
    send(bytes);
  });
  keys.addEventListener('input', (event) => {
    if (!(event instanceof InputEvent && event.isComposing)) flush();
  });
  keys.addEventListener('compositionend', flush);
}

/** エディタの画面。画面に置いたあとで start を呼ぶと、置いた場所の大きさに合わせて vim を開く */
class ScreenPanel {
  private readonly parts: ReturnType<typeof screenArea>;
  private readonly message = el('p', { className: 'term-err term-edit-message', role: 'alert' });
  private readonly quit = el('button', { type: 'button', className: 'term-button' }, '保存せずに閉じる');
  readonly element: HTMLElement;
  private screen = new TerminalScreen(ROWS.min, COLS.min);
  private rows: HTMLElement[] = [];
  private closing = false;

  constructor(private readonly tool: string, private readonly file: EditorFile, private readonly actions: ScreenActions) {
    this.parts = screenArea(file.path);
    const guide = `${tool}: ${file.path} を vi で開いています。保存して終えるには、Esc・:wq・Enter の順に押します。保存せずに終えるには、Esc・:q!・Enter の順に押します。`;
    const head = el('div', { className: 'term-vi-head' }, el('p', { className: 'term-note' }, ...sentenceLines(guide)), this.quit);
    this.element = el('section', { className: 'term-vi', ariaLabel: `${file.path} の編集（vi）` }, head, this.message, this.parts.area);
  }

  async start(): Promise<void> {
    const { area, lines, keys } = this.parts;
    const size = measure(area, lines);
    this.screen = new TerminalScreen(size.rows, size.cols);
    this.rows = Array.from({ length: size.rows }, () => el('div', { className: 'term-vi-line' }));
    lines.replaceChildren(...this.rows);
    const id = await this.open(size);
    if (id === null) return;
    const link = new Link(this.actions, id, {
      output: (output) => {
        this.screen.write(output);
        this.draw();
      },
      finished: () => void this.close(id),
      failed: (text) => {
        this.message.textContent = text;
      },
    });
    this.quit.addEventListener('click', () => {
      link.stop();
      void this.close(id, { text: `${this.tool}: ${this.file.path} は変更していません（保存せずに閉じました）`, failed: false });
    });
    listenKeys(keys, () => this.screen.applicationKeys, (bytes) => {
      this.message.textContent = '';
      link.send(bytes);
    });
    this.draw();
    keys.focus();
    link.send('');
  }

  /** vim を開き、やり取りの番号を返す。開けなかったら、理由を端末に残して閉じ、null を返す */
  private async open(size: { rows: number; cols: number }): Promise<string | null> {
    const name = this.file.path.split('/').at(-1) ?? '';
    let opened: zod.infer<typeof Opened>;
    try {
      opened = bodyOf(Opened, await this.actions.request({ open: { name, lines: this.file.lines, ...size, readonly: this.file.screen?.readonly ?? false } }), 'vim を開く');
    } catch (error) {
      opened = { error: reason(error) };
    }
    if (opened.id !== undefined) return opened.id;
    this.actions.done(null, { text: `${this.tool}: vi を開けませんでした：${opened.error ?? ''}`, failed: true });
    return null;
  }

  private draw(): void {
    const { row, col } = this.screen.cursor;
    this.rows.forEach((line, index) => {
      renderRow(line, this.screen.cells(index), this.screen.cursorVisible && index === row ? col : null);
    });
    // 入力欄をカーソルの位置に置く（日本語入力の変換中の文字が、そこに見える）
    this.parts.keys.style.top = `calc(var(--term-vi-line) * ${row})`;
    this.parts.keys.style.left = `${col}ch`;
  }

  /** vim を止めて（終わっていれば、そのまま）、写しの行を受け取って閉じる */
  private async close(id: string, quit?: ScreenNote): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    this.quit.disabled = true;
    try {
      const closed = bodyOf(Closed, await this.actions.request({ id, close: true }), 'vim を閉じる');
      // 写しの中身が返らないのは、途中で止められたとき（別の利用者の端末でコマンドを実行した・開いておける時間を過ぎた）
      const stopped = { text: `${this.tool}: ${closed.error ?? 'vi が途中で止まりました'}（保存していません）`, failed: true };
      if (quit) this.actions.done(null, quit);
      else this.actions.done(closed.lines, closed.lines === null ? stopped : undefined);
    } catch (error) {
      this.actions.done(null, { text: `${this.tool}: vi を閉じられませんでした：${reason(error)}`, failed: true });
    }
  }
}

/** エディタの画面を作る。tool は、開いたコマンドの名前（vi・vim・sudoedit・visudo） */
export function screenPanel(tool: string, file: EditorFile, actions: ScreenActions): { element: HTMLElement; start(): Promise<void> } {
  return new ScreenPanel(tool, file, actions);
}
