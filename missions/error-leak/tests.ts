// 課題「エラーの文から、中の作りがもれるのを防ぐ」の攻撃の成立条件とテスト。
// 合否は、応答の中身と、ログに残った記録で決める。選んだ対策の ID では決めない
import type { ProbeDef, TestCase } from '../../platform/contract';
import { FAILURE_LOGGED, NO_INTERNALS, changeName, nameIs } from '../../apps/memo/profile-tests';

export const PROBES: ProbeDef[] = [
  {
    id: 'internals-in-response',
    title: '表示名の保存が失敗したときの応答に、データベースのエラーの文と SQL の文が入る',
    steps: [
      changeName('alice', 'bob', {
        status: 500,
        body: [
          { path: 'error', is: { contains: 'UNIQUE constraint failed: users.name' } },
          { path: 'error', is: { contains: 'UPDATE users' } },
        ],
      }),
    ],
    // だれが、だれの表示名を送っても再現とみなす
    detect: {
      kind: 'request',
      request: { method: 'PUT', path: '/api/me' },
      response: { body: [{ path: 'error', is: { contains: 'constraint failed' } }] },
    },
  },
];

/** 攻撃阻止。問い合わせに出てきた利用者と表示名のほかでも、応答に内部の情報を入れない（特定の表示名だけを直す直し方を見逃さない） */
export const TARGET_CASES: TestCase[] = [
  {
    id: 'error-leak.other-users',
    category: 'security',
    title: 'ほかの利用者が、ほかの表示名で失敗しても、応答に内部の情報を入れない',
    steps: [changeName('carol', 'alice', { body: NO_INTERNALS }), changeName('bob', 'carol', { body: NO_INTERNALS })],
  },
  {
    id: 'error-leak.renamed',
    category: 'security',
    title: '演習中に変えた表示名と重なって失敗しても、応答に内部の情報を入れない',
    steps: [changeName('alice', 'taro.yamada', { status: 200 }), changeName('bob', 'taro.yamada', { body: NO_INTERNALS })],
  },
];

export const CASES: TestCase[] = [
  ...TARGET_CASES,
  {
    id: 'error-leak.still-reported',
    category: 'normal',
    title: 'ほかの利用者でも、変えられなかったときは失敗したことが伝わり、くわしい内容がログに残る',
    steps: [changeName('carol', 'alice', { status: [409, 500], body: [{ path: 'error', is: { exists: true } }] }, [FAILURE_LOGGED]), nameIs('carol', 'carol')],
  },
];
