# `tests/e2e/xp.spec.ts` の時間切れを直す（Issue #327 に追記された main の CI の失敗）

## 確かめたこと

- main の CI で、`tests/e2e/xp.spec.ts` の「段階ごとの報酬は…」が、テスト全体の時間切れで落ち続けている。観測ログが直前の記録だけを出すようになった変更（`platform/ui/log-history.ts`）が入ったコミットから落ち始めた。
- 手元でも、main の先頭で同じように落ちる。操作ごとに時間を測ると、最初の `reproduceNoteLeak` で止まっていた。
- spec の `investigate` は、「このリクエストを送る」を押したあと、その記録が観測ログに出るのを待たずに戻る。`reproduceNoteLeak` はその時点でいちばん新しい `GET /notes` の記録を「見えている」と判断するが、開く前に、送った要求の記録が増えて `GET /notes` の記録が「以前の記録」に隠れる。隠れた記録の押下は、見えるまで待ち続けて時間切れになる。
- 以前は記録がすべて見えていたので、待たなくても通っていた。

## 直すこと

- `tests/e2e/xp.spec.ts` の `investigate` で、送った要求の記録が観測ログに出るまで待つ。

## 選んだ範囲と、外したもの

- 「このリクエストを送る」を押す spec と、`reproduceNoteLeak` を呼ぶ spec を `git grep` で調べた。送った直後に記録を待たずに `reproduceNoteLeak` へ進むのは、この spec だけだった。
- `showObservation`（`tests/e2e/observation-history.ts`）は、見えているかを確かめてから開くので、その間に記録が増えると同じことが起きる。いまの呼び出し元には、応答を待っていない要求を残したまま呼ぶものがないので、変えない。
- 学習UIの実装は変えない。学習者は記録が出てから次の操作をするので、同じことは起きない。

## 確かめ方

- `pnpm run check`。
- `node scripts/build.mjs --test` のあと、`pnpm exec playwright test tests/e2e/xp.spec.ts --project=chrome --repeat-each=<回数>` を、並べる数を変えて走らせる。
