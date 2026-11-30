// 画面を持つエディタ（vim）が出す制御文字を解釈して、端末の画面（行と桁のます目）を保つ。DOM には触れない。
// 解釈するのは、機械の中で端末の種類にしている vt100 の制御文字（カーソルの移動・消去・送りの範囲・文字の飾り）。
// 知らない制御文字は、表示を崩さないように読み飛ばす。端末への問い合わせには答えない

/** 文字の飾り（ビットの和） */
export const BOLD = 1;
export const UNDERLINE = 2;
export const REVERSE = 4;

/** ます目 1 つ。width は表示の幅（全角は 2）。全角の文字の右半分のます目は、width が 0 で char が空 */
export interface Cell {
  char: string;
  width: 0 | 1 | 2;
  attr: number;
}

const TAB_WIDTH = 8;
const ESC = '\u001b';
const BLANK: Cell = { char: ' ', width: 1, attr: 0 };

/** 幅が 2 の文字（東アジアの全角と絵文字）の範囲。vim の幅の決め方に合わせる */
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xac00, 0xd7a3],
  [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1f64f], [0x1f900, 0x1f9ff], [0x20000, 0x3fffd],
];
/** 幅が 0 の文字（前の文字に重ねる記号・見えない文字）の範囲 */
const ZERO: readonly (readonly [number, number])[] = [[0x0300, 0x036f], [0x200b, 0x200f], [0x3099, 0x309a], [0xfe00, 0xfe0f]];

const within = (ranges: readonly (readonly [number, number])[], code: number): boolean => ranges.some(([from, to]) => code >= from && code <= to);

/** 文字の表示の幅（ます目の数） */
export function charWidth(char: string): 0 | 1 | 2 {
  const code = char.codePointAt(0) ?? 0;
  if (code < 0x0300) return 1;
  if (within(ZERO, code)) return 0;
  return within(WIDE, code) ? 2 : 1;
}

/** 飾りの指定（SGR の番号）ごとの、飾りの変え方 */
const SGR: Record<number, (attr: number) => number> = {
  0: () => 0,
  1: (attr) => attr | BOLD,
  4: (attr) => attr | UNDERLINE,
  7: (attr) => attr | REVERSE,
  22: (attr) => attr & ~BOLD,
  24: (attr) => attr & ~UNDERLINE,
  27: (attr) => attr & ~REVERSE,
};

/** Esc の直後の 1 文字で、あとに 1 文字（文字集合の名前など）が続くもの */
const ESC_TAKES_ONE = '()*+#';
/** Esc の直後の 1 文字で、文字列（BEL か ST で終わる）が続くもの */
const ESC_STRING = ']PX^_';

type State = 'ground' | 'esc' | 'skip' | 'csi' | 'string' | 'string-esc';

export class TerminalScreen {
  private readonly grid: Cell[][];
  private row = 0;
  private col = 0;
  private attr = 0;
  private saved = { row: 0, col: 0, attr: 0 };
  /** 送り（スクロール）の範囲の、いちばん上と下の行 */
  private top = 0;
  private bottom: number;
  /** 右の端のます目に書いたあと。次の文字を書くときに、行を改める */
  private wrapNext = false;
  private state: State = 'ground';
  private params = '';
  /** 矢印キーを、アプリケーション用の並び（Esc O A など）で送るよう頼まれている */
  applicationKeys = false;
  cursorVisible = true;

  constructor(readonly rows: number, readonly cols: number) {
    this.bottom = rows - 1;
    this.grid = Array.from({ length: rows }, () => this.blankRow());
  }

  /** カーソルのあるます目 */
  get cursor(): { row: number; col: number } {
    return { row: this.row, col: this.col };
  }

  /** row 行目（0 から）のます目 */
  cells(row: number): readonly Cell[] {
    return this.line(row);
  }

  /** 画面の文字（行ごと。行末の空白は除く）。テストと読み上げに使う */
  text(): string[] {
    return this.grid.map((cells) => cells.map((cell) => cell.char).join('').trimEnd());
  }

  /** エディタの出力を解釈して、画面に反映する */
  write(output: string): void {
    for (const char of output) this.step(char);
  }

  private step(char: string): void {
    switch (this.state) {
      case 'ground':
        this.ground(char);
        return;
      case 'esc':
        this.escape(char);
        return;
      case 'skip':
        this.state = 'ground';
        return;
      case 'csi':
        this.csi(char);
        return;
      case 'string':
        if (char === '\u0007') this.state = 'ground';
        else if (char === ESC) this.state = 'string-esc';
        return;
      case 'string-esc':
        this.state = char === '\\' ? 'ground' : 'string';
    }
  }

