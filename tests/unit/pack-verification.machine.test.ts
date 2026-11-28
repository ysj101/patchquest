// 同梱するパックのうち、機械（本物の Linux）を起動するものの出荷前検証を、Node でも確かめる（spec §15）。確かめる内容は pack-verification.test.ts と同じ。
// 機械を起動するので、コミット時のフックと pnpm run check では走らせない（PR の CI の pnpm run check:ci で確かめる）
import { describe, expect, it } from 'vitest';
import { failedChecks, seedsFor, verificationPacks, VERIFICATION_TIMEOUT_MS } from '../support/pack-verification-suite';

describe.each(verificationPacks({ machine: true }))('%s の出荷前検証', (_, bundled) => {
  it.each(seedsFor(bundled))('seed %i で、基準は全件合格・レシピは対象のテストだけが失敗・対策は期待どおりになる', { timeout: VERIFICATION_TIMEOUT_MS }, async (seed) => {
    expect(await failedChecks(bundled, seed)).toEqual([]);
  });
});
