// Node のテストで、演習用の機械の配布物を .machine/ から読む。配布物は vitest の globalSetup（tests/support/machine-setup.ts）が用意する。
// 正規表現エンジン（PCRE2）の配布物は、リポジトリに入れてある vendor/pcre2/ から読む
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import type { AssetLoader } from '../../runtimes/browser/machine';
import { REGEX_ASSET } from '../../runtimes/browser/regex';
import { isMachineTest, MACHINE_TEST_SUFFIX } from '../../scripts/test-related.mjs';

/** 機械の配布物の場所。印のないテストから求めると失敗する */
function machineAssetPath(name: string): string {
  const { testPath } = expect.getState();
  if (!testPath || !isMachineTest(testPath)) throw new Error(`演習用の機械を起動するテストは、ファイル名を *${MACHINE_TEST_SUFFIX} にする（${testPath ?? 'テストの外'}）`);
  return join('.machine', name);
}

/**
 * 配布物を読む。正規表現エンジン（PCRE2）はリポジトリにある小さなファイルなので、どのテストからも読める。
 * 機械（本物の Linux）を起動するテストは時間がかかり CPU を使い切るので、ファイル名を `*.machine.test.ts` にして、
 * コミット時のフックから外す（scripts/test-related.mjs）。印のないテストから読むと失敗する
 */
export const readMachineAsset: AssetLoader = async (name) => {
  const bytes = await readFile(name === REGEX_ASSET ? join('vendor/pcre2', name) : machineAssetPath(name));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
