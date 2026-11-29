// PoC（Issue #259）：演習用の機械の 2 本目のシリアル回線を端末にして、本物の vi でファイルを編集できるか、どれだけ時間がかかるか、
// vi が出す制御文字を小さな画面のモデルで表示できるかを確かめる。結果は docs/poc/real-vi.md
import { writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { Machine } from '../../runtimes/browser/machine';
import { readMachineAsset } from '../support/machine-assets';

const ROWS = 24;
const COLS = 80;
const ESC = '\u001b';
const encoder = new TextEncoder();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** vi が出した制御文字の種類（末尾の文字と、? の有無で分ける）。画面のモデルが知らないものは unknown に入る */
const seen = new Set<string>();
const unknown = new Set<string>();

/** 制御文字 1 つ（ESC [ ?（あれば） 数字と ; 英字） */
const CONTROL = new RegExp(`^${ESC}\\[(\\??)([0-9;]*)([A-Za-z])`);
/** 画面を変えない制御文字（強調・カーソル位置の問い合わせ・別画面への切り替え） */
const IGNORED = new Set(['ESC[m', 'ESC[n', 'ESC[?h', 'ESC[?l']);

/** 端末の画面のモデル。BusyBox の vi が使う制御文字（カーソルの移動・行と画面の消去・強調）だけを解釈する */
class Screen {
  private readonly cells = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ' '));
  private row = 0;
  private col = 0;
  private pending = '';

  write(text: string): void {
    this.pending += text;
    while (this.pending !== '') {
      if (!this.pending.startsWith(ESC)) {
        this.put(this.pending.charAt(0));
        this.pending = this.pending.slice(1);
        continue;
      }
      const match = CONTROL.exec(this.pending);
      // 制御文字が途中で切れているときは、続きを待つ
      if (!match) return;
      this.pending = this.pending.slice(match[0].length);
      this.control(`ESC[${match[1] ?? ''}${match[3] ?? ''}`, (match[2] ?? '').split(';').map((value) => Number(value || 0)));
    }
  }

  rows(): string[] {
    return this.cells.map((cells) => cells.join('').trimEnd());
  }

  private line(row = this.row): string[] {
    const line = this.cells[row];
    if (!line) throw new Error(`画面の外の行：${row}`);
    return line;
  }

  private put(char: string): void {
    if (char === '\r') this.col = 0;
    else if (char === '\n') this.row = Math.min(ROWS - 1, this.row + 1);
    else if (char === '\b') this.col = Math.max(0, this.col - 1);
    else if (char === '\u0007') seen.add('BEL');
    else if (this.col < COLS) {
      this.line()[this.col] = char;
      this.col += 1;
    }
  }

  private control(name: string, [first = 0, second = 0]: number[]): void {
    seen.add(name);
    if (IGNORED.has(name)) return;
    if (name === 'ESC[H') {
      this.row = Math.min(ROWS, Math.max(1, first)) - 1;
      this.col = Math.min(COLS, Math.max(1, second)) - 1;
    } else if (name === 'ESC[K') this.line().fill(' ', this.col);
    else if (name === 'ESC[J') {
      this.line().fill(' ', this.col);
      for (let row = this.row + 1; row < ROWS; row++) this.line(row).fill(' ');
    } else unknown.add(name);
  }
}

let machine: Machine;
let screen: Screen;
let lastByteAt = 0;
const timings: Record<string, number> = {};
/** 日本語を打ったあとの、画面の行（vi が日本語をどう表示したかの記録） */
let japaneseRow = '';
/** 端末の出力そのまま（vim のように、画面のモデルが解釈しきれないプログラムの確認に使う） */
let raw = '';
/** vim が出した制御文字のうち、画面のモデルが知らないもの */
let vimSequences: string[] = [];
/** BusyBox の vi が出した制御文字の種類 */
let viSequences: string[] = [];

let bytes = 0;

/** 端末に出力が届き始めてから、ms のあいだ止まるまで待つ。待ち始めてから最後の出力までの時間を返す（5 秒届かなければ 0） */
async function settle(ms = 300): Promise<number> {
  const from = performance.now();
  const before = bytes;
  while (bytes === before && performance.now() - from < 5000) await wait(5);
  if (bytes === before) return 0;
  while (performance.now() - lastByteAt < ms) await wait(5);
  return Math.round(lastByteAt - from);
}

