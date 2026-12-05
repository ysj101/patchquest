// 学ぶ課題「検索の結果に、関係ないメモが混ざるのを直す」（Issue #320）。5 分ほどの短い課題。SQL を知らない人が、SELECT・FROM・WHERE を読み、
// 条件から、どの行が返るかを言えるようになる。検索の SQL から、検索の言葉の条件が抜けた実装へ切り替える。実行するのは本物の SQLite
import type { MissionPack, MutationRecipeDef } from '../../platform/contract';
import { IMPLEMENTATIONS } from './implementations';
import { APPROACH, DEBRIEF, HINTS, REPAIR_GUIDE, SOLUTION, TRANSFER_CHECK, WORKED_EXAMPLE } from './learning';
import { BODY_ONLY_WORD, CASES, PROBES, TARGET_CASES } from './tests';

const SEARCH = { id: 'memo.search.query', contract: 1 };
const TARGET_APP = { appId: 'memo', versions: '^1.9.0' };
const HOOK_FILE = 'apps/memo/hooks.ts';
const RECIPE: MutationRecipeDef = {
  id: 'search-ignores-word',
  version: '1.0.0',
  appliesTo: { ...TARGET_APP, hooks: [SEARCH] },
  apply: [{ hook: SEARCH.id, implementation: 'sql-where/search-ignores-word' }],
  verify: { probes: PROBES.map((probe) => probe.id) },
  revert: 'baseline',
};
/** 参考差分に載せる検索の処理。SQL の文と、バインドする値（statement・binds）だけが対策ごとに違う */
const searchSource = (statement: string, binds: string) => `const search = ({ userId, q }) => ({
  sql: "${statement}",
  bind: [${binds}],
});`;
const OWN_ROWS = 'SELECT id, owner_id AS ownerId, title FROM memos WHERE owner_id = ?';
/** 注入した状態（参考差分の変更前） */
const IGNORES_WORD = searchSource(`${OWN_ROWS} ORDER BY id`, 'userId');

export const sqlWherePack: MissionPack = {
  manifest: {
    schemaVersion: 1,
    id: 'sql-where',
    version: '1.0.0',
    kind: 'mission',
    release: 'beta',
    title: '検索の結果に、関係ないメモが混ざるのを直す',
    summary: '「何で検索しても、同じメモが全部出る」という問い合わせを調べます。5 分ほどの短い課題です。検索で実行された SQL を読み、返る行を決める WHERE の条件を見つけて、直します。',
    learningObjectives: [
      '「週報」と「見つからない言葉」で検索し、検索の言葉が結果に効いていないことを再現できる',
      '観測ログの SQL を SELECT・FROM・WHERE に分けて読み、条件から、どの行が返るかを言える',
      '直したあとの SQL と返る行を見て、条件が足されたことを確かめられる',
    ],
    estimatedMinutes: 5,
    vulnerability: {
      name: '検索条件の抜け',
      plain: '検索の条件が足りなくて、探していない行まで返ってしまう問題',
      fullName: '要素が足りない不完全な比較',
      cwe: 'CWE-1023',
      category: 'data-access',
    },
    difficulty: 'beginner',
    story: {
      workedExample: WORKED_EXAMPLE,
      requester: { name: 'alice さん', role: 'メモアプリの利用者' },
      incident:
        '利用者の alice さんから問い合わせがありました。「検索欄に『週報』と入れたのに、週報ではないメモまで全部出てきます。何を入れても、同じメモが並びます」',
      goal: '検索では、言葉に合う自分のメモだけを返します。タイトルにも本文にも、今までどおり言葉で探せます。',
      protectedAssets: ['検索の言葉に合うメモだけが返ること'],
      normalUse: ['言葉で、自分のメモを探せる', '本文にだけある言葉でも、探せる'],
    },
    nextMissionIds: ['sqli'],
    approach: APPROACH,
    repairGuide: REPAIR_GUIDE,
    fixtures: { generator: 'memo.default', variants: [{ id: 'default', label: '標準', recipe: RECIPE.id }] },
    prerequisites: { features: ['search'] },
    runtime: { adapter: 'browser', capabilities: ['sqlite', 'dom-preview'] },
    appCompatibility: TARGET_APP,
    hooks: [SEARCH],
    conflicts: [],
    mutationRecipes: [RECIPE],
    actions: [
      {
        id: 'search-by-word',
        label: '言葉で検索する',
        description: '自分のメモを、言葉で探します（GET /api/search）。この操作で送れるのは、登録済みの言葉だけです。',
        request: { method: 'GET', path: '/api/search?q={{field.q}}' },
        fields: [
          {
            name: 'q',
            label: '検索する言葉',
            input: 'select',
            help: '観測ログの行を開くと、応答の行と、実行された SQL が見られます。',
            options: [
              { value: '週報', label: '週報' },
              { value: '該当しない語句', label: '見つからない言葉' },
              { value: BODY_ONLY_WORD, label: `本文にだけある言葉（${BODY_ONLY_WORD}）` },
            ],
          },
        ],
        editable: false,
      },
    ],
    defenses: [
      {
        id: 'add-word-condition',
        label: '検索の言葉の条件を AND で足す',
        description: 'WHERE に、タイトルか本文に言葉を含む、という条件を足します。持ち主の条件は残します。',
        apply: [{ hook: SEARCH.id, implementation: 'memo/search-parameterized' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: IGNORES_WORD,
          after: searchSource(`${OWN_ROWS} AND (title LIKE ? OR body LIKE ?) ORDER BY id`, 'userId, `%${q}%`, `%${q}%`'),
        },
        expected: 'secure',
      },
      {
        id: 'limit-rows',
        label: '返す行を、先頭の 3 件までにする',
        description: '文の最後に LIMIT 3 を付けて、返る行の数を減らします。',
        apply: [{ hook: SEARCH.id, implementation: 'sql-where/search-limit' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: IGNORES_WORD,
          after: searchSource(`${OWN_ROWS} ORDER BY id LIMIT 3`, 'userId'),
        },
        whyItFails: '行の数は減りましたが、条件は増えていません。「週報」でも「見つからない言葉」でも、言葉に合わないメモが返りました。',
        expected: 'insufficient',
      },
      {
        id: 'title-only',
        label: 'タイトルに言葉を含むという条件だけを、AND で足す',
        description: 'WHERE に、タイトルに言葉を含む、という条件を足します。本文は調べません。',
        apply: [{ hook: SEARCH.id, implementation: 'sql-where/search-title-only' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: IGNORES_WORD,
          after: searchSource(`${OWN_ROWS} AND title LIKE ? ORDER BY id`, 'userId, `%${q}%`'),
        },
        whyItFails: `言葉に合わないメモは返らなくなりましたが、本文にだけある言葉（${BODY_ONLY_WORD}）では、メモが見つからなくなりました。`,
        expected: 'breaks-normal',
      },
    ],
    probes: PROBES,
    tests: {
      target: ['search.no-hit', 'search.quoted', ...TARGET_CASES.map((test) => test.id)],
      cases: CASES,
    },
    hints: HINTS,
    solution: SOLUTION,
    transferCheck: TRANSFER_CHECK,
    debrief: DEBRIEF,
  },
  implementations: IMPLEMENTATIONS,
};
