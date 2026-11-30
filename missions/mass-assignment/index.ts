// 短い課題「メモの持ち主を、送る人に決めさせない」（マスアサインメント、CWE-915）。メモを作る処理が、要求の本文の項目を選ばずに保存し、
// 本文に ownerId を書き足すと他人を持ち主にできる事故を題材に、受け取る項目を名指しで選び、持ち主をセッションから決めることを学ぶ
import type { MissionPack, MutationRecipeDef } from '../../platform/contract';
import { IMPLEMENTATIONS } from './implementations';
import { APPROACH, DEBRIEF, HINTS, SOLUTION, TRANSFER_CHECK } from './learning';
import { CASES, PROBES, TARGET_CASES } from './tests';

const HOOKS = [{ id: 'memo.create.owner', contract: 1 }];
/** 作るメモの持ち主を決める交換点（memo.create.owner）を持つ版から対応する */
const TARGET_APP = { appId: 'memo', versions: '^1.8.0' };
/** 注入：持ち主を、要求の本文の項目から決める実装に切り替える */
const RECIPE: MutationRecipeDef = {
  id: 'owner-from-body',
  version: '1.0.0',
  appliesTo: { ...TARGET_APP, hooks: HOOKS },
  apply: [{ hook: 'memo.create.owner', implementation: 'mass-assignment/owner-from-body' }],
  verify: { probes: PROBES.map((probe) => probe.id) },
  revert: 'baseline',
};
const HOOK_FILE = 'apps/memo/hooks.ts';
/** 参考差分に載せる、メモを作る処理。保存する項目の組み立て（lines）だけが対策ごとに違う */
const createMemoSource = (lines: string) => `const createMemo = (req, user) => {
${lines}
  return db.memos.insert(memo);
};`;
/** 注入した状態（参考差分の変更前）。本文の項目を、選ばずに重ねる */
const SPREAD_BODY = createMemoSource('  const memo = { ownerId: user.id, ...req.body };');
/** タイトルの入力欄。ふつうに作るメモと、ownerId を書き足すメモを一覧で見分けられるよう、初めの値を変える */
const titleField = (initial: string) => ({ name: 'title', label: 'タイトル', input: 'text', default: initial }) as const;

export const massAssignmentPack: MissionPack = {
  manifest: {
    schemaVersion: 1,
    id: 'mass-assignment',
    version: '1.0.0',
    kind: 'mission',
    release: 'beta',
    title: 'メモの持ち主を、送る人に決めさせない',
    summary: '「書いた覚えのないメモが、自分の一覧にある」という問い合わせを調べます。5 分ほどの短い課題です。要求に 1 項目を書き足すだけで起きる原因を見つけて、直します。',
    learningObjectives: [
      '要求の本文に ownerId を書き足して、他人を持ち主にしたメモを作れることを再現できる',
      '「値が正しいかを確かめる」と「その項目を受け取らない」の違いを説明できる',
    ],
    estimatedMinutes: 5,
    vulnerability: {
      name: 'マスアサインメント',
      plain: '要求に持ち主を書き足すだけで、他人の持ち物としてメモを作れてしまう問題',
      fullName: '動的に決まるオブジェクトの属性の、不適切に制御された変更',
      cwe: 'CWE-915',
      category: 'authorization',
    },
    difficulty: 'beginner',
    story: {
      requester: { name: 'alice さん', role: 'メモアプリの利用者' },
      incident: '利用者の alice さんから問い合わせがありました。「メモの一覧に、書いた覚えのないメモが入っていました。だれかが、私のメモとして書き込めるのでしょうか」',
      goal: 'メモの持ち主は、いつも、作った本人（ログイン中の利用者）になるようにします。メモは今までどおり作れます。',
      protectedAssets: ['メモの持ち主は、作った本人であること'],
      normalUse: ['だれでも自分のメモを作れて、自分の一覧に出る'],
    },
    approach: APPROACH,
    fixtures: { generator: 'memo.default', variants: [{ id: 'default', label: '標準', recipe: RECIPE.id }] },
    prerequisites: { features: ['memo'] },
    runtime: { adapter: 'browser', capabilities: ['sqlite', 'dom-preview'] },
    appCompatibility: TARGET_APP,
    hooks: HOOKS,
    conflicts: [],
    mutationRecipes: [RECIPE],
    actions: [
      {
        id: 'create-memo',
        label: 'メモを作る',
        description: '表示中の利用者として、タイトルと本文だけを送ってメモを作ります（POST /api/memos）。教材アプリの「＋ 新しいメモ」と同じ要求です。',
        request: { method: 'POST', path: '/api/memos', body: { title: '{{field.title}}', body: '折り返し電話をください' } },
        fields: [titleField('買い物のメモ')],
        editable: true,
      },
      {
        id: 'who-am-i',
        label: '自分の利用者 ID を確かめる',
        description: '表示中の利用者の ID と名前を取り出します（GET /api/me）。',
        request: { method: 'GET', path: '/api/me' },
        fields: [],
        editable: true,
      },
      {
        id: 'create-memo-with-owner',
        label: 'ownerId を書き足してメモを作る',
        description: '「メモを作る」と同じ要求の本文に、画面からは送られない項目 ownerId を書き足して送ります。',
        request: { method: 'POST', path: '/api/memos', body: { title: '{{field.title}}', body: '折り返し電話をください', ownerId: '{{field.ownerId}}' } },
        fields: [titleField('至急：ここに連絡を'), { name: 'ownerId', label: 'ownerId（持ち主として書く利用者の ID）', input: 'number', help: '数字で入れます。利用者の ID は、「自分の利用者 ID を確かめる」で分かります。' }],
        editable: true,
      },
    ],
    defenses: [
      {
        id: 'owner-must-exist',
        label: 'ownerId が、実在する利用者の ID かを確かめてから使う',
        description: '本文の ownerId を使う前に、その ID の利用者がいるかを確かめます。いなければ、メモを作らずに断ります（400）。',
        apply: [{ hook: 'memo.create.owner', implementation: 'mass-assignment/owner-must-exist' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: SPREAD_BODY,
          after: createMemoSource("  const memo = { ownerId: user.id, ...req.body };\n  if (!db.users.exists(memo.ownerId)) return badRequest('持ち主にする利用者が見つかりません');"),
        },
        whyItFails: '実在する利用者の ID かを確かめても、他人の ID は実在するので、他人を持ち主にしたメモを作れました。',
        expected: 'insufficient',
      },
      {
        id: 'allowlist-session-owner',
        label: '受け取る項目を title と body だけにして、持ち主はログイン中の利用者にする',
        description: '本文からは title と body だけを取り出します。持ち主は、いつもログイン中の利用者にします。本文に ownerId が書いてあっても使いません。',
        apply: [{ hook: 'memo.create.owner', implementation: 'memo/create-owner-session' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: SPREAD_BODY,
          after: createMemoSource('  const { title, body } = req.body;\n  const memo = { ownerId: user.id, title, body };'),
        },
        expected: 'secure',
      },
    ],
    probes: PROBES,
    tests: {
      target: ['memo.create.owner-spoof', ...TARGET_CASES.map((test) => test.id)],
      cases: CASES,
    },
    hints: HINTS,
    solution: SOLUTION,
    transferCheck: TRANSFER_CHECK,
    debrief: DEBRIEF,
  },
  implementations: IMPLEMENTATIONS,
};
