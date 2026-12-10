# pstack と独立した PR レビュー

Mac 上の実行環境で、実装とレビューを別々の Codex セッションとして起動する。どちらも同じ ChatGPT ログインを使う。利用枠を使い切ったり、ログインが失効したりした場合は、呼び出し元で停止として扱う。

PatchQuest のリポジトリ直下で専用環境を準備する。以下の版は配布元のタグ `v0.9.177` とコミット `12c312016126ccb7243fb2e8103580ffbb1e0dde` が一致することを確認したもの。

```sh
export CODEX_HOME="$PWD/.worktrees/pstack-codex-home"
mkdir -p "$CODEX_HOME"
codex plugin marketplace add michael-denyer/pstack-claude --ref v0.9.177
codex plugin add pstack@pstack-claude
codex login
codex login status
```

ログイン時は ChatGPT を選ぶ。実行サービスにも同じ `CODEX_HOME` の絶対パスを渡す。認証情報は専用環境に保存し、リポジトリに追加しない。

Issue ごとの作業コピーを用意し、そこで次のコマンドを実行する。依頼ファイルには合意済みの変更範囲と受入条件を書く。実装が終わったら変更をコミットする。

```sh
bash scripts/pstack-codex.sh implement /path/to/issue.md
bash scripts/pstack-codex.sh review /path/to/issue.md "$base_sha" "$head_sha"
```

`base_sha` は PR のマージ先のコミット、`head_sha` は PR の対象コミットの完全な識別子。レビューは対象コミットをチェックアウトした、追跡ファイルに変更のない作業コピーで起動する。二つの起動は会話を引き継がない。レビュー担当のファイル操作は読み取り専用とする。

出力は行ごとの JSON。呼び出し元は、レビュー結果を対象コミットと一緒に保存し、PR の先頭が変わったら再レビューする。プロセスが正常に終了しただけではレビュー合格と扱わない。マージの判定には、証拠付きの指摘が解決されていることと、同じコミットに対する必須 CI の合格が必要。

## Ready の Issue を自動で処理する

所有者は、自分の Issue の本文が以下の書式を満たしていることを確かめてから `Ready` ラベルを付ける。起票済みの Issue に付ける場合も同じ。

- `## 完了条件` は必須。この見出しで、何を確かめれば完了と言えるかを書く。
- `対象:` と `確認した課題:` は任意。`対象:` は実装の手がかりになるパスがあるときに本文の先頭に書く。複数の対象は半角のコンマで区切る。

対象は利用案内と、通常の画面操作やブラウザ実行環境の不具合。完了条件を満たすために必要な実装・テスト・文書は、`対象:` の記載にかかわらず、新規ファイルも含めて変更できる。画面の受入条件に対応する Playwright の検査は `tests/e2e/` に追加または更新する。

自動実装を動かす設定と依存を保護するため、`.github/`、`.githooks/`、`scripts/pstack-*`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`.machine/` の差分は取り込まない。リポジトリ外のパス、シンボリックリンク、実行権限の変更や実行可能ファイルの追加も拒否する。
課題の問題・解き方・教材の動作に関わる `missions/`、`catalog/`、`apps/` の変更は個別に扱う。画面の変更で壊れる `missions/<課題>/__tests__/*.spec.ts` の Playwright 検査だけは、確認内容を保つ範囲で更新できる。通信の実行、対策の適用、安全性の判定は学習結果に直結するため、`platform/ui/security-*` と `scripts/pstack-issues.py` の `MANUAL_UI` が示す画面も保護する。依頼の題名・本文に教材や安全性の判断が含まれる場合も個別に扱う。

```markdown
対象: platform/styles.css
確認した課題: csp, sql-where

## 完了条件

何を確かめれば変更が完了と言えるかを記す。
```

画面不具合を確認した課題は、任意の `確認した課題:` 行に課題 ID だけを半角コンマで区切って書ける。行は本文の先頭か `対象:` の直後に置く。この行は、変更範囲の判定や実装・レビューへの依頼には含めない。

Mac の実行環境で、専用の `CODEX_HOME`、認証済みの `gh`、`git`、`pnpm`、`node`、Chrome を使えるようにしておく。次のコマンドをユーザーの `launchd` から定期的に実行する。

```sh
python3 scripts/pstack-issues.py --state /path/to/private-state \
  --codex-home /path/to/private-codex \
  --machine-cache /path/to/patchquest/.machine/cache
```

