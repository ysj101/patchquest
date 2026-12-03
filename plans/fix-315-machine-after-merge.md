# 演習用の機械を起動する検査を、マージ後の CI に回す（#315）

## 方針

- 機械を使う課題は応用にして、既定では出さない（#314）。PR のたびに機械を起動して確かめるのをやめ、main へのマージ後に確かめる。
- テストとカバレッジの下限（`vitest.config.ts`）は変えない。

## 調べたこと

機械を起動するユニットテストを外すと、カバレッジは下限を満たさない（`pnpm exec vitest run --coverage --project unit` で確かめられる）。下限は、機械のテストを含めて満たしている。
そこで、カバレッジの下限も、機械のテストと同じ場所（マージ後）で確かめる。PR の CI で下限を確かめる方法は、下限か対象を緩めることになるので、取らない。

## 変更

1. `.github/workflows/ci.yml`
   - 品質ゲートは `pnpm run check:static` と `pnpm run test:unit`（`pnpm run check` と同じ検査）にする。
   - `pnpm run test:coverage` を、マージ後だけのジョブ `machine-coverage` に移す。
   - `machine-packs` をマージ後だけにする。
   - 2 つのジョブを、落ちたときに Issue を作る `notify-failure` の対象に足す。公開サイトの配信（`pages.yml`）は CI 全体の成功を見るので、この 2 つが落ちると配信されない。
2. `package.json` のコマンドは変えない。`pnpm run check:ci` は、手元で機械のテストとカバレッジの下限まで走らせるコマンドとして残す。
3. 文書：`AGENTS.md`・`README.md`・`docs/pack-authoring.md` と、コメント。
