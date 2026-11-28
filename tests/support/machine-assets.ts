// Node のテストで、演習用の機械の配布物を .machine/ から読む。配布物は vitest の globalSetup（tests/support/machine-setup.ts）が用意する
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import type { AssetLoader } from '../../runtimes/browser/machine';
import { isMachineTest, MACHINE_TEST_SUFFIX } from '../../scripts/test-related.mjs';

/**
 * 機械の配布物を読む。機械（本物の Linux）を起動するテストは時間がかかり CPU を使い切るので、ファイル名を `*.machine.test.ts` にして、
 * コミット時のフックから外す（scripts/test-related.mjs）。印のないテストから読むと失敗する
 */
export const readMachineAsset: AssetLoader = async (name) => {
  const { testPath } = expect.getState();
  if (!testPath || !isMachineTest(testPath)) throw new Error(`演習用の機械を起動するテストは、ファイル名を *${MACHINE_TEST_SUFFIX} にする（${testPath ?? 'テストの外'}）`);
  const bytes = await readFile(join('.machine', name));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
