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
- `対象:` と `確認した課題:` は任意。`対象:` は変更範囲を絞りたいときに本文の先頭に書く。複数の対象は半角のコンマで区切る。

対象は利用案内と、通常の画面操作やブラウザ実行環境の不具合。画面の修正は `platform/ui/` 直下の既存の TypeScript ファイルと `platform/styles.css` を扱える。通信の実行、対策の適用、安全性の判定、課題の作り直しは個別に扱う。利用案内・実行環境・テストの対象は `scripts/pstack-issues.py` の `OTHER_TARGETS` を参照する。
`対象:` を書いた場合は、その指定と自動修正の範囲の両方に収まる変更だけを受け付ける。

```markdown
対象: platform/styles.css
確認した課題: csp, sql-where

## 完了条件

何を確かめれば変更が完了と言えるかを記す。
```

画面不具合を確認した課題は、任意の `確認した課題:` 行に課題 ID だけを半角コンマで区切って書ける。行は本文の先頭か `対象:` の直後に置く。この行は、変更範囲の判定や実装・レビューへの依頼には含めない。

Mac の実行環境で、専用の `CODEX_HOME`、認証済みの `gh`、`git`、`pnpm`、`node` を使えるようにしておく。次のコマンドをユーザーの `launchd` から定期的に実行する。

```sh
python3 scripts/pstack-issues.py --state /path/to/private-state \
  --codex-home /path/to/private-codex \
  --machine-cache /path/to/patchquest/.machine/cache
```

状態の保存先は汎用の作業領域と分け、アクセスできる利用者を絞る。`--machine-cache` は既存の取得済みファイルを使う場合に指定する。常駐サービス用には、実行ファイル・状態や認証の保存先を macOS のユーザーサービスが読み取れる場所に置く。

対応中の PR がある Issue、対象外の Issue、保留中の Issue は実装に渡さない。処理は一件ずつ行う。内容が変わった場合や、独立レビューまたは CI が合格しなかった場合はマージを止める。実装中に付いた保留のラベルは、外したときに同じ PR のマージ判定を再開する。実行結果と停止理由は状態の保存先に残る。マージするときはレビューを受けたコミットを GitHub に指定して squash マージする。
