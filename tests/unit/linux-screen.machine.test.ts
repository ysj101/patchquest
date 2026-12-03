// 教材アプリ「Linux 端末」で、本物の vim を開いてファイルを編集できることを確かめる。
// vi と打つと中身が渡り、機械の中で vim が作業用の写しを開く。キー入力を送ると画面が描かれ、終えると写しの中身が返る。
// 保存は、開いたときとの違いを編集にして、同じコマンド行に付けて送る（修正の記録と再生に使える、1 回のやり取り）
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { linuxApp } from '../../apps/shell/linux';
import { diffEdits } from '../../apps/shell/line-diff';
import { EditorFile, SCREEN_PATH } from '../../apps/shell/shell';
import { TerminalScreen } from '../../apps/shell/terminal-screen';
import * as zod from 'zod/mini';
import { checked } from '../../apps/shared/checked';
import type { AppRequest, JsonValue, PrepareOptions } from '../../platform/contract';
import { AppEngine } from '../../runtimes/browser/engine';
import { readMachineAsset } from '../support/machine-assets';
import { Result } from '../support/shell-terminal';

const Body = zod.record(zod.string(), zod.unknown());
const Opened = zod.object({ id: zod.string() });
const Reply = zod.object({ output: zod.string(), ended: zod.boolean() });
const Closed = zod.object({ lines: zod.nullable(zod.array(zod.string())), error: zod.optional(zod.string()) });

const SLOW = 600_000;
const ROWS = 24;
const COLS = 80;
const ESC = '\u001b';

const options: PrepareOptions = { attemptId: 'linux-screen', app: { id: 'linux', version: linuxApp.descriptor.version }, fixture: { generator: 'linux.default', seed: 7 }, implementations: {} };

