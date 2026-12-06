# 操作ガイドの案内先を、動きに頼らない枠で示す

## 起きていること

練習の操作ガイドで「場所を表示」を押しても、案内している場所が目立たない。案内先には `data-guide-target` の印が付き、スクロールとフォーカスも移るが、画面に描かれるのは明るさをゆっくり変える動き（`guide-pulse`）だけで、枠がない。動きの設定がオフのとき（OS の設定で動きを減らしているときを含む）は、何も描かれない。

確かめ方：手元のビルドを Chrome で開き、案内先の周りを、印を付けたときと外したときで撮り比べる。動きを止めた環境では、どのステップでも画素が変わらなかった。

## 原因

- #133 が、案内先の破線の枠（`outline`）を外し、枠を描く役目をスポットライト（`platform/ui/guide-spotlight.ts`）に移した。案内先に残ったのは、明るさを変える動きだけ。
- #146 が、スポットライトを削除した。枠を描くものがなくなった。
- E2E は、印の属性と `animation-name` だけを見ていて、画面に何かが描かれているかを確かめていなかった。そのため、どちらの変更でも落ちなかった。

## 方針

1. `platform/styles.css` の `[data-guide-target]` に、破線の枠（`outline`）を戻す。枠は `animation` に入れないので、動きの設定がオフでも出る。明るさを変える動きは残す。はみ出しを切り取る入れ物の端に接するもの（タブ・タブのパネル・プレビュー）は、枠を内側に描く。
2. 案内先の印が画面に描かれていることを、E2E で確かめる（`tests/support/guide-visibility.mjs` の `expectTargetMarkDrawn`）。動きを止めて、印を付けた画面と外した画面を撮り比べ、枠の長い 1 辺より多くの画素が変わることを求める。属性や CSS の値ではなく画面を比べるので、枠を描く規則がなくなる・入れ物に切り取られる、のどちらでも落ちる。
   - `tests/e2e/guide-viewport.spec.ts`：全ステップ × 3 つの画面の大きさ（`expectGuide` から呼ぶ）。
   - `missions/onboarding/__tests__/onboarding.spec.ts`：動きを減らした環境（`chrome-quiet`）でも走る。
3. `docs/pack-authoring.md` の「赤の破線で囲む」を、実装に合わせる。

## 選ばなかった案

- スポットライト（暗幕と吹き出し）を戻す：#142・#146 で、帯のガイドに置き換えて外したもの。戻す理由がない。
- `outline` の値を E2E で確かめる：値があっても、入れ物に切り取られて見えないことを見つけられない。
- CSS を読むユニットテスト：PR の CI で走るが、見えるかどうかは確かめられない。画面に触れるものは E2E で確かめる、という決まりに合わせる。

## 確かめ方

- `pnpm run check`
- `pnpm run build -- --test` のあと、`playwright test` で `tests/e2e/guide-viewport.spec.ts` と `missions/onboarding/__tests__/onboarding.spec.ts`（`chrome`・`chrome-quiet`）
- `platform/styles.css` だけを直す前に戻してビルドし、同じ E2E が「案内先の印が、動きを止めた画面でも枠として見える」で落ちること
