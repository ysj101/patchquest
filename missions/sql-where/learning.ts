// 課題「検索の結果に、関係ないメモが混ざるのを直す」の仕組みの例・調べ方・操作のしかた・ヒント・解法・理解確認・振り返り。
// 5 分ほどの短い課題なので、理解確認は 1 問にする。SQL は SQLite のもの
import type { ApproachDef, DebriefDef, HintDef, TransferQuestion, WorkedExample } from '../../platform/contract';

export const WORKED_EXAMPLE: WorkedExample = {
  title: '表から、行を取り出す',
  steps: [
    'データベースの表は、行と列でできています。メモの表 `memos` は、1 行が 1 件のメモです。列は `id`・`owner_id`・`title`・`body` です。',
    '`SELECT id, title` は、どの列を取り出すかを決めます。`FROM memos` は、どの表から取り出すかを決めます。',
    '`WHERE` は、どの行を取り出すかを決める条件です。`WHERE owner_id = 5` なら、持ち主の ID が 5 の行だけが返ります。',
  ],
  takeaway: '返る行は、`WHERE` に書いた条件で決まります。',
};

/** 文と行を、自分の目で見くらべるところまでの調べ方。直し方には触れない */
export const APPROACH: ApproachDef = {
  cards: [
    {
      title: '「週報」で検索する',
      observe: '表示を alice にして、操作「言葉で検索する」で「週報」を送る。観測ログの行を開き、応答の `results` に出た行を見る。',
      note: '`results` の 1 件が表の 1 行。`id`・`ownerId`・`title` が列。',
    },
    {
      title: '実行された SQL を読む',
      observe: '同じ行の「起きたこと」で、観測ログの「SQL」を読む。`SELECT`・`FROM`・`WHERE` に分け、`WHERE` に何が書いてあるかを見る。',
      note: '`?` は、あとから入れる値の場所。「バインド値」が、順に入る。',
    },
    {
      title: 'ほかの言葉で見くらべる',
      observe: '「見つからない言葉」を送り、返る行を「週報」のときと見くらべる。行が同じなら、検索の言葉は結果に効いているか。',
    },
  ],
};

/** 直したあとに、文と行がどう変わったかを見る。直す対象と直し方は書かない */
export const REPAIR_GUIDE: ApproachDef = {
  cards: [
    {
      title: '対策を選んで、差分を読む',
      observe: '対策の候補を選び、参考差分で `WHERE` がどう変わるかを読んでから適用する。不合格の候補も試せる。',
    },
    {
      title: '直したあとの SQL を読む',
      observe: '同じ言葉でもう一度検索し、観測ログの「SQL」を読む。`WHERE` とバインド値が、直す前とどう違うかを見る。',
      note: '`ESCAPE` の部分は、読み飛ばしてよい。`%` や `_` を、文字として探すための印。',
    },
    {
      title: '「週報」と「進捗」を送る',
      observe: '「週報」と「進捗」（本文にだけある言葉）を送る。返る行がどう変わったかを見る。',
    },
  ],
};

export const HINTS: HintDef[] = [
  { level: 1, text: '「週報」で検索しても、週報ではないメモが返ります。「見つからない言葉」では、何件返りますか。' },
  { level: 2, text: '観測ログの「SQL」の `WHERE` を読みます。バインド値に、検索の言葉は入っていますか。' },
  { level: 3, text: '`WHERE` に、検索の言葉の条件を足します。持ち主の条件は残します。条件は `AND` でつなぎます。' },
];

export const SOLUTION =
  '「検索の言葉の条件を、AND で足す」を使います。件数を絞っても、条件がなければ関係ない行は返ります。タイトルだけの条件では、本文にだけある言葉が探せません。';

export const TRANSFER_CHECK: TransferQuestion[] = [
  {
    id: 'shop-where',
    situation:
      '別の通販サイトの商品の一覧で、「本で、1000 円以下」を出したいのに、2000 円の本も出ます。実行された文は `SELECT name, price FROM products WHERE category = \'本\'` でした。',
    prompt: '探している行だけが返る直し方はどれでしょうか。',
    choices: [
      {
        id: 'and',
        label: '`WHERE category = \'本\' AND price <= 1000` にする',
        correct: true,
        explanation: '`AND` でつなぐと、両方の条件を満たす行だけが返ります。足りなかった「1000 円以下」の条件が、`WHERE` に入ります。',
      },
      {
        id: 'or',
        label: '`WHERE category = \'本\' OR price <= 1000` にする',
        correct: false,
        explanation: '`OR` は、どちらかを満たす行を返します。本ではない安い商品まで返ります。',
      },
      {
        id: 'limit',
        label: '文の最後に `LIMIT 3` を付ける',
        correct: false,
        explanation: '件数が減るだけで、条件は増えません。2000 円の本は、まだ返ることがあります。',
      },
      {
        id: 'hide',
        label: '画面で、1000 円より高い行を隠す',
        correct: false,
        explanation: '文が返す行は変わりません。画面を通さずに要求を送れば、2000 円の本も読めます。',
      },
    ],
  },
];

export const DEBRIEF: DebriefDef = {
  cause:
    '検索の SQL の `WHERE` に、持ち主の条件しかなく、検索の言葉の条件が抜けていました。返る行は `WHERE` の条件で決まるので、どんな言葉で探しても、自分のメモがすべて返りました。',
  defenseRationale:
    '足りないのは「言葉に合う行だけ」という条件です。`WHERE` に、その条件を `AND` で足します。件数を絞っても、条件の代わりにはなりません。`OR` でつなぐと、どちらかを満たす行が返ってしまいます。',
  takeaways: [
    '返る行が変なときは、実行された SQL を探す。Prisma は `new PrismaClient({ log: ["query"] })`、SQLAlchemy は `create_engine(url, echo=True)`、Django は `DEBUG` が `True` のときの `connection.queries` で、文が読める。Rails は開発のログに出る',
    'SQL は `SELECT`（どの列）・`FROM`（どの表）・`WHERE`（どの行）に分けて読む。ORM の `where` も同じ読み方でよい',
    '`WHERE` の条件を 1 つずつ数え、「この条件なら、この行が返る」と言ってみる。`AND` は両方を満たす行、`OR` はどちらかを満たす行',
    '件数を減らす・画面で隠すは、条件の代わりにならない。足りない条件を `WHERE` に書き足す',
    'この課題の観測ログの「SQL」は教材用の表示。実際のサービスでは、アプリやデータベースのクエリログがこれに当たる。対策を選ぶ操作も教材用で、実際には、コードの `WHERE` を書き直す',
  ],
};
