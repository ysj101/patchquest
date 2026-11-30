// オープンリダイレクトのパックの調べ方・ヒント・解法・理解確認・振り返り。サインインの応答（302 と Location）を自分で出して見くらべ、
// 行き先の値を変えると、ブラウザが外のサイトへ移動しようとすることを手で確かめる
import type { ApproachDef, DebriefDef, HintDef, TransferQuestion, WorkedExample } from '../../platform/contract';
import { FAKE_SITE } from './tests';

/** 仕組みだけを示す例。対策には触れない（防御は学習者が選ぶ） */
export const WORKED_EXAMPLE: WorkedExample = {
  title: 'サーバが返した行き先へ、ブラウザはそのまま移動する',
  steps: [
    '入力：サインインしていない bob が、お知らせ 12 を開く。サーバは、ブラウザを /login?next=%2Fnotices%2F12 へ移動させる。next は「サインインのあとに戻るページ」。',
    '処理：bob がサインインすると、サーバは next の値を Location というヘッダに入れて、ステータス 302 の応答を返す（Location: /notices/12）。',
    '結果：302 は「別のアドレスへ移動して」という応答。ブラウザは Location のアドレスへ移動し、bob はお知らせ 12 に戻る。',
    '入力を変える：next の値は、アドレスの一部。リンクを作った人が、好きな値を書ける。',
  ],
  takeaway: 'サインインのあとの行き先を決めているのは、アドレスに書かれた next の値。ブラウザは、Location に書かれたアドレスへそのまま移動する。',
};

/** 応答の Location を自分で出して、値を変える前と後を見くらべるところまでの調べ方。直し方には触れない */
export const APPROACH: ApproachDef = {
  cards: [
    {
      title: 'サインインせずにお知らせを開く',
      observe: '「表示する利用者」は bob のままで、お知らせを 1 つ押します。観測ログの `GET /notices/…` を開き、`Location` を見ます。',
      note: 'ステータス `302` は「別のアドレスへ移動して」という応答です。`?` より後ろは、ページへ渡す値で、`%2F` は `/` を表します。',
    },
    {
      title: 'サインインして、応答を見る',
      observe: 'サインインのボタンを押します。観測ログの `POST /login` を開き、応答のステータスと `Location` を見ます。',
      note: 'ブラウザは、`Location` のアドレスへ移動します。',
    },
    {
      title: 'next の値を変えて開く',
      commands: [FAKE_SITE],
      observe: 'ヘッダの「アドレスの入力」を開き、欄にこの値を入れて開きます。サインインの画面が出ます。',
      note: '`evil.example` は、攻撃者が用意した偽のサイトという設定の、架空のアドレスです。',
    },
    {
      title: 'もう一度サインインする',
      observe: 'サインインのボタンを押し、何が起きるかを見ます。観測ログの `Location` を、前の値と見くらべます。',
    },
    {
      title: '開発者ツールでも見る（しなくてもよい）',
      observe: 'Chrome の開発者ツール（F12 キー）の「Network」でも、応答のステータスと `Location` を見られます。',
      note: '開発者ツールで見えるのは、教材が置き換えた応答です。外のサイトへの `Location` は、知らせのページに替わっています。',
    },
  ],
};

export const HINTS: HintDef[] = [
  {
    level: 1,
    text: 'サインインの画面のアドレスにある `next` の値は、だれが決めていますか。サインインのあと、サーバはその値をどこに入れて返していますか。',
  },
  {
    level: 2,
    text: '「アドレスの入力」で `next` を外のサイトのアドレスに変えてサインインすると、観測ログの「リダイレクト」に、行き先と、中か外かが出ます。',
  },
  {
    level: 3,
    text: '行き先（`next`）を URL として読み、このサイトの中のときだけ従います。外のサイトのときは、トップへ送ります。',
  },
];

export const SOLUTION =
  '「行き先を URL として読み、このサイトの中のときだけ従う」を選びます。1 文字目だけを見る対策は、`//` で始まる値を通します。ブラウザは、これを外のサイトとして読みます。いつもトップへ送ると、開こうとしていたお知らせへ戻れません。';

