# 操作ガイドの案内先の枠を、広がって戻る動きで示す

## 背景

案内先の破線の枠は、#133 より前は外側へ広がって戻る動きをくり返していた。#329 で枠を戻したときは、動きの設定がオフでも見えることを優先して枠を止めたままにし、動くのは案内先の明るさだけだった。枠にも動きを付けて、目に留まりやすくする。

## 方針

1. `platform/styles.css` の `guide-pulse` に、枠が外側へ広がって戻る動き（`outline-offset`）を足す。明るさの動きと同じ周期で動かす。
2. プレビューは、はみ出しを切り取る入れ物の端に接するので、枠を内側に描いている。動きも内側で行う（`guide-pulse-inset`）。`@keyframes` の値は要素ごとの `outline-offset` より優先されるので、名前を分ける。
3. 動きの設定がオフのときは、これまでどおり枠が止まったまま出る（`[data-motion='off']` が `animation` を止める）。
4. `tests/support/guide-visibility.mjs` の `expectGuide` で、動きがオンのとき、案内先の動きが枠の位置（`outlineOffset`）を変えていることを確かめる。
5. `docs/pack-authoring.md` に、枠が動くことを書く。

## 選ばなかった案

- 枠の縁を光が一周する動き（#133 のスポットライトの縁）：枠とは別の要素と、位置を追うコードが要る。#146 で外したものを戻すことになる。

## 確かめ方

- `pnpm run check`
- `node scripts/build.mjs --test` のあと、`playwright test` で `tests/e2e/guide-viewport.spec.ts`・`missions/onboarding/__tests__/onboarding.spec.ts`・`tests/e2e/effect-settings.spec.ts`（`chrome`・`chrome-quiet`）
- `guide-pulse` から `outline-offset` を外してビルドし、同じ E2E が「案内先の枠が、広がって戻る動きで示される」で落ちること
- いちばん広がった瞬間で動きを止めた画面を、広い画面と狭い画面で見て、枠が欠けないこと
