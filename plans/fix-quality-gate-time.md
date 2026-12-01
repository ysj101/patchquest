# PR の CI の品質ゲートを、10 分の上限に収める

## 起きていること

「品質ゲート・ビルド」のジョブ（`.github/workflows/ci.yml` の `checks`。上限 10 分）が、テストの失敗ではなく、上限での打ち切りで落ちる。PR では再実行しても通らないことがあり、main でも打ち切られた実行がある。

## 測ったこと

通った実行のログで、`pnpm run check:ci` の中の時間を見た。

- いちばん長いのは、機械（本物の Linux）を起動するパックの出荷前検証（`tests/unit/pack-verification.machine.test.ts`）。ユニットテスト全体の時間の大半を占める。機械を使うパックを足すたびに延びる。
- このテストを除いても、カバレッジは下限を上回る（`pnpm exec vitest run --coverage --exclude tests/unit/pack-verification.machine.test.ts` で確かめた）。

## 直すこと

AGENTS.md の「超えたら、いちばん長くかかる経路を測ってから分ける（lint・型・ビルドは 1 回だけにし、テストを分割する）」に従い、上限は延ばさずに、テストを分ける。

1. vitest の project を分ける。`machine` から機械のパックの出荷前検証を外し、`machine-packs` に入れる。
2. `pnpm run test:coverage` は `unit` と `machine` を走らせ、カバレッジの下限を確かめる。`pnpm run test:machine-packs` は `machine-packs` を走らせる。`pnpm run check:ci` は、手元では今までどおり全部を順に走らせる。
3. CI は、品質ゲートのジョブで `check:static` と `test:coverage` を走らせ、機械のパックの出荷前検証は、別のジョブで、パックを組に分けて並べる（`PACK_VERIFICATION_SHARD`＝「何番目/全体」）。パックが増えて 1 組が長くなったら、組の数を増やす。
4. 組への分け方は純粋な関数にして、ユニットテストで確かめる。どの組にも入らないパックがないこと、同じパックが 2 つの組に入らないことを確かめる。

## 変えないこと

- 上限（10 分）、カバレッジの下限、テストの中身。
- マージ後の E2E と、ブラウザでの出荷前検証（`verify:packs`）。

## 確かめ方

- `pnpm run check`
- `pnpm run test:coverage`（下限を保つこと）
- `PACK_VERIFICATION_SHARD=1/2 pnpm run test:machine-packs` と `2/2`（合わせて、機械を使うパックがすべて走ること）
- PR の CI で、各ジョブの時間を見る。
