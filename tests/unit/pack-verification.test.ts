// 同梱するパックのうち、機械を起動しないものの出荷前検証を、Node でも複数の seed で確かめる（spec §15）。パックの開発用の検証データにある
// 検証専用の対策候補（誤った修正など）も確かめる。Node では画面を描画できないため、描画を含むテストと probe は除く（それらはブラウザの verify:packs で確かめる）。
// 機械（本物の Linux）を起動するパックは pack-verification.machine.test.ts で確かめる
import { describe, expect, it } from 'vitest';
import { failedChecks, seedsFor, verificationPacks, VERIFICATION_TIMEOUT_MS } from '../support/pack-verification-suite';

describe.each(verificationPacks({ machine: false }))('%s の出荷前検証', (_, bundled) => {
  it.each(seedsFor(bundled))('seed %i で、基準は全件合格・レシピは対象のテストだけが失敗・対策は期待どおりになる', { timeout: VERIFICATION_TIMEOUT_MS }, async (seed) => {
    expect(await failedChecks(bundled, seed)).toEqual([]);
  });
});
