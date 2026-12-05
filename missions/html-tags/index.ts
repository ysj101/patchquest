// 短い課題「書いた文字が、タグとして読まれる」（出力の不適切なエンコードまたはエスケープ、CWE-116）。
// 共有ページのコメントを HTML として読むと、書いた文字が太字・取り消し線・属性つきの部品になる事故を題材に、
// ブラウザが文字をタグとして読むことと、利用者が書いた文字は文字として出すことを学ぶ。スクリプトは扱わない（それは stored-xss）
import type { MissionPack, MutationRecipeDef } from '../../platform/contract';
import { IMPLEMENTATIONS } from './implementations';
import { APPROACH, DEBRIEF, HINTS, SOLUTION, TRANSFER_CHECK } from './learning';
import { ATTRIBUTE_SENTENCE, BOLD_SENTENCE, CASES, PROBES, STRIKE_SENTENCE, TARGET_CASES, UNCLOSED_SENTENCE } from './tests';

const HOOKS = [{ id: 'comment.render', contract: 1 }];
/** 観測イベント comment.rendered に、ブラウザが書き戻した HTML（html）が入る版から対応する */
const TARGET_APP = { appId: 'memo', versions: '^1.10.0' };
const RECIPE: MutationRecipeDef = {
  id: 'render-as-html',
  version: '1.0.0',
  appliesTo: { ...TARGET_APP, hooks: HOOKS },
  apply: [{ hook: 'comment.render', implementation: 'html-tags/render-html' }],
  verify: { probes: PROBES.map((probe) => probe.id) },
  revert: 'baseline',
};
const HOOK_FILE = 'apps/memo/hooks.ts';
/** 参考差分に載せる、コメントを描く処理。注入した状態が変更前 */
const renderSource = (line: string) => `const renderComment = (el, comment) => {
${line}
};`;
const RENDER_HTML = renderSource('  el.innerHTML = comment.body;');

export const htmlTagsPack: MissionPack = {
  manifest: {
    schemaVersion: 1,
    id: 'html-tags',
    version: '1.0.0',
    kind: 'mission',
    release: 'beta',
    title: '書いた文字が、タグとして読まれる',
    summary: '「共有ページのコメントが、書いたとおりに出ません」という問い合わせを調べます。5 分ほどの短い課題です。ブラウザが文字をタグとして読む様子を見て、直します。',
    learningObjectives: [
      'タグを含む文を保存し、画面の文字とブラウザが組み立てた HTML を見くらべて、文字がタグとして読まれたことを確かめられる',
      '「タグを消す」と「文字として表示する」の違いを説明できる',
    ],
    estimatedMinutes: 5,
    vulnerability: {
      name: 'タグとして読まれる文字',
      plain: '書いた文字が、そのままではなく HTML のタグとして読まれ、表示が変わったり消えたりする問題',
      fullName: '出力の不適切なエンコードまたはエスケープ',
      cwe: 'CWE-116',
      category: 'output-encoding',
    },
    difficulty: 'beginner',
    nextMissionIds: ['stored-xss'],
    story: {
      requester: { name: 'alice さん', role: '共有ページの利用者' },
      incident:
        '利用者の alice さんから問い合わせがありました。「共有ページに書いたコメントが、書いたとおりに出ません。太字になったり、線が引かれたりします。書いた文字は保存されているはずなのに、なぜでしょうか」',
      goal: 'コメントは、書いたとおりの文字で表示します。タグのように見える文字も、そのまま読めます。',
      protectedAssets: ['コメントに書いた文字が、書いたとおりに表示されること'],
      normalUse: ['日本語・記号・角括弧のコメントが、文字として読める'],
    },
    approach: APPROACH,
    hints: HINTS,
    solution: SOLUTION,
    transferCheck: TRANSFER_CHECK,
    debrief: DEBRIEF,
    fixtures: { generator: 'memo.default', variants: [{ id: 'shared-page', label: '共有ページ', recipe: RECIPE.id }] },
    prerequisites: { features: ['comments'] },
    runtime: { adapter: 'browser', capabilities: ['sqlite', 'dom-preview'] },
    appCompatibility: TARGET_APP,
    hooks: HOOKS,
    conflicts: [],
    mutationRecipes: [RECIPE],
    actions: [
      {
        id: 'post-comment',
        label: 'コメントを投稿する',
        description: '共有ページにコメントを保存します。選べるのは、あらかじめ用意した 4 つの文だけです。',
        request: { method: 'POST', path: '/api/pages/{{pages.shared.id}}/comments', body: { body: '{{field.body}}' } },
        fields: [
          {
            name: 'body',
            label: '投稿するコメント',
            input: 'select',
            help: '4 つとも、タグを含む文です。<b> は太字、<s> は取り消し線、<span title="…"> は、マウスを重ねると title の文字が出る部分です。',
            options: [
              { value: BOLD_SENTENCE, label: '太字になる文（<b> と </b>）' },
              { value: UNCLOSED_SENTENCE, label: '閉じ忘れの文（<b> だけ）' },
              { value: ATTRIBUTE_SENTENCE, label: '属性のある文（<span title>）' },
              { value: STRIKE_SENTENCE, label: '線が引かれる文（<s>）' },
            ],
          },
        ],
        editable: false,
      },
    ],
    defenses: [
      {
        id: 'text-content',
        label: 'コメントを文字として表示する',
        description: 'コメントを textContent で出します。< は &lt; として HTML に入り、書いた文字のまま表示されます。',
        apply: [{ hook: 'comment.render', implementation: 'memo/comment-text' }],
        referenceDiff: { file: HOOK_FILE, language: 'ts', before: RENDER_HTML, after: renderSource('  el.textContent = comment.body;') },
        expected: 'secure',
      },
      {
        id: 'strip-bold',
        label: '<b> と </b> だけを消してから表示する',
        description: '<b> と </b> を取り除いてから、残りを HTML として読みます。ほかのタグはそのままです。',
        apply: [{ hook: 'comment.render', implementation: 'html-tags/strip-bold' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: RENDER_HTML,
          after: renderSource("  el.innerHTML = comment.body.replace(/<\\/?b>/gi, '');"),
        },
        whyItFails: '<b> を消しても、<s> や <span> のような別のタグは、まだタグとして読まれました。',
        expected: 'insufficient',
      },
      {
        id: 'strip-angle-brackets',
        label: '<…> に見える部分を全部消してから表示する',
        description: '< から > までを取り除いてから、残りを HTML として読みます。',
        apply: [{ hook: 'comment.render', implementation: 'html-tags/strip-angle-brackets' }],
        referenceDiff: {
          file: HOOK_FILE,
          language: 'ts',
          before: RENDER_HTML,
          after: renderSource("  el.innerHTML = comment.body.replace(/<[^<>]*>/g, '');"),
        },
        whyItFails: '<…> に見える部分を消したので、書いた <s> や <100> などの文字が読めなくなりました。',
        expected: 'breaks-normal',
      },
    ],
    probes: PROBES,
    tests: {
      target: ['comment.no-script', ...TARGET_CASES.map((test) => test.id)],
      cases: CASES,
    },
  },
  implementations: IMPLEMENTATIONS,
};
