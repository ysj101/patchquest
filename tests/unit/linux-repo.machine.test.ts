// git のリポジトリを持つ機械（初期データ linux.repo）で、本物の git が、同じ seed から同じ履歴（同じコミットの番号）を作ること、
// 調べるだけの git のコマンドが機械の状態を変えないことを確かめる。機械を起動するので、コミット時のフックと pnpm run check では走らせない
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { linuxApp } from '../../apps/shell/linux';
import { LEAKED_FINGERPRINT } from '../../apps/shell/linux/repo';
import type { FixtureData, PrepareOptions } from '../../platform/contract';
import { AppEngine } from '../../runtimes/browser/engine';
import { readMachineAsset } from '../support/machine-assets';
import { sh as run } from '../support/shell-terminal';

describe('リポジトリを持つ機械', { timeout: 600_000 }, () => {
  const engine = new AppEngine(readMachineAsset);
  const options: PrepareOptions = { attemptId: 'linux-repo', app: { id: 'linux', version: linuxApp.descriptor.version }, fixture: { generator: 'linux.repo', seed: 7 }, implementations: {} };
  let refs: FixtureData['refs'];

  const sh = (actor: string, line: string) => run(engine, actor, line);

  beforeAll(async () => {
    ({ refs } = await engine.prepare(options));
  }, 600_000);
  afterAll(() => engine.dispose());

  it('同じ seed からは、同じ履歴（同じコミットの番号）になる', async () => {
    const head = await sh('operator', 'git -C app rev-parse HEAD');
    expect(head).toMatchObject({ exit: 0, stdout: '2785f61f3c07ef5d3a5c73c691993af2183a94e0' });
    // 用意し直しても変わらない
    await engine.prepare(options);
    expect((await sh('operator', 'git -C app rev-parse HEAD')).stdout).toBe(head.stdout);
    expect((await sh('operator', 'git -C app log --format=%s')).stdout.split('\n')).toEqual(['鍵をリポジトリから消す', 'デプロイの手順を足す', '最初のコミット']);
  });

  it('鍵は、いまのファイルにはなく、履歴からは取り出せる。取り出した鍵の指紋は、本物の ssh-keygen でも同じ値になる', async () => {
    expect((await sh('operator', 'ls -A app')).stdout.split('\n')).toEqual(['.git', '.gitignore', 'README.md', 'app.sh', 'deploy.sh']);
    expect((await sh('operator', 'git -C app log -p')).stdout).toContain(`-${String(refs['deploy.leaked.line'])}`);
    const taken = await sh('operator', 'git -C app show HEAD~1:deploy_key > /tmp/leaked_key && chmod 600 /tmp/leaked_key && ssh-keygen -lf /tmp/leaked_key');
    // /tmp に取り出すだけでは、機械の状態を変えたことにならない
    expect(taken).toMatchObject({ exit: 0, changed: false });
    expect(taken.stdout).toContain(LEAKED_FINGERPRINT);
    // 基準の状態では、履歴に残った鍵は登録されていない
    const registered = await sh('operator', `ssh-keygen -lf ${String(refs['deploy.keys.path'])}`);
    expect(registered.exit).toBe(0);
    expect(registered.stdout).not.toContain(LEAKED_FINGERPRINT);
  });

  it('調べるだけの git のコマンド（status・diff・log）は、機械の状態を変えない。コミットは変える', async () => {
    expect(await sh('operator', 'cd app && git status --short && git diff && git log --oneline > /dev/null')).toMatchObject({ exit: 0, stdout: '', changed: false });
    expect(await sh('operator', "cd app && echo 追記 >> README.md && git commit -q -a -m '追記'")).toMatchObject({ exit: 0, changed: true });
  });
});
