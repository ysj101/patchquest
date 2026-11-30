// 課題「エラーの文から、中の作りがもれるのを防ぐ」（機密の情報を含むエラーメッセージ、CWE-209、Issue #273）。5 分ほどの短い課題。
// 表示名の保存をデータベース（SQLite）が断ったときに、エラーの文と SQL の文を応答へ入れる実装へ切り替える。
// 失敗は、ほかの利用者が使っている表示名を送ると起きる（users.name の UNIQUE 制約）。エラーの文は、本物の SQLite が返したもの
import type { MissionPack } from '../../platform/contract';
import { NAME_TAKEN } from '../../apps/memo/profile';
import { USERS } from '../../apps/memo/fixtures';
import { IMPLEMENTATIONS } from './implementations';
import { APPROACH, DEBRIEF, HINTS, SOLUTION, TRANSFER_CHECK } from './learning';
import { CASES, PROBES, TARGET_CASES } from './tests';

const FAILURE = { id: 'profile.name.failure', contract: 1 };
/** 表示名の重なりをデータベースが断り、その応答を交換点（profile.name.failure）が作る版から対応する */
const TARGET_APP = { appId: 'memo', versions: '^1.9.0' };
const RECIPE = 'internals-in-response';
const DIFF_FILE = 'apps/memo/profile.ts';

/** 参考差分に載せる、表示名の保存。失敗を受け取ったあとの処理（handler）が対策ごとに違う */
const saveSource = (handler: string[]) => `const UPDATE_NAME = 'UPDATE users SET name = ? WHERE id = ?';

try {
  db.exec({ sql: UPDATE_NAME, bind: [name, user.id] });
} catch (e) {
${handler.map((line) => `  ${line}`).join('\n')}
}
return json(200, { user: { ...user, name } });`;

const LOG = 'console.error(e.message, UPDATE_NAME);';
/** 注入した状態（参考差分の変更前） */
const LEAKY_SOURCE = saveSource([LOG, 'return json(500, { error: `${e.message} [SQL: ${UPDATE_NAME}]` });']);

