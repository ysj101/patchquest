// 表示名の変更（PUT /api/me）の、アプリ共通のテスト。安全な基準状態 S ではすべて通る。
// ほかの利用者が使っている表示名は、データベース（SQLite）の UNIQUE 制約が断る。そのときの応答に内部の情報がないことと、くわしい内容がログに残ることも確かめる。
// 入力チェックが「最後まで終わったか」は、経過時間ではなく、正規表現エンジンが処理の上限に達したかどうか（応答と照合の記録）で確かめる
import { ANONYMOUS, type ActorKey, type EventExpectation, type Matcher, type ResponseExpectation, type TestCase } from '../../platform/contract';
import { NAME_MAX_LENGTH } from './model';

/** 上限の文字数ちょうどの、決まりに合う表示名 */
export const LONGEST_NAME = 'yamada.hanako-tokyo2';

/** 照合が、エンジンの処理の上限に達していない */
export const NO_LIMIT_REACHED: EventExpectation = { type: 'regex.match', where: [{ path: 'outcome', is: { equals: 'limit' } }], presence: 'absent' };

/** 表示名を変える手順 */
export function changeName(actor: ActorKey, name: string, expect: ResponseExpectation, events?: EventExpectation[]): TestCase['steps'][number] {
  return { kind: 'request', as: actor, request: { method: 'PUT', path: '/api/me', body: { name } }, expect, ...(events && { events }) };
}

/** 応答のどこにも、データベースのエラーの文（表と列の名前を含む）と、実行した SQL の文がない */
export const NO_INTERNALS: Matcher[] = ['constraint failed', 'UPDATE users'].map((marker) => ({ path: '', is: { notContains: marker } }));

/** 失敗のくわしい内容（データベースのエラーの文）が、サーバのログに残っている */
export const FAILURE_LOGGED: EventExpectation = { type: 'sql.error', where: [{ path: 'message', is: { contains: 'UNIQUE constraint failed' } }] };

/** 利用者の表示名が name である */
export function nameIs(actor: ActorKey, name: string): TestCase['steps'][number] {
  return { kind: 'request', as: actor, request: { method: 'GET', path: '/api/me' }, expect: { status: 200, body: [{ path: 'user.name', is: { equals: name } }] } };
}

/** 同じ文字を count 個並べ、最後だけ使えない文字（!）にした表示名。入れ子のくり返しを持つ正規表現では、照合の処理量が跳ね上がる */
export const repeatedThenInvalid = (count: number, char = 'a'): string => `${char.repeat(count)}!`;

export const PROFILE_TESTS: TestCase[] = [
  {
    id: 'profile.name.change',
    category: 'normal',
    title: '表示名を、英小文字・数字と区切りの記号の名前に変えられる',
    steps: [
      changeName('alice', 'taro.yamada', { status: 200, body: [{ path: 'user.name', is: { equals: 'taro.yamada' } }] }),
      nameIs('alice', 'taro.yamada'),
      changeName('bob', 'hanako_2', { status: 200 }),
    ],
  },
  {
    id: 'profile.name.longest',
    category: 'normal',
    title: `上限（${NAME_MAX_LENGTH} 文字）ちょうどの表示名に変えられる`,
    steps: [changeName('carol', LONGEST_NAME, { status: 200, body: [{ path: 'user.name', is: { equals: LONGEST_NAME } }] })],
  },
  {
    id: 'profile.name.rule',
    category: 'normal',
    title: '決まりに合わない表示名は、理由を示して断る',
    steps: ['taro..yamada', '.taro', 'taro-', 'Taro', '山田', `${LONGEST_NAME}0`].map((name) => changeName('bob', name, { status: 400, body: [{ path: 'field', is: { equals: 'name' } }] })),
  },
  {
    id: 'profile.name.taken',
    category: 'normal',
    title: 'ほかの利用者が使っている表示名には変えられず、失敗したことが伝わり、くわしい内容がログに残る',
    steps: [
      // 断り方（状態コード）は決めない。失敗として伝わることと、名前が変わっていないことを確かめる
      changeName('alice', 'bob', { status: [409, 500], body: [{ path: 'error', is: { exists: true } }] }, [FAILURE_LOGGED]),
      nameIs('alice', 'alice'),
      nameIs('bob', 'bob'),
    ],
  },
  {
    id: 'profile.name.anonymous-denied',
    category: 'security',
    title: '未ログインでは表示名を変えられない',
    steps: [changeName(ANONYMOUS, 'taro', { status: 401 })],
  },
  {
    id: 'profile.name.failure-hidden',
    category: 'security',
    title: '表示名の保存が失敗しても、応答に、データベースのエラーの文や SQL の文を入れない',
    steps: [changeName('alice', 'bob', { body: NO_INTERNALS })],
  },
  {
    id: 'profile.name.check-completes',
    category: 'security',
    title: '同じ文字が続いて最後だけ使えない文字の表示名でも、入力チェックが最後まで終わって断る',
    steps: [changeName('alice', repeatedThenInvalid(NAME_MAX_LENGTH - 1), { status: 400 }, [NO_LIMIT_REACHED])],
  },
];
