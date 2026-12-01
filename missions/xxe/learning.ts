// XXE パックの仕組みの例・調べ方・ヒント・解法・理解確認・振り返り。
// 実体を自分で取り込んで置き換わるのを見てから、同じ書き方でサーバのファイルを指し、指す先を変えると結果が変わることを確かめる
import type { ApproachDef, DebriefDef, HintDef, TransferQuestion, WorkedExample } from '../../platform/contract';

/** 仕組みだけを示す例。対策には触れない（防御は学習者が選ぶ） */
export const WORKED_EXAMPLE: WorkedExample = {
  title: 'XML の中の「名前」が、サーバのファイルの中身に置き換わる',
  steps: [
    '入力：本文に &sign; と書いた XML を取り込む。XML の先頭には <!ENTITY sign "田中より"> と書いてある。これは「sign という名前に、田中より という文字を割り当てる」という宣言で、実体と呼ぶ。',
    '処理：XML を読むプログラム（パーサー）が、&sign; を「田中より」に置き換える。',
    '入力を変える：宣言を <!ENTITY sign SYSTEM "/etc/hostname"> にする。SYSTEM は「文字の代わりに、この場所にあるものの中身を使う」という書き方で、外部実体と呼ぶ。',
    '結果：パーサーがサーバの中の /etc/hostname を開き、&sign; をその中身に置き換える。取り込んだ人は、できたメモを開けば中身を読める。',
  ],
  takeaway: 'パーサーが外の資源まで読みに行く設定だと、XML を書いた人が、サーバに読ませるファイルを選べる。',
};

/** XML と実体を知らない人が、置き換えを自分の手で起こして見るところまでの調べ方。直し方には触れない */
export const APPROACH: ApproachDef = {
  cards: [
    {
      title: 'ふつうの XML を取り込む',
      observe: '教材アプリの「取り込み」を開き、「見本を入れる」「取り込む」の順に押します。`<title>` と `<body>` の中の文字が、そのままメモになります。',
    },
    {
      title: '名前を文字に置き換えさせる',
      observe: '「調査」の操作「登録済みの XML を取り込む」で、「実体を使う XML」を送ります。観測ログの記録を開き、`&sign;` が何に置き換わったかを見ます。',
      note: '`<!ENTITY 名前 "文字">` は、名前に文字を割り当てます（実体）。`<!DOCTYPE memos [` と `]>` の間に書きます。本文の `&名前;` が、その文字になります。',
    },
    {
      title: '名前に、サーバのファイルを指させる',
      observe: '操作「サーバのファイルを指す XML を取り込む」を、場所が `/etc/hostname` のまま送ります。応答の `body` と、観測ログの「XML の解析」を見ます。',
      note: '`<!ENTITY 名前 SYSTEM "場所">` は、文字の代わりに、その場所にあるものの中身を割り当てます。',
    },
    {
      title: '指す先を変えて、もう一度送る',
      observe: '場所を `/srv/memo/.env` に変えて送ります。アプリの設定ファイルで、メール用のパスワードが書いてあります。応答の `body` がどう変わるかを見ます。',
    },
    {
      title: 'パーサーの呼び出し方を見る',
      observe: '観測ログの「XML の解析」の 1 行目は、アプリがパーサーに渡したオプションです。その下に、パーサーが求めた資源と、渡したバイト数が出ます。',
    },
  ],
};

export const HINTS: HintDef[] = [
  {
    level: 1,
    text: '取り込んだ XML のどこが、サーバのファイルの中身に置き換わりましたか。観測ログの「XML の解析」を、ふつうの XML を取り込んだときと見くらべましょう。',
  },
  {
    level: 2,
    text: '「調査」の操作「サーバのファイルを指す XML を取り込む」で、場所を `/srv/memo/.env` に変えて送ります。応答の `body` に `MAIL_PASSWORD` の行が入れば再現です。読むファイルを、送る人が選べます。',
  },
  {
    level: 3,
    text: 'パーサーの呼び出しに、外部実体の読み込みを禁じるオプション `XML_PARSE_NO_XXE` を足します。`XML_PARSE_NONET` が禁じるのは、ネットワークからの読み込みだけです。',
  },
];

export const SOLUTION =
  'まず「調査」の操作「サーバのファイルを指す XML を取り込む」で、場所を `/srv/memo/.env` に変えて送ります（再現）。次に「対策」で「外部実体の読み込みを禁じるオプション（XML_PARSE_NO_XXE）を足す」を選び、テストします。`SYSTEM` で書いた場所を開かなくなります。';

