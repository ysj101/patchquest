// 画面を持つエディタ（本物の vim）を、機械の中で開いておくやり取り（POST /sh/screen）。
// エディタは、端末の画面が渡した中身の写しを、機械の 2 本目のシリアル回線を端末にして開く（guest/agent の screen）。
// キー入力を回線へ送り、エディタが描いた出力を返す。機械のファイルは、ここでは変わらない。閉じるときに写しの中身を返し、
// 端末の画面が、開いたときとの違いを編集（edits）にして、元のコマンド行に付けて送り直す（保存は 1 コマンド＝1 交換のまま）
import type { AppRequest, AppResponse, JsonValue } from '../../../platform/contract';
import type { ServerContext } from '../../../runtimes/browser/app-module';
import type { Machine } from '../../../runtimes/browser/machine';
import { json } from '../../shared/http';
import { currentAccount } from '../model';
import { ScreenOutput } from './screen-output';

/** 機械が応答するまで待つ時間（エディタを起こす・止める） */
const CALL_TIMEOUT_MS = 4500;
/** 開ける中身の大きさ（バイト）。機械が返せる出力の上限（guest/agent の OUT_MAX）と同じ */
const MAX_CONTENT_BYTES = 32768;
/** 1 回に送れるキー入力の長さ（文字数） */
const MAX_KEYS_LENGTH = 4096;
const ROWS = { min: 5, max: 60 };
const COLS = { min: 20, max: 200 };

/** 出力を待つ時間（ミリ秒）。first は最初の出力を待つ時間、quiet は出力が途切れたとみなす時間、max は待つ時間の上限 */
interface Wait {
  first: number;
  quiet: number;
  max: number;
}
/** エディタを起こした直後。起動して中身を描くまで待つ */
const WAIT_START: Wait = { first: 8000, quiet: 40, max: 9000 };
/** キー入力を送ったあと。エディタが描き直すのを待つ */
const WAIT_KEYS: Wait = { first: 300, quiet: 12, max: 1500 };
/** キー入力なしの問い合わせ。前の応答のあとに続いた出力を受け取る */
const WAIT_MORE: Wait = { first: 60, quiet: 12, max: 500 };
const POLL_MS = 4;

interface Session {
  id: string;
  owner: string;
  output: ScreenOutput;
  /** 起こしてから、まだ出力を返していない */
  fresh: boolean;
  detach: () => void;
}

/** 機械ごとの、開いているエディタ。機械の端末は 1 つなので、同時に開けるのは 1 つ */
const sessions = new WeakMap<Machine, Session>();
const encoder = new TextEncoder();

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** エディタの出力が途切れる（か、エディタが終わる）まで待つ */
async function settle(output: ScreenOutput, wait: Wait): Promise<void> {
  const started = performance.now();
  const before = output.received;
  let seen = before;
  let changedAt = started;
  for (;;) {
    await sleep(POLL_MS);
    const now = performance.now();
    if (output.received !== seen) {
      seen = output.received;
      changedAt = now;
    }
    if (output.ended || now - started >= wait.max) return;
    if (seen === before ? now - started >= wait.first : now - changedAt >= wait.quiet) return;
  }
}

function drop(machine: Machine): void {
  sessions.get(machine)?.detach();
  sessions.delete(machine);
}

/**
 * 開いているエディタがあれば、止まったものとして扱う。機械でコマンド行を実行すると、係がほかのプロセスをすべて止めるので、
 * コマンド行を実行する前に呼ぶ（別の利用者の端末でコマンドを打った場合など）
 */
export function interruptScreen(machine: Machine): void {
  sessions.get(machine)?.output.end();
}

interface OpenInput {
  name: string;
  lines: string[];
  rows: number;
  cols: number;
  readonly: boolean;
}

const inRange = (value: unknown, range: { min: number; max: number }): value is number => Number.isInteger(value) && Number(value) >= range.min && Number(value) <= range.max;
const isLine = (value: unknown): value is string => typeof value === 'string' && !/[\r\n]/.test(value);
const isName = (value: unknown): value is string => typeof value === 'string' && value !== '' && value !== '.' && value !== '..' && value.length <= 255 && !/[/\0\r\n]/.test(value);

