# PatchQuest

ブラウザ上で動く教材アプリに、よくあるアプリケーション脆弱性を独立した課題パックとして注入する学習プラットフォームです。仕様は [docs/spec.md](docs/spec.md) を参照してください。

## 公開版を使う

インストールなしで試すには、PC版の Chrome で <https://ysj101.github.io/patchquest/> を開きます。

- ローカル版と同じビルド成果物を GitHub Pages で静的に配信しているだけで、サーバー側の処理や外部 API はありません。
- 課題へ直接入る URL は、末尾に `#/missions/<課題ID>` を付けます（例：<https://ysj101.github.io/patchquest/#/missions/idor>）。課題を開いているときのアドレス欄の URL をそのまま共有できます。
- 進捗はローカル版と同じくブラウザの中（IndexedDB）にだけ保存され、利用履歴を外部に送信しません。消すときは課題一覧の「設定」にある「進捗をすべて削除」か、ブラウザで `ysj101.github.io` のサイトデータを削除します。
- main ブランチへの反映時に [.github/workflows/pages.yml](.github/workflows/pages.yml) が自動で配信し直します。PR ごとのプレビューはありません。
- オフラインで使う、または配信先に依存せずに手元で動かすときは、次のローカル版を使います。

## ローカル版を使う

配布用の ZIP（`pnpm run package` で `release/` に作成）を展開し、展開したフォルダで localhost 限定の静的サーバを起動して、PC版の Chrome で開きます。

```sh
python3 -m http.server 8000 --bind 127.0.0.1   # Windows は py -m http.server 8000 --bind 127.0.0.1
# ブラウザで http://127.0.0.1:8000/ を開く
```

- 動作を確認したブラウザ：Google Chrome 154（macOS）。Edge など他のブラウザは対象外です。
- `index.html` をダブルクリックして開く方法（`file://`）では動きません。
- 起動後はインターネット接続は不要です。外部への通信は行いません。
- 進捗の JSON は形式に版があり、版が上がっても前の版のファイルを達成印を保ったまま読み込めます。
- 進捗はブラウザの中（IndexedDB）にだけ保存されます。消すときは課題一覧の「設定」にある「進捗をすべて削除」か、ブラウザで `127.0.0.1` のサイトデータを削除します。
- 一覧と演習画面の「設定」で、動き（アニメーション）のオン／オフを選べます。初期値は OS の設定に従います。設定はこのブラウザに保存され、進捗ファイルには含まれません。
- 検証結果と振り返りの「安全化状況」は、この課題の検証で実行して判定できたテストの合格数から計算し、修正前後と改善履歴を示します。検証した範囲外の安全性や、本番で使える安全性を意味しません。
- XP はステージ到達と、条件を変えた再挑戦への報酬です。達成印の判定は変わりません。保存した XP は演習の記録と照合し、合わない場合は記録から計算し直します。
- 実績と称号は保存した演習記録から機械的に判定します。解除日時も記録から照合し、ヒントや解法を見ても減点はありません。

配布物に同梱する手順書は [docs/local-readme.md](docs/local-readme.md) です。

## 開発

Codex で実装と独立したレビューを行う手順は [docs/pstack.md](docs/pstack.md) を参照してください。

必要なもの：Node.js 22（22.15 以上。機械の状態の圧縮に使う）、pnpm 11（`corepack enable pnpm` で package.json の `packageManager` の版が使われます）、Python 3、PC版 Chrome。

```sh
pnpm install            # 依存のインストールと Git フックの有効化（依存のビルドは pnpm-workspace.yaml の allowBuilds で制御）
pnpm run build          # dist/ に静的成果物を生成する（DOM 安全性・依存の境界・外部参照も検査）
pnpm run serve          # http://127.0.0.1:8000/ で dist/ を配信
pnpm run typecheck      # 型検査
pnpm test               # ユニットテスト
pnpm run test:e2e       # ビルドしてから Chrome で E2E テスト（本物の Linux を起動するテストは、ほかのテストのあとに 1 件ずつ。パックの出荷前検証は含まない）
pnpm run verify:packs   # 同梱パックの出荷前検証（基準・レシピ・対策が期待どおりか。パックごとに 1 件のテスト）
pnpm run package        # 配布用の ZIP を release/ に作る
pnpm run test:dist      # ZIP を展開して localhost で開き、Chrome で確かめる
node scripts/check-dom-safety.mjs  # 学習UIが HTML として挿入する API を使っていないか（ビルドでも実行）
```

