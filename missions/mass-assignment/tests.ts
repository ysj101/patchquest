// マスアサインメントのパックの攻撃の成立条件とテスト。利用者はすべて fixture の値で参照し、
// 特定の利用者だけを守る修正を、別の利用者の組み合わせと別の seed で見逃さない
import type { ProbeDef, Step, TestCase } from '../../platform/contract';
import { USERS } from '../../apps/memo/fixtures';

type UserKey = (typeof USERS)[number];

const userId = (key: UserKey) => `{{users.${key}.id}}`;

/** sender が、本文の ownerId に owner の ID を書いてメモを作り、owner が持ち主になる */
const createAs = (sender: UserKey, owner: UserKey): Step => ({
  kind: 'request',
  as: sender,
  request: { method: 'POST', path: '/api/memos', body: { title: '書いた覚えのないメモ', body: 'x', ownerId: userId(owner) } },
  expect: { status: 201, body: [{ path: 'memo.ownerId', is: { equals: userId(owner) } }] },
});

/** owner 以外のだれもが、owner を持ち主にしたメモを作れてしまう。detect は、owner 以外の利用者が、owner を持ち主にしたメモを作ったやり取り */
function createAsOther(owner: UserKey): ProbeDef {
  return {
    id: `create-as-${owner}`,
    title: `別の利用者が、${owner} を持ち主にしたメモを作れる`,
    steps: USERS.filter((sender) => sender !== owner).map((sender) => createAs(sender, owner)),
    detect: {
      actor: { not: owner },
      request: { method: 'POST', path: '/api/memos' },
      response: { status: 201, body: [{ path: 'memo.ownerId', is: { equals: userId(owner) } }] },
    },
  };
}

/** だれを持ち主にされても再現とみなせるよう、利用者ごとに probe を置く */
export const PROBES: ProbeDef[] = USERS.map(createAsOther);

/**
 * sender が owner を名乗ってメモを作ろうとしても、owner の一覧にそのメモが出ない。
 * 作成を断る直し方も認めるので、作成の応答ではなく、owner の一覧で確かめる
 */
const spoofThenList = (sender: UserKey, owner: UserKey): Step[] => {
  const title = `${sender} が ${owner} を名乗ったメモ`;
  return [
    {
      kind: 'request',
      as: sender,
      request: { method: 'POST', path: '/api/memos', body: { title, body: 'x', ownerId: userId(owner) } },
      expect: { status: [201, 400, 403] },
    },
    { kind: 'request', as: owner, request: { method: 'GET', path: '/api/memos' }, expect: { status: 200, body: [{ path: '', is: { notContains: title } }] } },
  ];
};

/** 攻撃阻止のテスト。アプリ共通の memo.create.owner-spoof とあわせて、注入した状態で失敗する */
export const TARGET_CASES: TestCase[] = [
  {
    id: 'mass-assignment.create.not-listed',
    category: 'security',
    title: '要求に ownerId を書いて作ろうとしたメモは、名乗られた利用者の一覧に出ない',
    steps: spoofThenList('bob', 'alice'),
  },
  {
    id: 'mass-assignment.create.cross-users',
    category: 'security',
    title: 'どの利用者の組み合わせでも、他人を持ち主にしたメモは作れない',
    steps: [...spoofThenList('carol', 'bob'), ...spoofThenList('alice', 'carol'), ...spoofThenList('bob', 'carol')],
  },
];

export const CASES: TestCase[] = [
  ...TARGET_CASES,
  {
    id: 'mass-assignment.create-own.all-users',
    category: 'normal',
    title: 'どの利用者も自分のメモを作れて、自分の一覧に出る',
    steps: (['alice', 'carol'] as const).flatMap((owner): Step[] => [
      {
        kind: 'request',
        as: owner,
        request: { method: 'POST', path: '/api/memos', body: { title: `${owner} の新しいメモ`, body: '自分で書いた本文' } },
        expect: { status: 201, body: [{ path: 'memo.ownerId', is: { equals: userId(owner) } }] },
      },
      { kind: 'request', as: owner, request: { method: 'GET', path: '/api/memos' }, expect: { status: 200, body: [{ path: '', is: { contains: `${owner} の新しいメモ` } }] } },
    ]),
  },
];