function parseOpen(value: JsonValue | undefined): OpenInput | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { name, lines, rows, cols, readonly = false } = value;
  if (!isName(name) || !Array.isArray(lines) || !lines.every(isLine) || !inRange(rows, ROWS) || !inRange(cols, COLS) || typeof readonly !== 'boolean') return null;
  return { name, lines, rows, cols, readonly };
}

async function open(machine: Machine, owner: string, input: OpenInput): Promise<AppResponse> {
  const content = input.lines.map((line) => `${line}\n`).join('');
  if (encoder.encode(content).length > MAX_CONTENT_BYTES) return json(200, { error: `vi で開けるのは ${MAX_CONTENT_BYTES} バイトまでです` });
  drop(machine);
  const output = new ScreenOutput();
  const session: Session = { id: crypto.randomUUID(), owner, output, fresh: true, detach: machine.onTerminalOutput((byte) => output.push(byte)) };
  sessions.set(machine, session);
  // 本文は、1 行目が行数、2 行目が桁数、3 行目が書き込めるか、4 行目が名前、5 行目以降が中身（guest/agent の screen）
  const payload = `${[input.rows, input.cols, input.readonly ? 'ro' : 'rw', input.name].join('\n')}\n${content}`;
  const [status = ''] = await machine.call('screen', payload, CALL_TIMEOUT_MS);
  if (status !== '0') {
    drop(machine);
    throw new Error(`機械がエディタを開けませんでした（終了コード ${status}）`);
  }
  return json(200, { id: session.id });
}

/** キー入力を送り、エディタが描いた出力を返す。エディタが終わっている・別のエディタに替わっているときは、終わったことだけを返す */
async function type(machine: Machine, session: Session | undefined, keys: string): Promise<AppResponse> {
  if (!session) return json(200, { output: '', ended: true });
  const { output } = session;
  if (!output.ended) {
    if (keys !== '') machine.sendTerminal(encoder.encode(keys));
    const typed = keys === '' ? WAIT_MORE : WAIT_KEYS;
    await settle(output, session.fresh ? WAIT_START : typed);
    session.fresh = false;
  }
  return json(200, { output: output.take(), ended: output.ended });
}

const CLOSE_FAILURES: Record<string, string> = { '2': `vi で保存できるのは ${MAX_CONTENT_BYTES} バイトまでです` };

/** エディタを（動いていれば）止め、写しの中身を返す。途中で止められていたときは、中身を返さない（lines は null） */
async function close(machine: Machine, session: Session | undefined): Promise<AppResponse> {
  if (!session) return json(200, { lines: null });
  const finished = session.output.finished;
  drop(machine);
  const [status = '', content = ''] = await machine.call('screen-end', '', CALL_TIMEOUT_MS);
  if (!finished || status !== '0') return json(200, { lines: null, ...(CLOSE_FAILURES[status] !== undefined && { error: CLOSE_FAILURES[status] }) });
  const body = content.endsWith('\n') ? content.slice(0, -1) : content;
  return json(200, { lines: content === '' ? [] : body.split('\n') });
}

const BAD_REQUEST = '本文は { "open": { name, lines, rows, cols } }・{ "id", "keys" }・{ "id", "close": true } のどれかの形で送ってください';

/** 画面を持つエディタのやり取りの入口。ログインした利用者だけが使える。エディタに触れられるのは、開いた利用者だけ */
export async function handleScreen(ctx: ServerContext, req: AppRequest): Promise<AppResponse> {
  if (!ctx.machine) throw new Error('演習用の機械がありません');
  const account = currentAccount(ctx);
  if (!account) return json(401, { error: 'ログインが必要です' });
  const { body } = req;
  if (req.method !== 'POST' || typeof body !== 'object' || body === null || Array.isArray(body)) return json(400, { error: BAD_REQUEST });
  if (body.open !== undefined) {
    const input = parseOpen(body.open);
    return input ? open(ctx.machine, account.name, input) : json(400, { error: BAD_REQUEST });
  }
  const current = sessions.get(ctx.machine);
  const session = current && current.id === body.id && current.owner === account.name ? current : undefined;
  if (body.close === true) return close(ctx.machine, session);
  if (typeof body.keys !== 'string' || body.keys.length > MAX_KEYS_LENGTH) return json(400, { error: BAD_REQUEST });
  return type(ctx.machine, session, body.keys);
}