状態の保存先は汎用の作業領域と分け、アクセスできる利用者を絞る。`--machine-cache` は既存の取得済みファイルを使う場合に指定する。常駐サービス用には、実行ファイル・状態や認証の保存先を macOS のユーザーサービスが読み取れる場所に置く。

実装後、呼び出し元は `pnpm run lint:prune` で不要になった抑制を整理し、最終差分を検査してコミットする。`pnpm run check` のあとに `node scripts/build.mjs --test` と `pnpm exec playwright test --project chrome --project chrome-quiet --retries=2` を Codex のサンドボックス外で実行する。負荷で揺れる検査は再試行し、再試行で合格した件数は集計に残す。`pnpm run check` か E2E が失敗したら、失敗の抜粋を添えて実装担当の Codex に一度だけ直させ、検査をやり直す。2 回目も失敗したら停止する。コミットは検査が通ってから行う。独立レビューが合格にしなかったら、その指摘を添えて実装担当の Codex に一度だけ戻し、検査をやり直して同じコミットを `--amend` で置き換えてから、別のレビュー担当に再レビューさせる。ここでも合格しなければ停止する。出力は `e2e.log` に残し、失敗または時間切れなら停止する。成功したら、実行した検査ファイル、合否の集計、ログ末尾を独立レビューに渡す。演習用の機械を起動する `chrome-machine` はマージ後の CI で実行する。

対応中の PR がある Issue、対象外の Issue、保留中の Issue は実装に渡さない。処理は一件ずつ行う。内容が変わった場合や、独立レビューまたは CI が合格しなかった場合はマージを止める。実装中に付いた保留のラベルは、外したときに同じ PR のマージ判定を再開する。実行結果と停止理由は状態の保存先に残る。マージするときはレビューを受けたコミットを GitHub に指定して squash マージする。

自動実装が管理する PR のマージ先が進んだら、最新の main を取り込んだ作業コピーを作る。通常のテキストファイルで競合した場合は、元の PR の範囲内で競合箇所の解消を一度試みる。差分を検査して同じドラフト PR にコミットを追加し、新しいコミットの必須 CI を待つ。必須 CI には配布物の Chrome 検査があり、通常の演習画面を行き来できることも確かめる。CI の結果を独立レビューに渡し、合格したら最新の main と PR を照合して自動マージする。以前の競合解消でローカルの画面検査が失敗した管理下の PR も再判定する。

ファイルの追加・削除などを伴う競合は個別対応とする。解消に失敗した場合、必須 CI や独立レビューが合格しなかった場合、解消を試みたあとで再度 main が進んだ場合は、作業コピーと理由を残して停止する。

## 既存 PR の競合解消を登録する

所有者が同じリポジトリの main 向けに作った既存 PR は、実行サービスと同じ状態の保存先を使い、PR 番号と紐づく Ready の Issue 番号を指定して登録できる。

```sh
python3 scripts/pstack-issues.py --state /path/to/private-state \
  --codex-home /path/to/private-codex --queue-pull 380 --issue 358
```

定期実行が通常のテキストファイルの競合を解消し、`pull-recovery/<PR 番号>/recovery/checkout` にコミットを用意する。登録時の PR のコミットと最新の main が保たれていれば、同じ PR のブランチにコミットを追加する。そのコミットの必須 CI と独立レビューが合格し、PR と Issue が作業可能な状態にあり、main と PR の先頭が照合できたら squash マージする。下書きや保留中の PR は、その状態を担当者が解除するまで待つ。`pull-recovery/<PR 番号>/state.json` に結果、停止理由、確認用コミットが残る。

以前の版で手元に保存した解消結果は、同じ保存先を使って `--publish-pull PR番号` で反映を登録できる。反映済みの PR は `--merge-pull PR番号` で必須 CI と独立レビューの判定に進める。

独立レビューで画面検査の結果を求められたときは、`--merge-pull PR番号 --browser-report FILE` で追加の実行結果を渡せる。`FILE` は JSON とし、`head` に検査対象のコミット、`result` に実行したコマンド・検査対象・結果を書く。対象が現在の解消コミットと一致する場合だけ受け付け、必須 CI と独立レビューを改めて確認する。

停止中に main が進んだ場合は、`--refresh-pull PR番号` で別の作業コピーでの解消を登録できる。前回の反映コミットが PR の先頭にある場合だけ進める。新しい解消コミットの反映後は `--merge-pull PR番号` で再開する。先に検査した場合は、`--refresh-pull` と `--browser-report` を一緒に指定できる。報告には `head` の代わりに `tree` を書く。検査したファイル一式が解消後のファイル一式と一致したときに、必須 CI と独立レビューに進む。
