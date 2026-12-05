# apps/memo

教材アプリ「メモ帳」。安全な基準実装（状態 S）を不変のまま保持し、課題パックはフックの実装だけを切り替える（spec §6）。

| ファイル | 内容 |
| - | - |
| `server.ts` | 教材ロジック（`/api/me`（表示名の変更は `profile.ts`）、`/api/memos` の CRUD、`/api/pages`（共有ページとコメント）、`/api/search`（自分のメモの検索）、`/api/import`（XML からのメモの取り込み））。主体はセッションから解決し、リクエストの値は使わない |
| `hooks.ts` | 交換点と基準実装。`memo.read.authorize`（ID 指定の取得と認可）、`memo.search.query`（検索クエリの組み立て。値はバインドし所有者条件を付ける）、`comment.render`（コメントの描画。画面側、textContent）、`memo.title.validate`（保存するタイトルの文字数の検証）、`memo.create.owner`（作るメモの持ち主を決める。基準はセッションの利用者で、要求の本文の `ownerId` は見ない）、`memo.title.input`（作成・編集画面のタイトル入力欄の上限。画面側）、`memo.detail.neighbors`（詳細画面の「前のメモ」「次のメモ」の移動先。画面側、自分のメモの中から選ぶ）、`profile.name.validate`（変更する表示名の入力チェック。基準は `profile.ts` の正規表現）。`profile.name.failure`（表示名の保存をデータベースが断ったときに、利用者へ返す応答を作る処理。基準は、決まった文だけを返し、くわしい内容を観測イベント `sql.error` に残す）。`stamp.message.accept`（「スタンプを送る」画面に届いたメッセージを、スタンプとして受け入れるかを決める。画面側、送り主の窓がスタンプの部品のときだけ受け入れる）。`memo.import.parse`（取り込む XML を libxml2 に渡す処理。実体は置き換え、外部実体と外部の DTD は読まない）。いずれも契約 1 |
| `hook-points.ts` | 交換点の札（`Hook`）。実装は札の `implement` で作り、教材ロジックと画面は札で取り出す（`ctx.hook(READ_MEMO)` など） |
| `jwt.ts` | ログイントークン（JWT、RFC 7519）の組み立てと読み取り、HS256（HMAC-SHA256）の署名と検証。WebCrypto（`crypto.subtle`）で行う |
| `token.ts` | ログイントークンの発行（`POST /api/token`。ログインが要る）と、トークンでメモを取り出す要求（`POST /api/token/memos`。セッションを見ず、本文の `token` で利用者を決める）。受け付けてよいかは交換点 `memo.token.verify`（契約 1、非同期）が決め、基準実装は鍵で署名を計算し直して比べる |
| `token-view.ts` | 画面「ログイントークン」。発行したトークンを 3 つの部分に分けて元の文字を示し、中身を書き換えて送れる（読む・書き換えるのに鍵は使わない） |
| `token-scenario.ts` | ログイントークンの共通テストと、課題パックと共用する手順の部品 |
| `profile.ts` | 表示名の変更（`PUT /api/me`）と、その入力チェックの交換点 `profile.name.validate`（契約 1）の型・基準の正規表現。正規表現は、正規表現エンジン PCRE2（`ctx.regex`）で照合する。エンジンが処理の上限（match limit。アプリの宣言で 1,000,000）に達したら、名前を変えずに 503 を返す。表示名は、ほかの利用者と重ねられない（`users.name` の UNIQUE 制約）。重なる保存は SQLite が断り、そのときの応答は交換点 `profile.name.failure`（契約 1）が作る |
| `fixtures.ts` | seed から架空の利用者（alice・bob・carol）とメモ、ログイントークンの署名の鍵を作る `memo.default` |
| `import.ts` | メモの取り込み。XML を libxml2 で解析し、`<memos>` の中の `<memo>`（`<title>` と `<body>`）を、取り込んだ利用者のメモとして保存する。パーサーが外部の資源として読めるのは、初期データが作ったサーバの中のファイル（架空。`server_files`）だけ |
| `import-xml.ts` | 取り込みで使う XML の見本と、サーバの中のファイル（架空）の場所 |
| `import-failure.ts` | XML を解析できなかったときに、利用者へ示す文。libxml2 の英語の文に、よくある原因の説明を日本語で添える |
| `import-tests.ts` | 取り込みの、アプリ共通のテスト |
| `tests.ts`・`profile-tests.ts` | アプリ共通のテスト。基準実装ではすべて通る。表示名のテストは `profile-tests.ts` |
| `view.ts` | 隔離 iframe 内の画面。教材データは textContent で表示する。コメント本文は交換点 `comment.render` が描き、描画後の文字列（`text`）と、ブラウザがその場所の要素から書き戻した HTML（`html`）を `comment.rendered` として記録する |
| `stamp-view.ts` | 「スタンプを送る」画面（`/pages/<ID>/stamps`）と、そこへ iframe で埋め込む 2 つのページ（スタンプの部品・広告）。埋め込むページは別の文書・別のオリジンで動き、画面とは本物の `postMessage` でやり取りする。開いたときは、メモ帳の見出しとメニューを送って、画面の先頭（「← 共有ページへ戻る」）から見せる。スタンプを書き込んだときは、書き込んだ一覧が見えるところまで送る（どちらも、教材アプリの枠の中だけを送る）。経路に `?press=picker`・`?press=ad` を付けると、その枠が開いた直後にメッセージを 1 回送る（自動テスト用） |

観測イベント：`authz.decision`（認可の判断）、`validation.failed`（入力検証の失敗）、`sql.query`（検索のクエリ形・バインド値・返却行の所有者）、`sql.error`（検索クエリの失敗と、表示名の保存の失敗：実行しようとした文・値・SQLite が返したエラーの文）、`comment.rendered`（画面に出たコメントの文字列と、ブラウザが組み立てた HTML）、`regex.match`（正規表現の照合：エンジン・パターン・入力・結果・パターンの項目を試した回数・処理の上限。回数は PCRE2 の callout の回数で、後戻りの回数そのものではない）、`token.checked`（トークンを受け付けたか・断ったかと、署名が鍵で計算した値と合うか）、`message.received`（「スタンプを送る」画面に届いたメッセージの中身・送り主の窓・`event.origin`・受け入れたか）、`xml.parse`（取り込みでパーサーに渡したオプション・パーサーが求めた資源の URI・渡したバイト数）、`dom.marker`（画面での実行マーカー）、`app.error`（例外）。
