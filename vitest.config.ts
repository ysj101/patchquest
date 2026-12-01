import { resolve } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';
import { MACHINE_TEST_SUFFIX } from './scripts/test-related.mjs';

// 共通のテストと、課題パックの固有テスト（missions/<課題>/__tests__）
const TESTS = ['tests/unit/**/*', 'missions/*/__tests__/**/*'];
/** 機械を起動するパックの出荷前検証。機械のテストの時間の大半を占めるので、project を分けて、CI では別のランナーで走らせる */
const MACHINE_PACK_VERIFICATION = 'tests/unit/pack-verification.machine.test.ts';

export default defineConfig({
  resolve: {
    alias: { '@catalog': resolve('tests/support/catalog.ts') },
  },
  test: {
    environment: 'node',
    // 演習用の機械（本物の Linux）を起動するテスト（*.machine.test.ts）は、CPU を使い切る。ほかのテストと並べると互いの待ち時間を超えるので、
    // ほかのテスト（unit）が終わったあとに、1 ファイルずつ走らせる（E2E の chrome-machine と同じ分け方）。
    // コミット時のフック（scripts/test-related.mjs）と pnpm run check は unit だけを走らせる。カバレッジの下限は unit と machine で確かめ
    // （pnpm run test:coverage）、機械を起動するパックの出荷前検証は machine-packs で走らせる（pnpm run test:machine-packs）。pnpm run check:ci は全部を走らせる
    projects: [
      { extends: true, test: { name: 'unit', include: TESTS.map((glob) => `${glob}.test.ts`), exclude: [...configDefaults.exclude, `**/*${MACHINE_TEST_SUFFIX}`], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'machine', include: TESTS.map((glob) => `${glob}${MACHINE_TEST_SUFFIX}`), exclude: [...configDefaults.exclude, MACHINE_PACK_VERIFICATION], fileParallelism: false, sequence: { groupOrder: 1 } } },
      { extends: true, test: { name: 'machine-packs', include: [MACHINE_PACK_VERIFICATION], fileParallelism: false, sequence: { groupOrder: 2 } } },
    ],
    // 演習用の機械（本物の Linux）の配布物を、テストの前に用意する
    globalSetup: ['tests/support/machine-setup.ts'],
    coverage: {
      reporter: ['text-summary', 'text'],
      include: ['platform/**/*.ts', 'runtimes/**/*.ts', 'apps/**/*.ts', 'missions/**/*.ts', 'catalog/**/*.ts'],
      // 画面・Worker・iframe・DOM に触れるコードは E2E（tests/e2e）で確かめる
      exclude: [
        // 課題パックの開発用の領域はテストそのもので、製品コードではない
        'missions/*/__tests__/**',
        'platform/main.ts',
        'platform/ui/**',
        'apps/memo/view.ts',
        'apps/memo/stamp-view.ts',
        'apps/memo/token-view.ts',
        'apps/memo/profile-view.ts',
        'apps/shell/view.ts',
        'apps/shell/editor-view.ts',
        'apps/shell/screen-view.ts',
        'apps/board/enhance.ts',
        'apps/shared/dom.ts',
        'runtimes/browser/adapter.ts',
        'runtimes/browser/lockdown.ts',
        'runtimes/browser/preview-host.ts',
        'runtimes/browser/worker.ts',
        'runtimes/browser/preview/**',
        'runtimes/browser/pages/pages-host.ts',
        'runtimes/browser/pages/page.ts',
        'runtimes/browser/pages/service-worker.ts',
      ],
      // 下がったら失敗する。上がったら数字を引き上げる（2026-11-23 時点の実測は 95.0・90.9・95.0・97.5）
      thresholds: { statements: 94, branches: 90, functions: 94, lines: 97 },
    },
  },
});
