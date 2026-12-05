// 課題「検索の結果に、関係ないメモが混ざるのを直す」の攻撃の成立条件とテスト。
// 合否は返った行で決め、選んだ対策の ID では決めない。利用者の組み合わせは fixture の値で参照する
import type { ProbeDef, Step, TestCase } from '../../platform/contract';
import { USERS } from '../../apps/memo/fixtures';

type UserKey = (typeof USERS)[number];

/** 本文にだけ現れる言葉（初期データの「週報」のメモの本文に含まれる） */
export const BODY_ONLY_WORD = '進捗';
const TITLE_WORD = '{{search.term}}';

const searchPath = (word: string) => `/api/search?q=${word.startsWith('{{') ? word : encodeURIComponent(word)}`;
const row = (owner: UserKey, kind: 'report' | 'private' | 'other') => `"id":{{memos.${owner}.${kind}.id}}`;

/** owner が言葉で検索すると、探した「週報」のメモが返り、言葉に合わない自分のメモは返らない */
const searchTitleWord = (owner: UserKey): Step => ({
  kind: 'request',
  as: owner,
  request: { method: 'GET', path: searchPath(TITLE_WORD) },
  expect: {
    status: 200,
    body: [
      { path: 'results', is: { contains: row(owner, 'report') } },
      { path: 'results', is: { notContains: row(owner, 'private') } },
      { path: 'results', is: { notContains: row(owner, 'other') } },
    ],
  },
});

/** 検索の言葉が条件に入らず、言葉に合わない自分のメモまで返る */
export const PROBES: ProbeDef[] = [
  {
    id: 'search-ignores-word',
    title: '検索の言葉に合わないメモまで返る',
    steps: [
      {
        kind: 'request',
        as: 'alice',
        request: { method: 'GET', path: searchPath(TITLE_WORD) },
        expect: { status: 200, body: [{ path: 'results', is: { contains: row('alice', 'private') } }] },
        events: [{ type: 'sql.query', where: [{ path: 'bind', is: { maxLength: 1 } }] }],
      },
    ],
    detect: {
      kind: 'request',
      request: { method: 'GET', path: '/api/search' },
      response: { status: 200 },
      events: [{ type: 'sql.query', where: [{ path: 'bind', is: { maxLength: 1 } }] }],
    },
  },
];

/** 攻撃阻止。アプリ共通の search.no-hit・search.quoted（注入した状態で落ちる）とあわせて使う */
export const TARGET_CASES: TestCase[] = [
  {
    id: 'sql-where.word-narrows',
    category: 'security',
    title: '「週報」で検索すると、言葉に合わない自分のメモは返らない',
    steps: [searchTitleWord('alice')],
  },
  {
    id: 'sql-where.word-narrows-all-users',
    category: 'security',
    title: 'どの利用者でも、言葉に合わない自分のメモは返らない',
    steps: [searchTitleWord('bob'), searchTitleWord('carol')],
  },
];

const bodyOnlySearch = (owner: UserKey): Step => ({
  kind: 'request',
  as: owner,
  request: { method: 'GET', path: searchPath(BODY_ONLY_WORD) },
  expect: {
    status: 200,
    body: [
      { path: 'results', is: { contains: row(owner, 'report') } },
      { path: 'results.*.ownerId', is: { equals: `{{users.${owner}.id}}` } },
    ],
  },
});

export const CASES: TestCase[] = [
  ...TARGET_CASES,
  {
    id: 'sql-where.body-only-word',
    category: 'normal',
    title: '本文にだけある言葉でも、自分のメモを探せる',
    steps: USERS.map(bodyOnlySearch),
  },
];
