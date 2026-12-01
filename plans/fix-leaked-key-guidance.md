# 課題 `leaked-key` のつまずきを直す（Issue #284）

## 確かめたこと

- 再現の判定（`missions/leaked-key/tests.ts` の `detect`）は、1 回のやり取りの応答だけを見る（`platform/contract/scenario.ts` の `ExchangeMatcher`）。要求の本文（打ったコマンド行）は条件にできない。
- `ssh-keygen -lf 秘密の鍵` と `ssh-keygen -lf authorized_keys` は、同じ行（同じ指紋・同じコメント）を出す。出力からは、取り出した鍵の指紋か、登録済みの鍵の指紋かを見分けられない。
- `help` の文（`apps/shell/linux/guest/help`）は、機械の配布物に焼き込まれる（`scripts/build-machine.mjs` の `guestEntries`）。変えると配布物を作り直すことになる。
- 修正の記録に残るのは、機械の状態を変えた操作だけ。`/tmp` は数えないので、`/tmp` に作った鍵は、テストのときの再生では作られない。

## 方針

1. 再現の判定は「秘密の鍵の本体が端末に出た」のままにする。指紋の見くらべは、上の理由で、契約の判定の形では見分けられない。指紋が出ただけで印を付けると、履歴に触れずに `authorized_keys` の指紋を出しただけで付いてしまう。
   代わりに、調べ方の「消す前のファイルを取り出す」を、画面にも出しながらファイルへ書く形（`| tee`）に変える。`git show` で中身を見る手順を飛ばしても、取り出した時点で印が付く。
2. 調べ方で、取り出した鍵を `/tmp` に置くのは調べるあいだだけ、と言う。操作のしかたで、新しい鍵はホームに作ること、`/tmp` に作るとどうなるかを言う。
3. 操作のしかたの先頭に、直す利用者へ先に切り替えるカードを足し、`~` が利用者ごとに変わることを言う。
4. ヒント 2・3 と解法に、打つコマンドを入れる（上限は契約の検証が確かめる）。
5. `help` に出ない `git`・`ssh-keygen` が使えることと、`ssh` がないことを、調べ方のカードに書く。配布物は作り直さない。

## 変えるファイル

- `missions/leaked-key/learning.ts`：調べ方・操作のしかた・ヒント・解法
- `missions/leaked-key/tests.ts`：判定の理由のコメント
- `missions/leaked-key/index.ts`：`version`（内容を変えたので上げる）
- `missions/leaked-key/__tests__/leaked-key.spec.ts`：取り出しの手順だけで印が付くことを確かめる
- `docs/pack-authoring.md`：変更の記録

## 直さないもの

理由は PR の本文と Issue のコメントに書く（共通のテストの明細・改善履歴の文・端末のキー操作・フォーカスの移動・CI の時間・新しい秘密の鍵を消しても合格すること・`help` の文そのもの）。

## 確かめ方

- `pnpm run check`、`pnpm run check:ci`
- この課題の E2E（`chrome-machine`）
- 製品ビルドを Chrome で開き、学習者として最初から「解決」まで解く（`.claude/skills/playtest-mission/SKILL.md`）