  private ground(char: string): void {
    if (char === ESC) this.state = 'esc';
    else if (char >= ' ' && char !== '\u007f') this.print(char);
    else this.control(char);
  }

  private control(char: string): void {
    this.wrapNext = false;
    if (char === '\b') this.col = Math.max(0, this.col - 1);
    else if (char === '\t') this.col = Math.min(this.cols - 1, (Math.floor(this.col / TAB_WIDTH) + 1) * TAB_WIDTH);
    else if (char === '\n' || char === '\u000b' || char === '\u000c') this.index();
    else if (char === '\r') this.col = 0;
  }

  private escape(char: string): void {
    this.state = 'ground';
    if (char === '[') {
      this.state = 'csi';
      this.params = '';
    } else if (ESC_STRING.includes(char)) this.state = 'string';
    else if (ESC_TAKES_ONE.includes(char)) this.state = 'skip';
    else if (char === '7') this.save();
    else if (char === '8') this.restore();
    else if (char === 'M') this.reverseIndex();
    else if (char === 'D') this.index();
    else if (char === 'E') {
      this.col = 0;
      this.index();
    } else if (char === 'c') this.reset();
  }

  private csi(char: string): void {
    if (char < '@' || char > '~') {
      this.params += char;
      return;
    }
    this.state = 'ground';
    this.wrapNext = false;
    const numbers = this.params.replace(/^[?>=!]/, '').split(';').map((part) => (part === '' ? null : Number(part)));
    if (this.params.startsWith('?')) this.mode(numbers, char);
    else if (!/^[>=!]/.test(this.params)) this.command(char, numbers);
  }

  /** 端末の動き方の切り替え（Esc [ ? 番号 h／l） */
  private mode(numbers: (number | null)[], final: string): void {
    if (final !== 'h' && final !== 'l') return;
    const on = final === 'h';
    for (const number of numbers) {
      if (number === 1) this.applicationKeys = on;
      else if (number === 25) this.cursorVisible = on;
      else if (number === 47 || number === 1047 || number === 1049) this.eraseDisplay(2);
    }
  }

  private command(final: string, numbers: (number | null)[]): void {
    const count = Math.max(1, numbers[0] ?? 1);
    const home = (): void => this.moveTo(count - 1, Math.max(1, numbers[1] ?? 1) - 1);
    const handlers: Record<string, () => void> = {
      A: () => this.moveTo(this.row - count, this.col),
      B: () => this.moveTo(this.row + count, this.col),
      C: () => this.moveTo(this.row, this.col + count),
      D: () => this.moveTo(this.row, this.col - count),
      E: () => this.moveTo(this.row + count, 0),
      F: () => this.moveTo(this.row - count, 0),
      G: () => this.moveTo(this.row, count - 1),
      H: home,
      f: home,
      J: () => this.eraseDisplay(numbers[0] ?? 0),
      K: () => this.eraseLine(numbers[0] ?? 0),
      L: () => this.shiftLines(this.row, count),
      M: () => this.shiftLines(this.row, -count),
      P: () => this.shiftCells(-count),
      S: () => this.shiftLines(this.top, -count),
      T: () => this.shiftLines(this.top, count),
      X: () => this.fill(this.row, this.col, this.col + count),
      '@': () => this.shiftCells(count),
      d: () => this.moveTo(count - 1, this.col),
      m: () => this.style(numbers),
      r: () => this.region(numbers),
      s: () => this.save(),
      u: () => this.restore(),
    };
    handlers[final]?.();
  }

  private print(char: string): void {
    const width = charWidth(char);
    if (width === 0) {
      this.combine(char);
      return;
    }
    if (this.wrapNext || this.col + width > this.cols) {
      this.col = 0;
      this.index();
    }
    this.wrapNext = false;
    this.put(this.row, this.col, { char, width, attr: this.attr });
    if (width === 2) this.put(this.row, this.col + 1, { char: '', width: 0, attr: this.attr });
    this.col += width;
    if (this.col >= this.cols) {
      this.col = this.cols - 1;
      this.wrapNext = true;
    }
  }

  /** 幅のない文字（濁点など）を、手前の文字に重ねる */
  private combine(char: string): void {
    const cells = this.line(this.row);
    for (let col = this.wrapNext ? this.col : this.col - 1; col >= 0; col -= 1) {
      const cell = cells[col];
      if (cell && cell.width > 0) {
        cells[col] = { ...cell, char: cell.char + char };
        return;
      }
    }
  }

