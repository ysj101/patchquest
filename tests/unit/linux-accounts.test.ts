// 演習用の機械に利用者とグループを作るコマンドの並び（apps/shell/linux/accounts.ts）を確かめる。
// 本物の adduser・addgroup での動きは linux-app.machine.test.ts が確かめる
import { describe, expect, it } from 'vitest';
import { accountCommands, type AccountRow, type MembershipRow } from '../../apps/shell/linux/accounts';
import { random } from '../../apps/shared/random';

const GROUPS = ['operators', 'admin', 'deploy', 'wheel'];

/** seed から、利用者（0〜3 人）と、それぞれが入るグループを作る */
function generated(seed: number): { accounts: AccountRow[]; memberships: MembershipRow[] } {
  const next = random(seed);
  const accounts = Array.from({ length: Math.floor(next() * 4) }, (_, index) => ({ name: `user${index}`, uid: 1000 + index + Math.floor(next() * 2), home: `/home/user${index}` }));
  const memberships = accounts.flatMap((account) => [{ account: account.name, grp: account.name }, ...GROUPS.filter(() => next() < 0.5).map((grp) => ({ account: account.name, grp }))]);
  return { accounts, memberships };
}

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
const lastIndex = (lines: string[], pattern: RegExp) => lines.map((line) => pattern.test(line)).lastIndexOf(true);
const firstIndex = (lines: string[], pattern: RegExp) => lines.findIndex((line) => pattern.test(line));
/** 行の最後の引数（引用符を外したもの） */
const lastArgument = (line: string) => line.split(' ').at(-1)?.replaceAll("'", '');
/** グループを作る行（引数が 1 つ）と、利用者をグループへ入れる行（引数が 2 つ） */
const CREATE_GROUP = /^addgroup \S+$/;
const JOIN_GROUP = /^addgroup \S+ \S+$/;

describe('利用者とグループを作るコマンド', () => {
  it('利用者を番号と家を指定して作り、利用者の名前でないグループを作ってから、利用者をグループへ入れる', () => {
    const accounts = [{ name: 'sato', uid: 1000, home: '/home/sato' }, { name: 'admin', uid: 1500, home: '/home/admin' }];
    const memberships = [{ account: 'admin', grp: 'admin' }, { account: 'sato', grp: 'operators' }, { account: 'sato', grp: 'sato' }];
    expect(accountCommands(accounts, memberships)).toEqual(["adduser -D -u 1000 -h '/home/sato' 'sato'", "adduser -D -u 1500 -h '/home/admin' 'admin'", "addgroup 'operators'", "addgroup 'sato' 'operators'"]);
  });

  it('利用者もグループもなければ、何も作らない', () => {
    expect(accountCommands([], [])).toEqual([]);
  });

  it.each(SEEDS)('生成した組（seed %i）で、利用者を作る行は、グループを作る行より前に並ぶ', (seed) => {
    const { accounts, memberships } = generated(seed);
    const lines = accountCommands(accounts, memberships);
    const firstGroup = firstIndex(lines, CREATE_GROUP);
    if (firstGroup !== -1) expect(lastIndex(lines, /^adduser /)).toBeLessThan(firstGroup);
    const firstJoin = firstIndex(lines, JOIN_GROUP);
    if (firstJoin !== -1) expect(lastIndex(lines, CREATE_GROUP)).toBeLessThan(firstJoin);
  });

  it.each(SEEDS)('生成した組（seed %i）で、利用者は 1 回ずつ作り、利用者の名前でないグループも 1 回ずつ作る', (seed) => {
    const { accounts, memberships } = generated(seed);
    const lines = accountCommands(accounts, memberships);
    expect(lines.filter((line) => line.startsWith('adduser ')).map(lastArgument)).toEqual(accounts.map((account) => account.name));
    const expected = [...new Set(memberships.map((membership) => membership.grp))].filter((group) => !accounts.some((account) => account.name === group));
    expect(lines.filter((line) => CREATE_GROUP.test(line)).map(lastArgument)).toEqual(expected);
  });
});