export const TRANSFER_CHECK: TransferQuestion[] = [
  {
    id: 'invoice-cause',
    situation:
      '別の会計システムは、取引先から届いた請求書の XML を読み込んで、金額と備考を画面に出します。ある請求書を読み込んだところ、備考の欄に、サーバの中にしかないはずの設定ファイルの中身が出ました。請求書の先頭には、<!ENTITY note SYSTEM "file:///etc/app/config"> と書いてありました。',
    prompt: 'この事故のいちばんの原因はどれでしょうか。',
    choices: [
      {
        id: 'loads-external',
        label: 'パーサーが、XML の中に書かれた場所の資源まで読みに行く設定で呼び出されている',
        correct: true,
        explanation: '読みに行く先を、XML を書いた人が決められます。パーサーを呼び出すときのオプションで、外の資源を読ませないようにします。',
      },
      {
        id: 'uses-xml',
        label: '請求書を XML で受け取っていること自体が原因で、形式を変えるしかない',
        correct: false,
        explanation: 'XML を使うこと自体は原因ではありません。外の資源を読まない設定でパーサーを呼べば、同じ XML を読んでもファイルは開かれません。',
      },
      {
        id: 'shows-note',
        label: '備考の欄を画面に出している',
        correct: false,
        explanation: '備考を出すのは、ふだんの使い方です。画面に出さなくても、パーサーはファイルを開いてしまっています。',
      },
    ],
  },
  {
    id: 'invoice-defense',
    situation: '同じ会計システムで、XML の読み込みには libxml2 を使っています。対策の候補が三つあります。',
    prompt: 'サーバのファイルを読ませず、ふつうの請求書は今までどおり読み込める対策はどれでしょうか。',
    choices: [
      {
        id: 'no-xxe',
        label: 'パーサーの呼び出しに、外部実体の読み込みを禁じるオプション（XML_PARSE_NO_XXE）を足す',
        correct: true,
        explanation: 'パーサーが外の資源を開かなくなります。XML の中の文字はそのまま読めるので、ふつうの請求書は読み込めます。',
      },
      {
        id: 'nonet',
        label: 'パーサーの呼び出しに、ネットワークからの読み込みを禁じるオプション（XML_PARSE_NONET）を足す',
        correct: false,
        explanation: 'サーバの中のファイルは、ネットワークを通らずに開けます。file: で始まる場所や、場所だけを書いた指定は止まりません。',
      },
      {
        id: 'block-word',
        label: '請求書に「/etc/app/config」という文字があったら、読み込みを断る',
        correct: false,
        explanation: 'ほかのファイルの場所を書かれると、そのまま読まれます。場所の書き方も 1 つではありません。',
      },
    ],
  },
];

export const DEBRIEF: DebriefDef = {
  cause:
    'メモの取り込みが、XML のパーサー（libxml2）を、実体を置き換えるオプション XML_PARSE_NOENT だけを付けて呼び出していました。このオプションを付けると、libxml2 は、XML の中に SYSTEM で書かれた場所の資源（外部実体）も読みに行きます。取り込む XML を書いた人が、サーバに読ませるファイルを選べました。',
  defenseRationale:
    'パーサーの呼び出しに XML_PARSE_NO_XXE を足すと、libxml2 は外部実体を読みません。XML の外に置いた宣言のファイルも読みません。文書の中で決めた実体は、今までどおり置き換わります。XML_PARSE_NONET はネットワークからの読み込みを禁じるだけで、サーバの中のファイルは止まりません。この課題のパーサーは本物の libxml2（2.15.1）です。サーバの中のファイル（/etc/hostname と /srv/memo/.env）は、教材がメモリの中に作った架空のもので、実際のサーバでは本物のファイルがこれに当たります。',
  takeaways: [
    '自分のコードで XML のパーサーを呼んでいるところを探し、渡しているオプションを確かめる',
    'libxml2 では、XML_PARSE_NOENT が付いていると外部実体も読みに行く。名前は「実体なし」に見えるが、意味は「実体を置き換える」',
    '外から受け取る XML を読むときは、XML_PARSE_NO_XXE を付ける。XML_PARSE_NONET では、サーバの中のファイルは止まらない',
    'この課題の取り込みでは、XML_PARSE_NOENT を外すだけでも、外部実体は読まれなくなる（libxml2 2.15.1 で確かめた）',
    '読ませる場所の書き方は 1 つではない。特定の場所や文字を断るのではなく、パーサーに読ませない',
  ],
};