演習用の機械（本物の Linux を動かす課題で使う）の配布物は、ビルドとユニットテストの前に `.machine/` へ自動で作ります（`node scripts/build-machine.mjs` でも作れます）。初回は、Alpine Linux の最小構成・sudo・git・ssh-keygen・カーネルと v86 の BIOS を、版とハッシュを固定して取得します（約 35MB。取得したものは `.machine/cache/` に残し、次からは取りに行きません）。取得元は、このリポジトリのリリース（[machine-sources-1](https://github.com/ysj101/patchquest/releases/tag/machine-sources-1)）に保管したものです。Alpine Linux の配布元から古い版が消えても、ビルドできます。版を上げる手順は [docs/machine-sources.md](docs/machine-sources.md) にあります。取得するのはこのときだけで、配布物は実行時に外へ取りに行きません。

### 品質ゲート

`pnpm install` の `prepare` は `hooks:install` を呼び、`.githooks` を有効にします。既存の pre-commit 品質ゲートも動きます。pre-commit のユニットテストは、stage したファイルに関係するものだけを走らせます（`scripts/test-related.mjs`。設定・依存・`tests/support/`・機械の配布物など、import からたどれない変更のときは全件）。演習用の機械（本物の Linux）を起動するテスト（`*.machine.test.ts`）は、時間がかかるので pre-commit では走らせません。全体は `pnpm run check` と CI（`pnpm run check:ci`）で確かめます。Git 管理外や Git 設定を書けない環境でもインストールは続行します。

#### コミットと PR のメールアドレス保護

公開リポジトリに個人のメールアドレスを残さないため、コミットの author / committer のメール欄、コミットメッセージ全文、PR の題名と本文に **許可リスト以外のアドレスが入っていたら失敗** します。ファイルの中身は調べません。判定は末尾一致で、既定の許可リストは `@users.noreply.github.com`・`noreply@github.com`・`noreply@anthropic.com` です（`EMAIL_ALLOWLIST` 環境変数で差し替え可）。一致したアドレスは `@` より前を伏せて表示します。

- **ローカル**: `pnpm install` の `prepare` が `.githooks/` を有効にし、`commit-msg` フックが作成前のコミットを止めます。黙って書き換えることはしません。
- **CI**: 既存の CI ワークフローの `品質ゲート・ビルド` ジョブの最初のステップとして同じ検査を実行します。失敗するとこのジョブが落ちます。squash merge のメッセージも main への push 時に検査します。

```sh
scripts/check-email-privacy.sh                    # origin/main..HEAD
scripts/check-email-privacy.sh BASE_SHA..HEAD_SHA # 任意の範囲
PR_TITLE='変更の題名' PR_BODY='変更の説明' scripts/check-email-privacy.sh
```

このフックはこのリポジトリだけを守ります。全リポジトリをまとめて守るには、GitHub の Settings → Emails で「Keep my email addresses private」と「Block command line pushes that expose my email」を有効にし、Git に `git config --global user.useConfigOnly true` を設定してください。

`pnpm run check` で次をまとめて実行します。作業の約束事は [AGENTS.md](AGENTS.md) を参照してください。

```sh
pnpm run typecheck          # 型検査（TypeScript 7）
pnpm run lint               # ESLint：関数の大きさ・複雑さ、型の安全性、層の依存の向き（platform の内側を含む）、循環参照
pnpm run check:boundaries   # 課題同士・プラットフォームと課題の依存の境界、コアでの課題 ID の分岐（ビルドでも実行）
pnpm run check:duplication  # jscpd：origin/main になかった重複コードがあれば失敗
pnpm run check:unused       # knip：使われていないファイル・export・依存
pnpm run test:unit          # ユニットテスト（演習用の機械を起動するものを除く）
```

演習用の機械（本物の Linux）を起動するユニットテスト（`*.machine.test.ts`）とカバレッジの下限は、手元の負荷と時間を減らすために `check` から外してあります。`pnpm run check:ci` は、上の検査に加えて、カバレッジの下限（`pnpm run test:coverage`）と、機械を起動するパックの出荷前検証（`pnpm run test:machine-packs`）を確かめます。機械のテストは、ほかのテストのあとに 1 ファイルずつ走ります。CI は、この 2 つを main へのマージ後にだけ走らせます。機械や Linux 端末を変えたときは、PR を出す前に、手元で `pnpm run check:ci` を走らせます。

- 導入時点で残っていた lint 違反は `eslint-suppressions.json` に件数ごと記録してあり、増えたときだけ失敗します。直したら `pnpm run lint:prune` で記録を減らします。
- `pnpm run audit:duplication` は重複を git blame 付きで一覧し、`report/` に HTML を出します（定期的に眺める用。毎週 CI でも作ります）。
- ESLint（typescript-eslint）は TypeScript 7 の API にまだ対応していないため、`typescript` は TypeScript 6 の API 互換パッケージ（`@typescript/typescript6`）を指し（pnpm-workspace.yaml の catalog。依存パッケージの分も overrides で揃える）、型検査の `tsc` は `@typescript/native`（TypeScript 7）を使います。

push（main）と PR ごとに、GitHub Actions（`.github/workflows/ci.yml`）が次を実行します。
- 品質ゲート（`pnpm run check` と同じ検査）とビルド（DOM 安全性・依存の境界・外部参照の検査を含む）
- 配布物の確認

main へのマージ後（push）だけ、次も実行します。
- 機械を起動するユニットテストとカバレッジの下限（`pnpm run test:coverage`）、機械を起動するパックの出荷前検証（`pnpm run test:machine-packs`。パックを組に分けて、別のランナーで並べる）
- Chrome の E2E（機械を使わないもの・使うものを別のジョブで。機械を使うものは、組に分けて別のランナーで並べる）、パックの出荷前検証（パックごとに別のジョブ）

機械を起動するテスト・カバレッジの下限・E2E・出荷前検証は、マージ後の CI で確かめます（手元で通すのは `pnpm run check`）。落ちると Issue が自動で作られます。公開サイト（GitHub Pages）は、これらが通ったあとに配信します。出荷前検証のジョブはテストの一覧から作るので、パックを足しても ci.yml を直す必要はありません。

課題パックの作り方は [docs/pack-authoring.md](docs/pack-authoring.md) を参照してください。

## ディレクトリ構成

| ディレクトリ | 内容 |
| - | - |
| platform/ | 共通UI、実行制御、評価、保存 |
| runtimes/browser/ | ブラウザ用 RuntimeAdapter |
| apps/memo/ | 教材アプリ「メモ帳」と交換フック |
| apps/portal/ | 教材アプリ「社内ポータル」と交換フック。画面を、Service Worker が返す本物の HTTP 応答として出す（HTTP の応答で起きる問題を扱う課題の土台） |
| apps/shell/ | 教材アプリ「擬似シェル」と「Linux 端末」（`linux/`。本物の Linux を WASM のエミュレータで動かす）、交換フック（ターミナルで設定を調べて直す課題の土台） |
| missions/ | 課題パック。開発用の固有テストと検証データは各パックの `__tests__/` |
| catalog/ | 同梱パックの登録 |
| vendor/ | リポジトリに入れてある、ビルド済みの同梱物（正規表現エンジン PCRE2。[docs/pcre2-wasm.md](docs/pcre2-wasm.md)） |
| tests/ | 共通のユニットテスト（tests/unit）と E2E テスト（tests/e2e）、テスト用の部品（tests/support） |
| scripts/ | ビルドと検査のスクリプト、効果の検証の集計（`pnpm run metrics`。[docs/evaluation-metrics.md](docs/evaluation-metrics.md)） |

## 依存ソフトウェアのライセンス

| 名前 | 用途 | ライセンス |
| - | - | - |
| SQLite（`@sqlite.org/sqlite-wasm` に同梱） | 教材アプリのデータベース（配布物に同梱） | パブリックドメイン |
| `@sqlite.org/sqlite-wasm` | SQLite の WebAssembly 版ラッパー（配布物に同梱） | Apache License 2.0 |
| libxml2 2.15.1（`libxml2-wasm` に同梱） | XML のパーサー（ベータ版の課題「XML の取り込みで、サーバのファイルが混ざるのを防ぐ」で使う。配布物に同梱） | MIT |
| `libxml2-wasm` 0.7.2 | libxml2 の WebAssembly 版とラッパー（配布物に同梱。ライセンスの全文は `assets/libxml2.LEGAL.txt`） | MIT |
| Zod 4.6.7（`zod/mini`） | 教材アプリが、データベースの行と応答の本文の形を確かめる（配布物に同梱。ライセンスの全文は `assets/zod.LEGAL.txt`） | MIT |
| PCRE2 10.49（公式のソースから WebAssembly にビルドしたもの。`vendor/pcre2/`） | 教材アプリの入力チェックの正規表現エンジン（配布物に同梱） | BSD-3-Clause WITH PCRE2-exception |
| v86 | 演習用の機械（x86 のエミュレータ。配布物に同梱） | BSD-2-Clause |
| SeaBIOS rel-1.16.2 と、その VGA BIOS（v86 のリポジトリにあるビルド済みのもの） | 演習用の機械の BIOS（配布物に同梱） | LGPL-3.0 |
| Linux カーネル 6.18.64（Alpine Linux の `linux-virt`） | 演習用の機械の中身（起動を済ませた状態として配布物に同梱。以下同じ） | GPL-2.0 |
| BusyBox 1.37.0・apk-tools 3.0.9・pax-utils 1.3.9（scanelf）・alpine-baselayout 3.7.2 | Alpine Linux 3.24.4 の最小構成 | GPL-2.0 |
| musl 1.2.6 | Alpine Linux 3.24.4 の最小構成 | MIT（musl-utils の一部は BSD-2-Clause・GPL-2.0 以降） |
| OpenSSL 3.5.9（libcrypto・libssl） | Alpine Linux 3.24.4 の最小構成 | Apache License 2.0 |
| ca-certificates 20261020・Alpine Linux の署名鍵とリリース情報 | Alpine Linux 3.24.4 の最小構成 | MPL-2.0 / MIT |
| sudo 1.9.17p2・zlib 1.3.2 と 1.4 | 演習用の機械の中身（zlib 1.3.2 は最小構成、ほかは足したパッケージ） | ISC ほか（sudo）/ Zlib |
| git 2.54.1（本体だけ。通信する部品は入れていない） | 演習用の機械の中身（足したパッケージ） | GPL-2.0（一部は LGPL-2.1 以降） |
| PCRE2 10.49・OpenSSH 10.3p1（ssh-keygen だけ） | 演習用の機械の中身（足したパッケージ） | BSD-3-Clause / BSD ほか（OpenSSH） |
| Vim 9.2.1352・ncurses 6.6（libncursesw と端末の定義）・pixman 0.46.4 | 演習用の機械の中身（足したパッケージ。端末で `vi` と打つと開くエディタと、それが使うライブラリ） | Vim / X11 / MIT |
| esbuild・Vitest・Playwright・TypeScript | 開発時のビルドとテスト（配布物には含まない） | MIT / Apache License 2.0 |
| ESLint・typescript-eslint・eslint-plugin-import-x・eslint-import-resolver-typescript・globals・jscpd・knip | 開発時の静的検査（配布物には含まない） | MIT / ISC |
| eslint-plugin-sonarjs | 開発時の静的検査（配布物には含まない） | LGPL-3.0 |

演習用の機械に入っているソフトウェアの一覧は、実物（最小構成のパッケージのデータベースと、足したパッケージの情報）と照合してあります（`scripts/machine-licenses.mjs`。`tests/unit/machine-licenses.test.ts` が、版を上げたときの食い違いを止めます）。配布物には、この一覧・ソースコードの入手先・ライセンスの全文を `assets/linux-machine.LEGAL.txt` として同梱します。

正規表現エンジン PCRE2 は、公式のソースから自分でビルドしたものを同梱します（[docs/pcre2-wasm.md](docs/pcre2-wasm.md)）。配布物には、版・ソースコードの入手先・ライセンスの全文を `assets/pcre2.LEGAL.txt` として同梱します。

GPL・LGPL・MPL のソフトウェアに対応するソースコード（上流のソースと、Alpine Linux のビルド定義）は、このリポジトリのリリース [machine-sources-1](https://github.com/ysj101/patchquest/releases/tag/machine-sources-1) に、バイナリと一緒に置いてあります。

効果音は初期値オフです。設定で音量とオン／オフを変更でき、同梱コードで合成するため外部通信は行いません。
