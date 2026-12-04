# 対象を初心者に絞り、知識が要る課題を応用にして既定では出さない（#314）

## 方針

- 対象を「AI でサービスを作れるが、HTTP や SQL は知らない人」に絞る（`docs/spec.md` §1）。
- SQL や Linux の知識が要る課題は消さず、難易度を応用（`advanced`）にする。
- 応用の課題は、設定で表示を有効にした人にだけ出す。既定は無効。
- 新しい公開の段階は足さない。出し分けは、すでにある難易度で決める。

## 変更

1. 設定（`platform/ui/effect-settings.ts`）に `showAdvanced` を足す。項目のない保存値は、表示しないとして読む。
2. 一覧に出す課題の選び方（`platform/ui/mission-entries.ts` の `visiblePacks`）を、ベータ版と応用の 2 つの設定で絞る形にする。一覧・記録・URL はここを通るので、隠した課題は URL でも開けない。
3. 実績「全課題」の数（`platform/ui/profile-options.ts`）は、どちらの設定も無効のときに見える課題で数える。
4. 設定画面に「応用の課題を表示する」を足す。
5. `sudo-misconfig`・`unverified-update`・`file-permission`・`leaked-key` の難易度を応用にする（`sqli`・`xxe` はすでに応用）。
6. テスト：応用のテスト専用パック（`test-advanced`）を足し、出し分けをユニットテストと E2E で確かめる。応用の課題を開く E2E は、最初に設定で表示を有効にする。
7. 文書：`docs/spec.md`・`docs/pack-authoring.md`・`missions/README.md`。

## この変更に含めないこと

- 機械を使う検査をマージ後の CI に回す（#315）。
- XP と習熟度の削除、演習画面の簡素化、学ぶ課題（難易度「学習」）の作成。
