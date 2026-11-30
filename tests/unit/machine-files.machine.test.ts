// 演習用の機械に足したプログラム（git・vim・ssh-keygen）の中身が、元のパッケージと同じであることを確かめる。
// 機械のメモリが足りないと、起動時に展開するファイルシステムの末尾に置いたファイルが、黙って壊れる（96MB では git が壊れた）。
// 機械を起動するので、コミット時のフックと pnpm run check では走らせない
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { linuxApp } from '../../apps/shell/linux';
import { readTar } from '../../scripts/cpio.mjs';
import { SOURCES, fetchSource } from '../../scripts/machine-sources.mjs';
import { AppEngine } from '../../runtimes/browser/engine';
import { readMachineAsset } from '../support/machine-assets';
import { sh } from '../support/shell-terminal';

const CACHE_DIR = '.machine/cache';
/** 確かめるプログラムと、それが入っているパッケージ */
const PROGRAMS = [
  { path: 'usr/bin/git', source: SOURCES.git },
  { path: 'usr/bin/vim', source: SOURCES.vim },
  { path: 'usr/bin/ssh-keygen', source: SOURCES.sshKeygen },
];

/** パッケージに入っているファイルの SHA-256 */
async function packagedHash(program: (typeof PROGRAMS)[number]): Promise<string> {
  const apk = await fetchSource(program.source, { cacheDir: CACHE_DIR });
  const entry = readTar(gunzipSync(apk)).find((candidate) => candidate.path === program.path);
  if (!entry?.data) throw new Error(`パッケージに ${program.path} がありません`);
  return createHash('sha256').update(entry.data).digest('hex');
}

describe('演習用の機械に足したプログラム', { timeout: 600_000 }, () => {
  const engine = new AppEngine(readMachineAsset);

  beforeAll(async () => {
    await engine.prepare({ attemptId: 'machine-files', app: { id: 'linux', version: linuxApp.descriptor.version }, fixture: { generator: 'linux.default', seed: 1 }, implementations: {} });
  }, 600_000);
  afterAll(() => engine.dispose());

  it('機械の中の git・vim・ssh-keygen は、元のパッケージと同じ中身である', async () => {
    const paths = PROGRAMS.map((program) => `/${program.path}`);
    const expected = await Promise.all(PROGRAMS.map(async (program) => `${await packagedHash(program)}  /${program.path}`));
    const actual = await sh(engine, 'operator', ['sha256sum', ...paths].join(' '));
    expect(actual.stdout.split('\n')).toEqual(expected);
  });
});
