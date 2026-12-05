// タグのパックの再現の判定とテスト。保存する文は、スクリプトを含まない固定の 4 文だけ。
// 保存したあとに共有ページを開き、画面に出た文字（text）と、ブラウザが書き戻した HTML（html）で判定する
import type { EventExpectation, ProbeDef, Step, TestCase } from '../../platform/contract';

/** 太字になる文。タグと閉じタグ */
export const BOLD_SENTENCE = '明日の会議は<b>10時</b>からです';
/** 閉じ忘れの文。ブラウザが閉じる */
export const UNCLOSED_SENTENCE = '至急：<b>13時までに返信してください';
/** 属性のある文。title の属性が、HTML の開きタグの中に入る */
export const ATTRIBUTE_SENTENCE = '提出は<span title="必ず守る日">金曜日</span>までです';
/** 線が引かれる文。書いた人は、ただの文字のつもり */
export const STRIKE_SENTENCE = '会議室は<s>A棟</s>B棟に変わりました';
/** 日本語・記号・角括弧。HTML のタグにはならない並び */
export const PLAIN_COMMENT = '価格は <100> 円 & "税込"';

export const TAG_SENTENCES = [BOLD_SENTENCE, UNCLOSED_SENTENCE, ATTRIBUTE_SENTENCE, STRIKE_SENTENCE] as const;

const PAGE = '/api/pages/{{pages.shared.id}}';
const PAGE_VIEW = { route: '/pages/{{pages.shared.id}}' };

const post = (body: string): Step => ({
  kind: 'request',
  as: 'bob',
  request: { method: 'POST', path: `${PAGE}/comments`, body: { body } },
  expect: { status: 201, body: [{ path: 'comment.body', is: { equals: body } }] },
});

const shownAs = (text: string): EventExpectation => ({ type: 'comment.rendered', where: [{ path: 'text', is: { equals: text } }] });

/** ブラウザが書き戻した HTML に、タグが要素として入っている */
const TAG_IN_HTML: EventExpectation = { type: 'comment.rendered', where: [{ path: 'html', is: { contains: '<' } }] };

export const PROBES: ProbeDef[] = [
  {
    id: 'tag-read-as-html',
    title: 'タグを含む文を保存して共有ページを開くと、ブラウザが組み立てた HTML にタグが要素として入っている',
    steps: [post(BOLD_SENTENCE), { kind: 'render', as: 'alice', view: PAGE_VIEW, events: [TAG_IN_HTML] }],
    detect: { kind: 'render', events: [TAG_IN_HTML] },
  },
];

/** 攻撃阻止。タグを含む 4 文が、別の利用者の画面に、書いたとおりの文字で出る */
export const TARGET_CASES: TestCase[] = [
  {
    id: 'html-tags.written-as-typed',
    category: 'security',
    title: 'タグを含むコメントが、書いたとおりの文字で表示される',
    steps: [...TAG_SENTENCES.map(post), { kind: 'render', as: 'alice', view: PAGE_VIEW, events: TAG_SENTENCES.map(shownAs) }],
  },
];

export const CASES: TestCase[] = [
  ...TARGET_CASES,
  {
    id: 'html-tags.show-text',
    category: 'normal',
    title: '日本語・記号・角括弧のコメントと、ほかの人のコメントが、書いたとおりの文字で表示される',
    steps: [post(PLAIN_COMMENT), { kind: 'render', as: 'alice', view: PAGE_VIEW, events: [shownAs(PLAIN_COMMENT), shownAs('{{comments.carol.body}}')] }],
  },
];
