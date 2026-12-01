# Issue #279：課題 `open-redirect` に、学習者としての確認で見つかった問題を直す

題材と解き方は変えない。直すのは、基盤（`http-pages`）の失敗の知らせ方と、学習者に見える文。

## 直すもの

- Service Worker を登録できないと、理由が出ないまま教材アプリが白紙になる。
  - 演習環境を始めるとき（`BrowserRuntimeAdapter.start`）に、ページを返すアプリでは Service Worker が動き出すまで待つ。失敗は開始前チェックの「演習環境の準備」に出る。
  - 登録を断られたときの文を、原因になる設定と直し方が分かる日本語にする（`runtimes/browser/pages/registration.ts`）。ブラウザが出した理由は、最後に添える。
- `//` を含むパスのページで、相対リンクの `../` が 1 つ足りない（`runtimes/browser/pages/document.ts`）。パスの `/` の数で深さを数える。
- 調べ方の「開発者ツールでも見る」の文を、実際に見える応答に合わせる（`missions/open-redirect/learning.ts`）。
- `Location` が `javascript:` などのときの 502 を、理由とトップへ戻るリンクのあるページにする（`runtimes/browser/pages/service-worker.ts`）。
- サインイン済みの人に出すサインインの画面の案内を変える（`apps/portal/pages.ts`）。

## 直さないもの

- `https://` のない `evil.example` が 404 になること。相対パスとして読むのは本物のブラウザと同じで、404 のページから一覧へ戻れる。
- 画面の表示に失敗したときの知らせが読み上げだけであること（`platform/ui/app.ts`）。学習UIの側で、課題をまたぐ。
- Issue の「確かめていないこと」（開発者ツールの画面での見え方、`pages-sw.js` の入れ替わり）。

## 確かめ方

- `pnpm run check`。
- 製品ビルドを Chrome で開き、Service Worker を登録できる場合とできない場合の両方で、課題 `open-redirect` と `csp` を始める。
- 相対リンクは、新旧の実装を生成したパスで並べて比べ、ブラウザと同じ URL の解析で行き先を確かめるテストを残す。
