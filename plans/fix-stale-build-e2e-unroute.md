# `stale-build.spec.ts` が `Route is already handled!` で落ちるのを直す（Issue #327）

main へのマージ後の CI で、`tests/e2e/stale-build.spec.ts` の「Worker が別のビルドなら、読み込み直しを案内し、読み込み直すと課題が始まる」が、`route.fulfill: Route is already handled!` で落ちた。製品の不具合ではなく、テストの側の競合だった。

## 原因

- 開始前の確認は、失敗するたびに Worker を起動し直す（`runtimes/browser/adapter.ts` の `startWorker`）。そのたびに Worker のスクリプトが取り直され、テストの差し替え（`serveWorkerOfAnotherBuild`）が呼ばれる。
- 読み込み直しの案内は、最初の Worker の応答で出る。その時点で、あとの要求の差し替えが `route.fetch()` を待っている途中のことがある。
- テストは案内が出たらすぐ `page.unroute()` を呼ぶ。Playwright は、外した差し替えが受け持っていた応答の途中の要求を、その場で先へ流す。そのあとで差し替えが `route.fulfill()` を呼ぶと、流し終えた要求なので失敗する。
- 差し替えの中の例外でテストが終わり、待っていた `page.waitForEvent('load')` が `Test ended.` になる。CI の出力の 2 つ目のエラーは、この結果。

## 確かめたこと

- spec をそのまま写して、要求ごとの時刻を記録する使い捨てのテストを、手元の Chrome で繰り返した。遅延を足さなくても、同じエラーで落ちる回があった。落ちた回も通った回も、Worker の要求は 1 件か 2 件で、落ちるのは 2 件目が応答の途中のうちに外した回だった。
- 2 件目以降の差し替えに遅延を足すと、ほぼ毎回、同じエラーで落ちた（対照）。
- 応答の途中の要求を待ってから外す形（`page.unrouteAll({ behavior: 'wait' })`）では、遅延がないときも足したときも、繰り返して落ちなかった。案内が出た時点で応答の途中だった回も、その中に含まれていた。

## 直すこと

`tests/e2e/stale-build.spec.ts` の差し替えの外し方だけを変える。`page.unroute()` を `page.unrouteAll({ behavior: 'wait' })` にして、応答の途中の差し替えが終わるのを待ってから外す。このテストがページに付ける差し替えは 1 つだけで、外への通信を止める差し替え（`tests/e2e/fixtures.ts`）はコンテキストに付いているので、外れない。

## 直さないこと

- 同じファイルの「あとで」のテスト。差し替えを外さないので、同じ競合は起きない。
- `missions/sudo-misconfig/__tests__/sudo-misconfig.spec.ts` の差し替え。待たずに応答し、外しもしない。
- 開始前の確認が Worker を何度か起動し直すこと。製品の動きで、この失敗の原因ではない。
- 課題 `xxe` の E2E の不安定さ（#327 の最初の報告）。別の原因。

## 確かめ方

- `pnpm run check`。
- `node scripts/build.mjs --test` のあと、`pnpm exec playwright test tests/e2e/stale-build.spec.ts --project chrome --repeat-each <回数>` を繰り返して、落ちないことを見る。