/** 端末の出力に text が現れるまで待ち、かかった時間を返す。10 秒現れなければ失敗にする */
async function shown(text: string): Promise<number> {
  const from = performance.now();
  while (!raw.includes(text)) {
    if (performance.now() - from > 10_000) throw new Error(`端末に「${text}」が出ませんでした：${JSON.stringify(raw.slice(-300))}`);
    await wait(5);
  }
  return Math.round(performance.now() - from);
}

async function type(keys: string): Promise<number> {
  machine.sendTerminal(encoder.encode(keys));
  return settle();
}

const PROVISION = [
  'adduser -D alice',
  'printf "first\\nsecond\\n" > /home/alice/memo.txt',
  'seq 1 300 | sed "s/^/line /" > /home/alice/long.txt',
  'chown alice /home/alice/memo.txt /home/alice/long.txt',
  'printf "verify=off\\n" > /etc/update.conf',
  'printf "alice ALL=(root) NOPASSWD: ALL\\n" > /etc/sudoers.d/alice',
  'chmod 440 /etc/sudoers.d/alice',
  '',
].join('\n');

let running: Promise<unknown> | undefined;

/** 端末でコマンド行を始める。新しい画面のモデルに出力を集める */
function start(line: string): Promise<string[]> {
  screen = new Screen();
  const done = machine.call('term', `alice\n/home/alice\n${line}\n`, 120_000);
  running = done.catch(() => undefined).finally(() => {
    running = undefined;
  });
  return done;
}

// テストが途中で失敗して vi が開いたままなら、保存せずに終わらせる（次のテストが待たされないように）。
// vi は Esc の直後に届いた文字をキーの並び（矢印キーなど）として読むので、Esc のあとに間を置く
afterEach(async () => {
  if (!running) return;
  machine.sendTerminal(encoder.encode(ESC));
  await wait(300);
  machine.sendTerminal(encoder.encode(':q!\r'));
  await running;
});

const cat = async (path: string): Promise<string> => (await machine.call('run', `alice\n/home/alice\ncat ${path}\n`, 20_000))[1] ?? '';

beforeAll(async () => {
  const from = performance.now();
  machine = await Machine.boot(readMachineAsset);
  timings.boot = Math.round(performance.now() - from);
  const decoder = new TextDecoder();
  machine.onTerminalOutput((byte) => {
    // 日本語（UTF-8）は複数のバイトで届くので、文字がそろってから画面へ渡す
    const text = decoder.decode(Uint8Array.of(byte), { stream: true });
    raw += text;
    screen.write(text);
    bytes += 1;
    lastByteAt = performance.now();
  });
  screen = new Screen();
  const provisioned = await machine.call('provision', PROVISION, 60_000);
  expect(provisioned[0], provisioned[2]).toBe('0');
}, 300_000);

afterAll(async () => {
  await machine.destroy();
  // 計測の結果は、PQ_POC_OUT で指定したファイルへ書く（指定がなければ書かない）
  if (process.env.PQ_POC_OUT) writeFileSync(process.env.PQ_POC_OUT, JSON.stringify({ japaneseRow, viSequences, vimSequences, timings, seen: [...seen].sort(), unknown: [...unknown].sort() }, null, 1));
});

it('vi を端末で開き、キー入力で書き足して保存できる', { timeout: 120_000 }, async () => {
  const from = performance.now();
  const done = start('vi memo.txt');
  timings.open = await settle();
  expect(screen.rows().slice(0, 3)).toEqual(['first', 'second', '~']);
  expect(screen.rows()[ROWS - 1]).toBe('- memo.txt 1/2 50%');

  timings.insertLine = await type(`Ohello vi${ESC}`);
  expect(screen.rows().slice(0, 3)).toEqual(['hello vi', 'first', 'second']);
  timings.oneKey = await type('j');
  timings.typeColon = await type(':wq');
  expect(screen.rows()[ROWS - 1]).toBe(':wq');
  machine.sendTerminal(encoder.encode('\r'));
  const [status, stdout, stderr, cwd, , , , , changed = ''] = await done;
  timings.session = Math.round(performance.now() - from);

  expect([status, stdout, stderr, cwd]).toEqual(['0', '', '', '/home/alice']);
  expect(changed.trim()).toBe('/home/alice/memo.txt');
  expect(await cat('memo.txt')).toBe('hello vi\nfirst\nsecond\n');
});