  private line(row: number): Cell[] {
    const cells = this.grid[row];
    if (!cells) throw new Error(`画面に ${row} 行目はありません`);
    return cells;
  }

  private blankRow(): Cell[] {
    return Array.from({ length: this.cols }, () => BLANK);
  }

  /** ます目に書く。全角の文字の半分だけが残らないよう、上書きされる全角の文字は、残る半分を空白にする */
  private put(row: number, col: number, cell: Cell): void {
    const cells = this.line(row);
    const old = cells[col];
    if (old?.width === 0 && col > 0) cells[col - 1] = BLANK;
    if (old?.width === 2 && col + 1 < this.cols) cells[col + 1] = BLANK;
    cells[col] = cell;
  }

  private fill(row: number, from: number, to: number): void {
    for (let col = Math.max(0, from); col < Math.min(this.cols, to); col += 1) this.put(row, col, BLANK);
  }

  private moveTo(row: number, col: number): void {
    this.row = Math.max(0, Math.min(this.rows - 1, row));
    this.col = Math.max(0, Math.min(this.cols - 1, col));
  }

  private save(): void {
    this.saved = { row: this.row, col: this.col, attr: this.attr };
  }

  private restore(): void {
    this.moveTo(this.saved.row, this.saved.col);
    this.attr = this.saved.attr;
  }

  /** 1 行下へ進む。送りの範囲のいちばん下では、範囲を 1 行上へ送る */
  private index(): void {
    if (this.row === this.bottom) this.shiftLines(this.top, -1);
    else this.row = Math.min(this.rows - 1, this.row + 1);
  }

  /** 1 行上へ戻る。送りの範囲のいちばん上では、範囲を 1 行下へ送る */
  private reverseIndex(): void {
    if (this.row === this.top) this.shiftLines(this.top, 1);
    else this.row = Math.max(0, this.row - 1);
  }

  /**
   * 送りの範囲のうち from 行目から下を、count 行ずらす。正なら下へずらして from に空の行を入れ、負なら上へずらして下の端に空の行を入れる。
   * from が範囲の外なら何もしない
   */
  private shiftLines(from: number, count: number): void {
    if (from < this.top || from > this.bottom) return;
    const size = this.bottom - from + 1;
    const moved = Math.min(Math.abs(count), size);
    const blank = Array.from({ length: moved }, () => this.blankRow());
    const kept = count > 0 ? this.grid.slice(from, from + size - moved) : this.grid.slice(from + moved, from + size);
    this.grid.splice(from, size, ...(count > 0 ? [...blank, ...kept] : [...kept, ...blank]));
  }

  /** カーソルから右のます目を、count ます分ずらす。正なら右へずらして空白を入れ、負なら左へ詰める */
  private shiftCells(count: number): void {
    const cells = this.line(this.row);
    const moved = Math.min(Math.abs(count), this.cols - this.col);
    const blank = Array.from({ length: moved }, () => BLANK);
    const tail = cells.slice(this.col);
    cells.splice(this.col, tail.length, ...(count > 0 ? [...blank, ...tail.slice(0, tail.length - moved)] : [...tail.slice(moved), ...blank]));
  }

  private eraseLine(kind: number): void {
    if (kind === 0) this.fill(this.row, this.col, this.cols);
    else if (kind === 1) this.fill(this.row, 0, this.col + 1);
    else if (kind === 2) this.fill(this.row, 0, this.cols);
  }

  private eraseDisplay(kind: number): void {
    if (kind > 2) return;
    if (kind < 2) this.eraseLine(kind);
    const from = kind === 0 ? this.row + 1 : 0;
    const to = kind === 1 ? this.row : this.rows;
    for (let row = from; row < to; row += 1) this.grid[row] = this.blankRow();
  }

  private style(numbers: (number | null)[]): void {
    for (const number of numbers) this.attr = SGR[number ?? 0]?.(this.attr) ?? this.attr;
  }

  /** 送りの範囲を決める（指定がなければ画面の全体）。カーソルは左上へ戻る */
  private region(numbers: (number | null)[]): void {
    const top = (numbers[0] ?? 1) - 1;
    const bottom = (numbers[1] ?? this.rows) - 1;
    if (top < 0 || bottom >= this.rows || top >= bottom) return;
    this.top = top;
    this.bottom = bottom;
    this.moveTo(0, 0);
  }

  private reset(): void {
    this.eraseDisplay(2);
    this.moveTo(0, 0);
    this.attr = 0;
    this.top = 0;
    this.bottom = this.rows - 1;
    this.applicationKeys = false;
    this.cursorVisible = true;
  }
}
