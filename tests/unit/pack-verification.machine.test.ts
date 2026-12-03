// 同梱するパックのうち、機械（本物の Linux）を起動するものの出荷前検証を、Node でも確かめる（spec §15）。確かめる内容は pack-verification.test.ts と同じ。
// 機械を起動するので、コミット時のフックと pnpm run check では走らせない（pnpm run test:machine-packs。pnpm run check:ci と、マージ後の CI が走らせる）。
// CI は、パックを PACK_VERIFICATION_SHARD（「何番目/全体」）で組に分けて、別のランナーで並べる
import { describe, expect, it } from 'vitest';
import { failedChecks, seedsFor, verificationPacks, VERIFICATION_TIMEOUT_MS } from '../support/pack-verification-suite';
import { shardOf } from '../support/shard';

describe.each(shardOf(verificationPacks({ machine: true }), process.env.PACK_VERIFICATION_SHARD))('%s の出荷前検証', (_, bundled) => {
  it.each(seedsFor(bundled))('seed %i で、基準は全件合格・レシピは対象のテストだけが失敗・対策は期待どおりになる', { timeout: VERIFICATION_TIMEOUT_MS }, async (seed) => {
    expect(await failedChecks(bundled, seed)).toEqual([]);
  });
});