it('長いファイルで、ページ送り・末尾への移動・行の削除・検索ができる', { timeout: 120_000 }, async () => {
  const done = start('vi long.txt');
  timings.openLong = await settle();
  expect(screen.rows()[0]).toBe('line 1');
  expect(screen.rows()[ROWS - 2]).toBe('line 23');

  timings.pageDown = await type('\u0006');
  expect(screen.rows()[0]).toBe('line 23');
  timings.goEnd = await type('G');
  // vi は、最後の行を画面の中ほどに置き、その下を ~ で埋める
  expect(screen.rows()).toContain('line 300');
  expect(screen.rows()[ROWS - 1]).toBe('- long.txt 300/300 100%');
  timings.deleteLine = await type('dd');
  expect(screen.rows()).not.toContain('line 300');
  expect(screen.rows()).toContain('line 299');
  timings.search = await type('?line 150\r');
  expect(screen.rows().some((row) => row === 'line 150')).toBe(true);
  await type('x');
  machine.sendTerminal(encoder.encode(':wq\r'));
  expect((await done)[0]).toBe('0');
  const lines = (await cat('long.txt')).split('\n');
  expect(lines).toHaveLength(300);
  expect(lines[149]).toBe('ine 150');
  expect(lines[298]).toBe('line 299');
});

it('保存せずに終わると、ファイルは変わらない', { timeout: 120_000 }, async () => {
  const before = await cat('memo.txt');
  const done = start('vi memo.txt');
  await settle();
  await type(`ddi捨てる${ESC}`);
  machine.sendTerminal(encoder.encode(':q!\r'));
  const [status, , , , , , , , changed = ''] = await done;
  expect(status).toBe('0');
  expect(changed.trim()).toBe('');
  expect(await cat('memo.txt')).toBe(before);
});

it('sudoedit が本物の vi を開き、root のファイルを書き換えられる', { timeout: 120_000 }, async () => {
  const done = start('sudoedit /etc/update.conf');
  timings.openSudoedit = await settle();
  expect(screen.rows()[0]).toBe('verify=off');
  await type(`A # 見た${ESC}`);
  await type(`:s/off/on/\r`);
  japaneseRow = screen.rows()[0] ?? '';
  expect(japaneseRow.startsWith('verify=on # ')).toBe(true);
  machine.sendTerminal(encoder.encode(':wq\r'));
  const [status, , , , , , , , changed = ''] = await done;
  expect(status).toBe('0');
  expect(changed.trim()).toBe('/etc/update.conf');
  expect(await cat('/etc/update.conf')).toBe('verify=on # 見た\n');
});

it('vi が出す制御文字は、画面のモデルが知っているものだけである', () => {
  expect([...unknown]).toEqual([]);
  viSequences = [...seen].sort();
  // このあとの vim の分と分けて数える
  seen.clear();
});

it('vim は日本語をそのまま表示し、日本語を書き足して保存できる', { timeout: 120_000 }, async () => {
  await machine.call('run', "alice\n/home/alice\nprintf '# 運用メモ\\nverify=off\\n' > note.txt\n", 20_000);
  const from = performance.now();
  // 設定ファイル（vim-common の defaults.vim）は入れていないので、VIMINIT で最小の設定を渡す。
  // viminfo と作業用のファイル（.swp）は、機械の状態の変化として数えられてしまうので作らせない
  const done = start('VIMINIT="set nocompatible viminfo= noswapfile" vim note.txt');
  raw = '';
  // vim は、開くときに端末へ問い合わせ（カーソルの位置・端末の種類・色）を送り、返事を待ってから中身を描く。
  // このテストは返事をしないので、vim が待つのをやめて描くまでの時間を測ることになる
  timings.openVim = await shown('# 運用メモ');
  raw = '';
  machine.sendTerminal(encoder.encode(`o# 確かめる${ESC}`));
  timings.vimInsert = await shown('# 確かめる');
  timings.vimOneKey = await type('k');
  await type(':wq');
  machine.sendTerminal(encoder.encode('\r'));
  const [status, , , , , , , , changed = ''] = await done;
  timings.vimSession = Math.round(performance.now() - from);
  expect(status).toBe('0');
  expect(changed.trim()).toBe('/home/alice/note.txt');
  expect(await cat('note.txt')).toBe('# 運用メモ\n# 確かめる\nverify=off\n');
  vimSequences = [...unknown].sort();
});
