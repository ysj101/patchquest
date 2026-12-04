# `as` による型の決め付けをやめ、lint で止める（#289）

## 目的

`as` は型を検査せずに決め付けるので、実際の値と型が食い違っても黙って通る。
型ガードか絞り込みで確かめる書き方にそろえ、新しい `as` は lint で止める。`as const` は対象外。

## 進め方

単独で取り消せる単位で PR を分け、それぞれ CI が通ってからマージする。

1. 規則を入れる：`eslint.config.mjs` に `@typescript-eslint/consistent-type-assertions`（`assertionStyle: 'never'`）を足す。既存の違反は `eslint-suppressions.json` に記録し（`eslint . --suppress-rule @typescript-eslint/consistent-type-assertions`）、新しい `as` だけをすぐに止める。AGENTS.md の TypeScript の節に約束を足す。記録の件数が増えるのは、依頼者と相談して認めた例外。
2. 層ごとに置き換える：`platform/`・`runtimes/`・`apps/`・`missions/`・`tests/` の順に PR を分ける。置き換えたら `pnpm run lint:prune` で記録を減らす。
3. 実装の登録簿（`runtimes/browser/registry.ts` の `resolveHook`）を作り直す：呼び出し側が選んだ関数の型へ、中身を確かめずに決め付けている。関数の引数の型は実行時に確かめられないので、型ガードでは直せない。フックごとに型の付いた札を作り、課題パックは札を通して実装を登録し、教材アプリは札を通して受け取る形にする（依頼者と相談して決めた）。課題パックの登録の書き方と `docs/pack-authoring.md` も変わるので、別の PR にする。それまでは、この 1 か所を記録に残す。
4. `missions/` と `tests/` を置き換える。教材アプリの関数を直接呼ぶテストは、関数が使う範囲にフックの型を絞るか、本物の実行環境で動かす。IndexedDB の偽物は、開発用の依存 fake-indexeddb で本物に近い実装を使う（依頼者と相談して決めた）。IndexedDB の偽物（`tests/unit/progress.test.ts`）は、依存を足す変更と一緒に別の PR で置き換える。置き換えたテストは、保存先のコード（`platform/progress/store.ts` の `IndexedDbBackend.open`）を 1 か所ずつ壊して、落ちることを確かめる。
5. E2E で、Node 側で作った記録やテストの定義を JSON の文字列でページに渡し、ページの中で型を付ける 2 か所（`tests/e2e/progress.spec.ts`・`tests/e2e/evaluator.spec.ts`）は、記録に残す。テスト自身が作った値を渡す境目で、外から来る値ではない。値を直接渡すと、Playwright の引数の型が深すぎて TypeScript が止まる（依頼者と相談して決めた）。
6. 記録に残る `@typescript-eslint/consistent-type-assertions` が上の 2 か所だけになったら、Issue を閉じる。

## 置き換えの方針

- 外から来る値（データベースの行・JSON の本文・`postMessage` の中身）は、形を確かめる型ガードを通す。形が合わなければ、黙って続けずに例外を投げる。
- 同じ形を確かめる処理は、層ごとに共通の場所にまとめる（契約の型は `platform/contract`、教材アプリは `apps/shared`）。
- 教材アプリのデータベースの行と応答の本文は、Zod のスキーマで確かめ、型は `zod.infer` で導く（依頼者と相談して決めた）。配布物に使う部品だけが入るよう、`zod/mini` を `import * as zod` で読む（`import { z } from 'zod'` は、使わない JSON Schema への変換まで入り、外部参照の検査で止まる）。ライセンスの全文は `assets/zod.LEGAL.txt` に同梱する。
- 課題で学習者が組み立てる SQL の結果（メモの検索）は、攻撃の入力で別の表の値も返るので、列名だけを確かめ、値は SQL の値なら何でも受け付ける。
- DOM の要素は、`instanceof` で絞り込む。
- テストの偽物は、型に合う形で作るか、型ガードで取り出す。

## 確かめること

- `pnpm run check` が通り、`eslint-suppressions.json` のほかの規則の件数が変わらない。
- 形を確かめる型ガードは、正しい値と壊れた値（欠けた項目・型の違い・`null`）の両方でユニットテストする。
- 置き換えで例外を投げるようになった経路は、正しい値では今までと同じ結果になることを、既存のテストと E2E（マージ後の CI）で確かめる。
