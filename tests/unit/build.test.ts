// 画面側と Worker のビルドの識別子の受け渡し（runtimes/browser/build.ts）
import { describe, expect, it } from 'vitest';
import { isSameBuild, workerScriptUrl } from '../../runtimes/browser/build';

const ASSETS = new URL('https://example.test/patchquest/assets/');

describe('Worker のスクリプトの URL', () => {
  it('配布物のディレクトリの runtime-worker.js に、画面側の識別子を付ける', () => {
    expect(workerScriptUrl(ASSETS, 'build-a').href).toBe('https://example.test/patchquest/assets/runtime-worker.js?build=build-a');
  });

  it('識別子に URL で意味を持つ文字があっても、そのままの値として渡る', () => {
    const id = 'a&build=b #?/';
    expect(isSameBuild(workerScriptUrl(ASSETS, id).href, id)).toBe(true);
  });
});

describe('画面側と Worker が同じビルドか', () => {
  it('画面側が付けた識別子が Worker の識別子と同じなら、同じビルド', () => {
    expect(isSameBuild(workerScriptUrl(ASSETS, 'build-a').href, 'build-a')).toBe(true);
  });

  it('識別子が違えば、別のビルド（大文字と小文字・前後の空白の違いも区別する）', () => {
    for (const hostBuildId of ['build-b', 'BUILD-A', ' build-a', 'build-a ', 'build-', '']) {
      expect(isSameBuild(workerScriptUrl(ASSETS, hostBuildId).href, 'build-a')).toBe(false);
    }
  });

  it('識別子を付けずに起動した画面側（識別子を渡す前のページ）は、別のビルドとして扱う', () => {
    expect(isSameBuild('https://example.test/patchquest/assets/runtime-worker.js', 'build-a')).toBe(false);
    expect(isSameBuild('https://example.test/patchquest/assets/runtime-worker.js?other=build-a', 'build-a')).toBe(false);
    expect(isSameBuild('https://example.test/patchquest/assets/runtime-worker.js', '')).toBe(false);
  });

  it('同じ名前のクエリが重なっていたら、最初の値で比べる', () => {
    expect(isSameBuild('https://example.test/assets/runtime-worker.js?build=build-a&build=build-b', 'build-a')).toBe(true);
    expect(isSameBuild('https://example.test/assets/runtime-worker.js?build=build-b&build=build-a', 'build-a')).toBe(false);
  });

  it('URL として読めない値は、黙って同じとも別とも言わずに失敗する', () => {
    expect(() => isSameBuild('runtime-worker.js?build=build-a', 'build-a')).toThrow();
  });
});
