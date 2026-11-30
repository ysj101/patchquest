// マスアサインメントのパックの調べ方・ヒント・解法・理解確認・振り返り。
// ふつうに作ったメモと、ownerId を書き足して作ったメモの持ち主を見くらべてから、名乗られた人の一覧を見る
import type { ApproachDef, DebriefDef, HintDef, TransferQuestion } from '../../platform/contract';

/** 持ち主が何で決まっているかを、自分の手で見るところまでの調べ方。直し方には触れない */
export const APPROACH: ApproachDef = {
  cards: [
    {
      title: 'ふつうにメモを作る',
      observe: '表示する利用者を bob にして、操作「メモを作る」を送ります。観測ログのいちばん上の記録を開きます。要求に持ち主は書いていません。応答の `ownerId` の数字を見ます。',
      note: '`ownerId` は、メモの持ち主の ID です。この数字の利用者の一覧に、メモが出ます。',
    },
    {
      title: 'alice の ID を調べる',
      observe: '表示する利用者を alice に切り替え、操作「自分の利用者 ID を確かめる」を送ります。観測ログの記録を開くと、応答の `id` が alice の ID です。',
    },
    {
      title: '要求に ownerId を書き足して送る',
      observe: 'bob に戻し、操作「ownerId を書き足してメモを作る」に alice の ID を入れて送ります。応答の `ownerId` を、1 枚目の数字と見くらべます。',
    },
    {
      title: 'alice の一覧を見る',
      observe: '表示する利用者を alice に切り替え、教材アプリの「メモ」を開きます。bob が送ったタイトルのメモが、一覧にあるかを見ます。',
    },
  ],
};

export const HINTS: HintDef[] = [
  {
    level: 1,
    text: 'ふつうに作ったメモと、`ownerId` を書き足して作ったメモで、応答の `ownerId` はどう違いますか。持ち主を決めたのは、だれが書いた値でしょうか。',
  },
  {
    level: 2,
    text: '応答の `ownerId` が alice の ID になれば再現です。メモを作る処理は、要求の本文に書かれた項目を、選ばずにそのまま保存しています。',
  },
  {
    level: 3,
    text: '持ち主は、要求の本文からではなく、セッション（ログインの情報）の利用者から決めます。本文から受け取る項目は、許すものだけを名指しで取り出します。',
  },
];

export const SOLUTION =
  '「受け取る項目を title と body だけにして、持ち主はログイン中の利用者にする」を使います。実在する ID かを確かめても、alice の ID は実在するので、そのまま通ります。';

export const TRANSFER_CHECK: TransferQuestion[] = [
  {
    id: 'profile-role-cause',
    situation:
      '別の会員サイトでは、PUT /api/profile で自分の表示名と自己紹介を変えられます。dave さんが、要求の本文に "role": "admin" を書き足して送ると、管理者の画面を開けるようになりました。',
    prompt: 'この事故のいちばんの原因はどれでしょうか。',
    choices: [
      {
        id: 'saves-everything',
        label: '保存する処理が、本文に書かれた項目を、選ばずにそのまま保存している',
        correct: true,
        explanation: '本文は送る人が自由に書けます。受け取る項目を表示名と自己紹介だけにしていれば、role は書き足されても使われません。',
      },
      {
        id: 'guessable-name',
        label: 'role という項目の名前が、予想しやすい',
        correct: false,
        explanation: '名前を予想しにくくしても、知られれば同じように書き足せます。受け取る項目を選んでいないことが原因です。',
      },
      {
        id: 'not-logged-in',
        label: 'dave さんがログインしているかを確かめていない',
        correct: false,
        explanation: 'dave さんはログインしています。ログインした人が、自分に決めさせてはいけない項目まで書けたことが問題です。',
      },
    ],
  },
  {
    id: 'order-price-defense',
    situation:
      '通販サイトの注文は POST /api/orders で送ります。画面は商品の番号・数・値段を本文に入れて送り、サーバは本文の項目をそのまま注文として保存します。erin さんが値段を 1 円に書き換えて送ると、1 円で注文できました。',
    prompt: '有効な対策はどれでしょうか。',
    choices: [
      {
        id: 'allowlist',
        label: '本文から受け取るのは商品の番号と数だけにして、値段はサーバが商品のデータから決める',
        correct: true,
        explanation: '送る人に決めさせてはいけない値は、本文から受け取りません。受け取る項目を名指しで選べば、書き足された値段は使われません。',
      },
      {
        id: 'readonly-input',
        label: '画面の値段の欄を、書き換えられないようにする',
        correct: false,
        explanation: '画面を通さずに要求を直接送れば、値段を書けます。守りは保存する処理の中に置きます。',
      },
      {
        id: 'validate-number',
        label: '値段が 1 以上の数字かを確かめてから保存する',
        correct: false,
        explanation: '1 円は、1 以上の数字です。値の形が正しいかを確かめても、その人が決めてよい値かは分かりません。',
      },
      {
        id: 'stop-orders',
        label: '注文の受け付けを止める',
        correct: false,
        explanation: '値段は書き換えられなくなりますが、注文するという、ふだんの使い方ができなくなります。',
      },
    ],
  },
];

export const DEBRIEF: DebriefDef = {
  cause:
    'メモを作る処理が、要求の本文に書かれた項目を、選ばずにそのまま保存する項目にしていました。本文は送る人が自由に書けます。ownerId を書き足すだけで、他人を持ち主にしたメモを作れました。',
  defenseRationale:
    '持ち主のように、送る人に決めさせてはいけない項目は、セッション（ログインの情報）から決めます。本文から受け取る項目は、許すものだけを名指しで取り出します。値が実在するかを確かめても、その人が書いてよい値かは分かりません。',
  takeaways: [
    '本文をそのまま保存に回す書き方を探す。JavaScript なら { ...req.body } や Object.assign(memo, req.body)、Memo.create(req.body) など',
    '受け取る項目は、許すものだけを並べる。JavaScript なら const { title, body } = req.body、Rails なら params.require(:memo).permit(:title, :body)、Django なら ModelForm の fields',
    '持ち主・権限・値段のように、送る人に決めさせない項目は、セッションやサーバのデータから決める',
    'この課題の「調査」の操作は、教材用の道具。実際には、ブラウザの開発者ツールや curl で、同じように要求へ項目を書き足せる',
  ],
};