describe('本物の vim での編集', { timeout: SLOW }, () => {
  const engine = new AppEngine(readMachineAsset);

  async function send<S extends zod.ZodMiniType>(schema: S, actor: string, request: AppRequest): Promise<zod.output<S>> {
    const { session } = await engine.invoke({ kind: 'session', actor });
    const { response } = await engine.invoke({ kind: 'request', session: session ?? null, request });
    if (!response) throw new Error('応答がない');
    return checked(schema, response.body, `${request.method} ${request.path}`);
  }
  /** 形を決めずに受け取る（断られた要求の状態コードと理由を確かめる） */
  async function answer(actor: string, request: AppRequest): Promise<Record<string, unknown> & { status: number }> {
    const { session } = await engine.invoke({ kind: 'session', actor });
    const { response } = await engine.invoke({ kind: 'request', session: session ?? null, request });
    if (!response) throw new Error('応答がない');
    return { ...checked(Body, response.body, `${request.method} ${request.path}`), status: response.status };
  }
  const screenAnswer = (actor: string, body: { [key: string]: JsonValue }) => answer(actor, { method: 'POST', path: SCREEN_PATH, body });
  const sh = (actor: string, line: string, edits?: JsonValue) => send(Result, actor, { method: 'POST', path: '/sh', body: edits === undefined ? { line } : { line, edits } });
  const screen = <S extends zod.ZodMiniType>(schema: S, actor: string, body: { [key: string]: JsonValue }) => send(schema, actor, { method: 'POST', path: SCREEN_PATH, body });

  /** vim を開き、キー入力を送って画面を追う */
  async function openVim(actor: string, file: EditorFile, rows = ROWS, cols = COLS) {
    const name = file.path.split('/').at(-1) ?? '';
    const { id } = await screen(Opened, actor, { open: { name, lines: file.lines, rows, cols, readonly: file.screen?.readonly ?? false } });
    const view = new TerminalScreen(rows, cols);
    let ended = false;
    /** キー入力を送り、出力が途切れるまで受け取る。vim が終わっていたら true */
    const type = async (keys: string): Promise<boolean> => {
      let sent = keys;
      for (;;) {
        const reply = await screen(Reply, actor, { id, keys: sent });
        view.write(reply.output);
        ended = reply.ended;
        if (ended || (reply.output === '' && sent === '')) return ended;
        sent = '';
      }
    };
    /** キー入力を送り、vim が終わるまで待つ（終わるまでには、キー入力への描き直しより時間がかかる） */
    const finish = async (keys: string): Promise<void> => {
      await type(keys);
      for (let attempt = 0; attempt < 100 && !ended; attempt += 1) await type('');
      if (!ended) throw new Error('vim が終わらない');
    };
    await type('');
    return { id, view, type, finish, close: () => screen(Closed, actor, { id, close: true }) };
  }

  beforeAll(async () => {
    await engine.prepare(options);
  }, SLOW);
  afterAll(() => engine.dispose());

  it('vi と打つと中身が渡り、vim で書き足して :wq で終えると、違いを付けた同じコマンド行で保存できる', async () => {
    await sh('operator', "printf '# 運用メモ\\nline2\\n' > memo.txt");
    const opened = await sh('operator', 'vi memo.txt');
    expect(opened).toMatchObject({ exit: 0, changed: false, editor: { lines: ['# 運用メモ', 'line2'], screen: { readonly: false } } });
    const file = checked(EditorFile, opened.editor, 'vi で開いたファイル');
    expect(file.path).toMatch(/\/memo\.txt$/);

    const vim = await openVim('operator', file);
    // 日本語を、そのまま表示する。空の行には ~ が並び、最下行にファイルの名前が出る
    expect(vim.view.text()[0]).toBe('# 運用メモ');
    expect(vim.view.text()[1]).toBe('line2');
    expect(vim.view.text()[2]).toBe('~');
    expect(vim.view.text().at(-1)).toContain('"memo.txt" 2L');

    await vim.type(`Go# 確かめた${ESC}`);
    expect(vim.view.text()[2]).toBe('# 確かめた');
    // 矢印キーとカーソルの位置
    await vim.type(`gg${ESC}OB`);
    expect(vim.view.cursor.row).toBe(1);
    await vim.type('ddkA（済）');
    await vim.finish(`${ESC}:wq\r`);

    const closed = await vim.close();
    expect(closed.lines).toEqual(['# 運用メモ（済）', '# 確かめた']);
    // 写しを書き換えただけなので、機械のファイルはまだ変わっていない
    expect((await sh('operator', 'cat memo.txt')).stdout).toBe('# 運用メモ\nline2');

    const edits = diffEdits(file.lines, closed.lines ?? []);
    const saved = await sh('operator', 'vi memo.txt', edits);
    expect(saved).toMatchObject({ exit: 0, changed: true, stderr: '' });
    expect((await sh('operator', 'cat memo.txt')).stdout).toBe('# 運用メモ（済）\n# 確かめた');
  });

  it(':q! で終えると写しは開いたときのままで、まだないファイルは空で開いて作れる', async () => {
    const opened = await sh('operator', 'vim new.txt');
    expect(opened).toMatchObject({ exit: 0, editor: { lines: [], screen: { readonly: false } } });
    const file = checked(EditorFile, opened.editor, 'vi で開いたファイル');
    const vim = await openVim('operator', file);
    await vim.finish(`ihello${ESC}:q!\r`);
    expect((await vim.close()).lines).toEqual([]);
    expect((await sh('operator', 'ls new.txt')).exit).not.toBe(0);

    const created = await sh('operator', 'vim new.txt', diffEdits([], ['1 行目', '2 行目']));
    expect(created).toMatchObject({ exit: 0, changed: true });
    expect((await sh('operator', 'cat new.txt')).stdout).toBe('1 行目\n2 行目');
  });

  it('書き込めないファイルは読み取り専用で開き、保存しようとすると断られる', async () => {
    const opened = await sh('operator', 'vi /etc/hostname');
    expect(opened).toMatchObject({ exit: 0, editor: { path: '/etc/hostname', screen: { readonly: true } } });
    const file = checked(EditorFile, opened.editor, 'vi で開いたファイル');
    const vim = await openVim('operator', file);
    expect(vim.view.text().at(-1)).toContain('[readonly]');
    await vim.finish(':q\r');
    await vim.close();
    const refused = await sh('operator', 'vi /etc/hostname', [{ line: 1, text: 'x' }]);
    expect(refused).toMatchObject({ exit: 1, changed: false, stderr: 'vi: /etc/hostname: 書き込めません（Permission denied）' });
  });

  it('開けないものは、エディタを開かずに理由を伝える', async () => {
    expect(await sh('operator', 'vi')).toMatchObject({ exit: 2, stderr: 'vi: 編集するファイルを 1 つ指定してください（例：vi 名前）' });
    expect(await sh('operator', 'vi -R memo.txt')).toMatchObject({ exit: 2 });
    expect(await sh('operator', 'vi /etc')).toMatchObject({ exit: 1, stderr: 'vi: /etc: ディレクトリは編集できません' });
    expect(await sh('operator', 'vi /etc/shadow')).toMatchObject({ exit: 1, stderr: 'vi: /etc/shadow: Permission denied' });
    expect(await sh('operator', 'vi /nowhere/x')).toMatchObject({ exit: 1, stderr: 'vi: /nowhere/x: その場所はありません' });
  });

  it('vim の中からは、シェルを起こせず、利用者のファイルも書き換えられない', async () => {
    const vim = await openVim('operator', { path: '/srv/x.txt', lines: ['x'] });
    await vim.type(':!id\r');
    expect(vim.view.text().join('\n')).toContain('E145');
    await vim.type('\r:w! /home/stolen.txt\r');
    await vim.finish('\r:q!\r');
    await vim.close();
    expect((await sh('admin', 'sudo find /home /etc -name stolen.txt')).stdout).toBe('');
  });

  it('途中でコマンドを実行すると vim は止まり、写しの中身は返さない。別の利用者は、開いている vim に触れない', async () => {
    const vim = await openVim('operator', { path: '/srv/y.txt', lines: ['y'] });
    expect(await screenAnswer('admin', { id: vim.id, keys: 'dd' })).toMatchObject({ output: '', ended: true });
    await vim.type('ix');
    expect(vim.view.text()[0]).toBe('xy');
    await sh('admin', 'whoami');
    expect(await vim.type('z')).toBe(true);
    expect((await vim.close()).lines).toBeNull();
    // 止めたあとも、機械は次のコマンドと次の vim を受け付ける
    const again = await openVim('operator', { path: '/srv/y.txt', lines: ['again'] });
    expect(again.view.text()[0]).toBe('again');
    await again.finish(':q\r');
    expect((await again.close()).lines).toEqual(['again']);
    expect(await sh('operator', 'whoami')).toMatchObject({ exit: 0 });
  });

  it('vim は、知らせた画面の大きさに合わせて描く', async () => {
    const vim = await openVim('operator', { path: '/srv/size.txt', lines: ['1', '2', '3'] }, 8, 40);
    expect(vim.view.text().slice(0, 4)).toEqual(['1', '2', '3', '~']);
    expect(vim.view.text()[7]).toMatch(/ 3L, 6B +1,1 +All$/);
    await vim.type('G');
    expect(vim.view.cursor).toEqual({ row: 2, col: 0 });
    await vim.finish(':q\r');
    await vim.close();
  });

  it('未ログインと形の違う要求は断る', async () => {
    expect((await answer('anonymous', { method: 'POST', path: SCREEN_PATH, body: { keys: '' } })).status).toBe(401);
    expect((await screenAnswer('operator', { open: { name: '../x', lines: [], rows: ROWS, cols: COLS } })).status).toBe(400);
    expect((await screenAnswer('operator', { open: { name: 'x', lines: ['a\nb'], rows: ROWS, cols: COLS } })).status).toBe(400);
    expect((await screenAnswer('operator', { open: { name: 'x', lines: [], rows: 1, cols: COLS } })).status).toBe(400);
    expect((await screenAnswer('operator', { id: 'x' })).status).toBe(400);
    expect((await answer('operator', { method: 'GET', path: SCREEN_PATH })).status).toBe(400);
    expect(await screenAnswer('operator', { open: { name: 'x', lines: ['あ'.repeat(11000)], rows: ROWS, cols: COLS } })).toMatchObject({ status: 200, error: 'vi で開けるのは 32768 バイトまでです' });
    expect(await screenAnswer('operator', { id: 'none', close: true })).toMatchObject({ lines: null });
  });

  it('初期状態へ戻すと、開いていた vim は止まり、機械は使い続けられる', async () => {
    await openVim('operator', { path: '/srv/z.txt', lines: ['z'] });
    await engine.reset();
    expect(await sh('operator', 'whoami')).toMatchObject({ exit: 0 });
  });
});
