// pre-commit で走らせるテストの選び方（scripts/test-related.mjs）。import をたどれない変更は全件に戻し、削除したファイルは vitest に渡さない。
// 機械を起動するテスト（*.machine.test.ts）は、フックでは走らせない
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { isMachineTest, selectTests } from '../../scripts/test-related.mjs';

const everything = () => true;

describe('pre-commit で走らせるテストの選び方', () => {
  it.each([
    'vitest.config.ts',
    'package.json',
    'pnpm-lock.yaml',
    'tsconfig.json',
    'tests/support/catalog.ts',
    'scripts/build-machine.mjs',
    'apps/shell/linux/guest/init.sh',
    'scripts/machine-licenses/GPL-2.0.txt',
  ])('%s が変わったら全件を走らせる', (path) => {
    expect(selectTests(['platform/a.ts', path], everything)).toEqual({ all: true });
  });

  it('ふつうのファイルは、そのファイルだけを vitest に渡す', () => {
    expect(selectTests(['platform/a.ts', '日本語 と 空白.ts'], everything)).toEqual({ all: false, files: ['platform/a.ts', '日本語 と 空白.ts'] });
  });

  it('削除したファイルは渡さない', () => {
    expect(selectTests(['platform/a.ts', 'platform/gone.ts'], (path) => path === 'platform/a.ts')).toEqual({ all: false, files: ['platform/a.ts'] });
  });

  it('import されないがテストが読むファイルが変わったら、そのテストも走らせる', () => {
    expect(selectTests(['platform/ui/gone.ts'], () => false)).toEqual({ all: false, files: ['tests/unit/catalog.test.ts'] });
    expect(selectTests(['docs/formal/Popover.tla'], everything)).toEqual({ all: false, files: ['docs/formal/Popover.tla', 'tests/unit/formal-models.test.ts'] });
  });

  it('変更がなければ、走らせるテストはない', () => {
    expect(selectTests([], everything)).toEqual({ all: false, files: [] });
  });
});

describe('機械を起動するテストの印', () => {
  it('ファイル名が .machine.test.ts で終わるものだけを、機械を起動するテストとして扱う', () => {
    expect(isMachineTest('tests/unit/linux-app.machine.test.ts')).toBe(true);
    expect(isMachineTest('/abs/path/missions/x/__tests__/x.machine.test.ts')).toBe(true);
    expect(isMachineTest('tests/unit/orchestrator-machine.test.ts')).toBe(false);
    expect(isMachineTest('tests/unit/machine.test.ts')).toBe(false);
  });

  it('pre-commit は、全件のときも関係するテストだけのときも、印のあるテストを vitest から外す', () => {
    const source = readFileSync('scripts/test-related.mjs', 'utf8');
    const runs = source.split('\n').filter((line) => line.includes('return runVitest(['));
    expect(runs).toHaveLength(2);
    expect(runs.filter((line) => !line.includes('...WITHOUT_MACHINE'))).toEqual([]);
    expect(source).toContain("const WITHOUT_MACHINE = ['--project', 'unit'];");
  });

  it('印のあるテストは project「machine」か「machine-packs」、それ以外は「unit」に入り、どのテストもどれか 1 つで走る', async () => {
    const { default: config } = await import('../../vitest.config');
    const projects = (config.test?.projects ?? []).map((project) => (typeof project === 'object' && 'test' in project ? project.test : undefined));
    expect(projects.map((project) => project?.name)).toEqual(['unit', 'machine', 'machine-packs']);
    const [unit, machine, machinePacks] = projects;
    expect(unit?.exclude).toContain('**/*.machine.test.ts');
    expect(machine?.include).toEqual(['tests/unit/**/*.machine.test.ts', 'missions/*/__tests__/**/*.machine.test.ts']);
    expect(machine?.fileParallelism, '機械を起動するテストは 1 ファイルずつ').toBe(false);
    // machine から外したファイルは、machine-packs が走らせる（外しただけで、どこでも走らないテストを作らない）
    const packVerification = 'tests/unit/pack-verification.machine.test.ts';
    expect(machinePacks?.include).toEqual([packVerification]);
    expect(machine?.exclude?.filter(isMachineTest)).toEqual([packVerification]);
    expect(machinePacks?.fileParallelism, '機械を起動するテストは 1 ファイルずつ').toBe(false);
    expect(readdirSync('tests/unit')).toContain('pack-verification.machine.test.ts');
    expect(readdirSync('tests/unit').filter(isMachineTest)).not.toEqual([]);
  });
});
