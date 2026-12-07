# PatchQuest（ローカル版）

学習用に脆弱性を注入した架空のサービスで、アプリの事故を調べて、直して、確かめる練習をする教材です。演習はすべてこのパソコンのブラウザの中で動き、インターネットには接続しません。

## 必要なもの

- PC版の Google Chrome（動作を確認した版：Chrome 154）。Edge など他のブラウザは対象外です
- 静的なファイルを配信する仕組み。以下では Python 3 を使います（`python3 --version` で確認できます）

## 起動のしかた

1. この ZIP を展開します。
2. 展開してできたフォルダ（`index.html` が入っているフォルダ）でターミナルを開きます。
3. 次のコマンドを実行します。
   - macOS・Linux：`python3 -m http.server 8000 --bind 127.0.0.1`
   - Windows：`py -m http.server 8000 --bind 127.0.0.1`
4. ブラウザで <http://127.0.0.1:8000/> を開きます。

`index.html` をダブルクリックして開く方法（`file://`）では動きません。必ず上の手順で開いてください。

終わるときは、ターミナルで Ctrl + C を押します。

## うまく動かないとき

- 8000 番ポートで「アドレスは既に使用されています」と表示されたら、次のコマンドで 8001 番ポートを使って起動します。
  - macOS・Linux：`python3 -m http.server 8001 --bind 127.0.0.1`
  - Windows：`py -m http.server 8001 --bind 127.0.0.1`

  起動したら、ブラウザで <http://127.0.0.1:8001/> を開きます。
- 画面が真っ白のまま：ブラウザが Chrome か、`http://127.0.0.1:...` で開いているかを確かめます。
- 古い Python で WASM の読み込みに時間がかかる：動作は続きます。Python 3.10 以降をおすすめします。

## 進捗とデータ

- 進捗（達成印や記録）は、このブラウザの中にだけ保存されます。外部へは送りません。
- 別のブラウザや別のポート番号で開くと、進捗は引き継がれません。課題一覧の「設定」にある「進捗を書き出す」で保存したファイルを、移した先の「設定」で「進捗を読み込む」と移せます。
- 消すとき：課題一覧の「設定」にある「進捗をすべて削除」を使うか、ブラウザの設定で `127.0.0.1` のサイトデータを削除します。
- 演習の途中で画面を閉じると、教材アプリのデータは初期化されます（達成印・適用した対策・ヒントの利用は残ります）。

## 注意

- 教材のサービスとデータはすべて架空です。実在のサービスの診断結果ではありません。
- 演習の合格は、学習の記録です。成績や資格の証明ではなく、本番のサービスを公開してよいことも示しません。
- 学んだ攻撃の手順を、許可のないサービスに試してはいけません。

## 同梱しているソフトウェア

- SQLite（パブリックドメイン）と、その WebAssembly 版のラッパー `@sqlite.org/sqlite-wasm`（Apache License 2.0）。ライセンスの全文は `assets/runtime-worker.js.LEGAL.txt` を参照してください。
- XML のパーサー libxml2（MIT）と、その WebAssembly 版のラッパー `libxml2-wasm`（MIT）。ライセンスの全文とソースコードの入手先は `assets/libxml2.LEGAL.txt` を参照してください。
- 値の形を確かめるライブラリ Zod（MIT）。ライセンスの全文とソースコードの入手先は `assets/zod.LEGAL.txt` を参照してください。
- 正規表現エンジン PCRE2 10.49（BSD-3-Clause WITH PCRE2-exception）。`assets/pcre2.wasm` は、PCRE2 の公式のソースコードを WebAssembly にビルドしたものです。ソースコードの入手先とライセンスの全文は `assets/pcre2.LEGAL.txt` を参照してください。
- 演習用の機械（ブラウザの中で動く Linux）：エミュレータ v86（BSD-2-Clause）、SeaBIOS とその VGA BIOS（LGPL-3.0）、Linux カーネル（GPL-2.0）、Alpine Linux 3.24.4 の最小構成（BusyBox・apk-tools・pax-utils・alpine-baselayout は GPL-2.0、musl は MIT、OpenSSL は Apache License 2.0、ca-certificates は MPL-2.0 ほか）、sudo（ISC ほか）、zlib（Zlib）、git（GPL-2.0。一部は LGPL-2.1 以降）、PCRE2（BSD-3-Clause）、OpenSSH の ssh-keygen（BSD ほか）、Vim（Vim License）、ncurses（X11）、pixman（MIT）。`assets/linux.state.zst` は、これらを起動した状態を保存したものです。版ごとの一覧とライセンスの全文は `assets/linux-machine.LEGAL.txt` を参照してください。
- GPL・LGPL・MPL のソフトウェアに対応するソースコードは、https://github.com/ysj101/patchquest/releases/tag/machine-sources-1 から入手できます（上流のソースと、Alpine Linux のビルド定義。ファイル名は `assets/linux-machine.LEGAL.txt` の一覧にあります）。そのほかのソースコードは、Alpine Linux（https://alpinelinux.org/）と v86（https://github.com/copy/v86）の配布元から入手できます。