export const TRANSFER_CHECK: TransferQuestion[] = [
  {
    id: 'logout-cause',
    situation: `別の通販サイトでは、ログアウトのリンクが /logout?return=（戻るページ）の形です。carol さんは、メールで届いたリンク /logout?return=${FAKE_SITE} を押しました。リンクの先頭は本物の通販サイトでしたが、ログアウトのあと、見たことのないサイトが開きました。`,
    prompt: 'この事故のいちばんの原因はどれでしょうか。',
    choices: [
      {
        id: 'unchecked-target',
        label: 'サーバが、return の値を確かめずに、移動先（Location）にしている',
        correct: true,
        explanation: 'return の値は、リンクを作った人が自由に書けます。サーバがその値のまま移動させるので、本物のサイトのリンクから外のサイトへ送れます。',
      },
      {
        id: 'mail',
        label: 'リンクがメールで届いた',
        correct: false,
        explanation: 'メールでなくても、掲示板やチャットに貼られたリンクで同じことが起きます。届き方は原因ではありません。',
      },
      {
        id: 'browser',
        label: 'ブラウザが、別のサイトへの移動を止めなかった',
        correct: false,
        explanation: 'サーバが返した行き先へ移動するのは、ブラウザのふつうの動きです。行き先を決めたサーバの側で確かめます。',
      },
    ],
  },
  {
    id: 'payment-defense',
    situation: '別の予約サイトでは、支払いが済むと /pay/done?back=（戻るページ）へ移動し、そこから back の値のページへ戻します。back に外のサイトのアドレスを書いたリンクで、利用者を偽のサイトへ送れることが分かりました。',
    prompt: '有効な対策はどれでしょうか。',
    choices: [
      {
        id: 'parse-and-compare',
        label: 'back の値を URL として読み、自分のサイトの中のときだけ移動する。それ以外は、決まったページへ送る',
        correct: true,
        explanation: 'ブラウザと同じ読み方で読んでから比べるので、書き方を変えた外のサイトのアドレスも見分けられます。自分のサイトの中のページへは、今までどおり戻れます。',
      },
      {
        id: 'block-http',
        label: 'back の値に http という文字があれば断る',
        correct: false,
        explanation: '// で始まる値には http という文字がありませんが、ブラウザは外のサイトのアドレスとして読みます。特定の文字を探す方法は、別の書き方ですり抜けられます。',
      },
      {
        id: 'warn-users',
        label: '利用者に、リンクを押す前にアドレスをよく見るよう呼びかける',
        correct: false,
        explanation: 'リンクの先頭は本物のサイトのアドレスなので、見ても気づけません。サーバの側で行き先を確かめます。',
      },
      {
        id: 'never-return',
        label: 'back の値を使うのをやめて、いつもトップページへ送る',
        correct: false,
        explanation: '外のサイトへは送られなくなりますが、支払いのあとに予約のページへ戻るという、ふだんの使い方ができなくなります。',
      },
    ],
  },
];

export const DEBRIEF: DebriefDef = {
  cause:
    'サインインのあとの行き先を、アドレスに書かれた next の値のまま、応答の Location に入れていました。next の値は、リンクを作った人が自由に書けます。ブラウザは Location のアドレスへそのまま移動するので、本物のポータルのリンクから、外のサイトへ送ることができました。',
  defenseRationale:
    '行き先を、ブラウザと同じ読み方（URL の解析）で読み、このサイトの中のときだけ従います。文字の並びを見るだけの確かめ方は、// や /\\ のような別の書き方ですり抜けられます。行き先を使うのをやめると、開こうとしていたページへ戻れなくなります。',
  takeaways: [
    '自分のコードで、利用者が送った値（next・returnTo・redirect など）を、Location やリダイレクトの関数に渡している所を探す',
    '行き先は URL として読み（JavaScript なら new URL(値, 自分のサイトのアドレス)）、origin が自分のサイトと同じときだけ従う',
    'ブラウザの開発者ツールの Network で 302 の応答の Location を見れば、どこへ移動させようとしているかが分かる',
    'この教材のサインインは、パスワードを省いた作りもの。実際の攻撃では、偽のサイトが本物そっくりの画面でパスワードを聞く',
    '教材のアドレス（portal.example・evil.example）は架空で、外への移動は教材が止めている。本物のブラウザは、Location のアドレスへそのまま移動する',
  ],
};