export const errorLeakPack: MissionPack = {
  manifest: {
    schemaVersion: 1,
    id: 'error-leak',
    version: '1.0.0',
    kind: 'mission',
    // 新しい課題はベータ版で登録する。全員に出す（stable）のは、開発者の指示があってから（AGENTS.md）
    release: 'beta',
    title: 'エラーの文から、中の作りがもれるのを防ぐ',
    estimatedMinutes: 5,
    vulnerability: {
      name: 'エラーの文からの情報もれ',
      plain: '処理が失敗したときのエラーの文に、データベースの表の名前や SQL の文が、そのまま出てしまう問題',
      fullName: '機密の情報を含むエラーメッセージの生成',
      cwe: 'CWE-209',
      category: 'misconfiguration',
    },
    difficulty: 'beginner',
    summary:
      '表示名を変えようとしたら、英語と記号のまじった長いエラーが出た、という問い合わせを調べます。利用者に返す文と、サーバのログに残す内容を分けます。',
    learningObjectives: [
      'ほかの利用者が使っている表示名を送り、応答にデータベースのエラーの文と SQL の文が出ることを再現できる',
      '利用者に返す文と、サーバのログに残す内容を分ける理由を説明できる',
      '対策のあと、失敗したことは伝わり、くわしい内容はログで調べられると確かめられる',
    ],
    story: {
      requester: { name: 'alice さん', role: 'メモアプリの利用者' },
      incident:
        '利用者の alice さんから問い合わせがありました。「表示名を bob に変えようとしたら、英語と記号のまじった長いエラーが出ました。users や UPDATE と書いてあります。利用者に見せてよいものでしょうか」',
      goal: '表示名の保存が失敗しても、利用者には決まった文だけを返します。失敗したことは今までどおり伝え、くわしい内容はサーバのログで調べられるようにします。',
      protectedAssets: ['データベースの作り（表と列の名前、実行している SQL の文）'],
      normalUse: ['使われていない表示名に変えられる', '変えられなかったときは、失敗したと伝わる', '失敗のくわしい内容が、ログに残る'],
    },
    runtime: { adapter: 'browser', capabilities: ['sqlite', 'dom-preview', 'pcre2'] },
    appCompatibility: TARGET_APP,
    prerequisites: { features: ['profile'] },
    conflicts: [],
    hooks: [FAILURE],
    fixtures: { generator: 'memo.default', variants: [{ id: 'display-name', label: '表示名', recipe: RECIPE }] },
    mutationRecipes: [
      {
        id: RECIPE,
        version: '1.0.0',
        apply: [{ hook: FAILURE.id, implementation: 'error-leak/failure-with-internals' }],
        verify: { probes: PROBES.map((probe) => probe.id) },
        revert: 'baseline',
        appliesTo: { ...TARGET_APP, hooks: [FAILURE] },
      },
    ],
    probes: PROBES,
    tests: {
      target: ['profile.name.failure-hidden', ...TARGET_CASES.map((test) => test.id)],
      cases: CASES,
    },
    actions: [
      {
        id: 'change-name',
        label: '表示名を変える',
        description: 'ログイン中の利用者の表示名を変えます（PUT /api/me）。画面の「表示名」からは、好きな表示名を送れます。',
        request: { method: 'PUT', path: '/api/me', body: { name: '{{field.name}}' } },
        fields: [
          {
            name: 'name',
            label: '新しい表示名',
            input: 'select',
            help: '表示名は、ほかの利用者と同じものにできません。だれも使っていない名前と、ほかの利用者が使っている名前を送って、応答を見くらべます。自分のいまの表示名を送ると、そのまま保存されます。',
            options: [
              { value: 'taro.yamada', label: 'だれも使っていない名前（taro.yamada）' },
              // bob を先にする（最初に表示する利用者は alice で、自分の名前を送っても失敗しないため）
              ...[...USERS.slice(1), USERS[0]].map((user) => ({ value: user, label: `${user} さんが使っている名前（${user}）` })),
            ],
          },
        ],
        editable: false,
      },
    ],
    approach: APPROACH,
    defenses: [
      {
        id: 'hide-sql',
        label: 'SQL の文だけを応答から外し、データベースのエラーの文は返す',
        description: '応答から、実行した SQL の文を外します。データベースが返したエラーの文は、そのまま利用者に返します。',
        apply: [{ hook: FAILURE.id, implementation: 'error-leak/failure-without-sql' }],
        referenceDiff: { file: DIFF_FILE, language: 'ts', before: LEAKY_SOURCE, after: saveSource([LOG, 'return json(500, { error: e.message });']) },
        whyItFails: '応答に、データベースのエラーの文がそのまま残り、表と列の名前が読めました。',
        expected: 'insufficient',
      },
      {
        id: 'pretend-success',
        label: '失敗しても、成功（200）として空の応答を返す',
        description: 'エラーを受け取っても何もせず、うまくいったときと同じ 200 を返します。ログにも残しません。',
        apply: [{ hook: FAILURE.id, implementation: 'error-leak/failure-as-success' }],
        referenceDiff: { file: DIFF_FILE, language: 'ts', before: LEAKY_SOURCE, after: saveSource(['return json(200, {});']) },
        whyItFails: 'エラーの文は出なくなりましたが、表示名が変わっていないのに成功と伝わり、ログにも何も残りませんでした。',
        expected: 'breaks-normal',
      },
      {
        id: 'fixed-message',
        label: '利用者には決まった文を返し、くわしい内容はログにだけ残す',
        description: '応答は、あらかじめ決めた文だけにします。データベースのエラーの文と SQL の文は、サーバのログにだけ残します。',
        apply: [{ hook: FAILURE.id, implementation: 'memo/name-failure-fixed-message' }],
        referenceDiff: { file: DIFF_FILE, language: 'ts', before: LEAKY_SOURCE, after: saveSource([LOG, `return json(409, { error: '${NAME_TAKEN}' });`]) },
        expected: 'secure',
      },
    ],
    hints: HINTS,
    solution: SOLUTION,
    transferCheck: TRANSFER_CHECK,
    debrief: DEBRIEF,
  },
  implementations: IMPLEMENTATIONS,
};
