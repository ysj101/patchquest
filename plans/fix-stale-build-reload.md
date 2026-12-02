# 配布の更新をまたいだページで、読み込み直しを案内する（Issue #309）

## 起きていること

配布の更新より前に開いたページが、更新後の Worker（`assets/runtime-worker.js`）を読むと、画面側と Worker が別のビルドになる。教材アプリの版が上がっていると、Worker が「教材アプリ … は登録されていません」を返し、開始前の確認が「システムのエラー」で止まる。「もう一度試す」では直らず、ページを読み込み直すと直る。

経路：`platform/orchestrator/start.ts`（画面側のカタログの版を記録に入れる）→ `runtimes/browser/adapter.ts` の `startWorker`（ファイル名が固定の Worker を取りに行く）→ `runtimes/browser/engine.ts` → `runtimes/browser/registry.ts` の `findApp`（版が完全に一致するアプリを探す）。

## 方針

版の食い違いを個別に拾うのではなく、「画面側と Worker は同じビルドである」という前提そのものを確かめる。

1. `scripts/build.mjs` が、ビルドのたびに識別子を作り、`PATCHQUEST_BUILD_ID` として、すべてのスクリプトに埋め込む。
2. 画面側は、Worker のスクリプトの URL に、自分の識別子をクエリで付ける（`runtimes/browser/build.ts` の `workerScriptUrl`）。クエリを付けるので、ブラウザに残っている別のビルドの Worker を使い回すこともなくなる。
3. Worker は、自分の URL のクエリと自分の識別子を比べる（`isSameBuild`）。違えば、どの呼び出しにも `stale-build` のエラーを返す。クエリのない起動（この修正より前のページ）も、違うものとして扱う。
4. 画面側（`BrowserRuntimeAdapter`）は、`stale-build` を受けたら `onStaleBuild` を呼ぶ。学習UIは、「PatchQuest が新しくなりました」のダイアログと「読み込み直す」のボタンを出す。自動では読み込み直さない。

URL の組み立てと比較は、DOM にも Worker にも触れない関数として `runtimes/browser/build.ts` に置き、ユニットテストで確かめる。Worker と画面をつないだ動きは E2E で確かめる（Worker の応答を、別の識別子に書き換えて返す）。

## 選ばなかった案

- ファイル名に内容のハッシュを付ける：GitHub Pages は配布のたびに古いファイルを消すので、古いページは 404 で止まり、結局この案内が要る。
- 識別子をビルドの中身から作る：中身が同じ配布では案内を出さずに済むが、識別子を埋め込んだあとの中身から識別子を作ることになり、ビルドが複雑になる。まずはビルドごとの識別子にする。

## 範囲の外

- Worker 以外の配布物（`preview.html`・演習用の機械の配布物・`libxml2.js`）と画面側の食い違いを見つけること。
- 配布の更新を、Worker を起動する前に見つけること（開いているだけのページには知らせない）。

## 確かめ方

- `pnpm run check`
- `tests/unit/build.test.ts`（URL の組み立てと比較）
- `tests/e2e/stale-build.spec.ts`（同じビルドなら課題が始まる。Worker が別のビルドなら、案内が出て、読み込み直すと始まる）
