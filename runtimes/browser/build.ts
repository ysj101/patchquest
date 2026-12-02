// 画面側（Host）と Worker が同じビルドかを確かめるための、ビルドの識別子の受け渡し。DOM にも Worker にも触れない処理
const HOST_BUILD_PARAM = 'build';

export const STALE_BUILD_MESSAGE = 'このページを開いたあとに、PatchQuest が新しくなりました。ページを読み込み直してください';

/** Worker のスクリプトの URL。画面側のビルドの識別子を付けるので、ブラウザに残っている別のビルドの Worker は使い回されない */
export function workerScriptUrl(assetsBase: URL, hostBuildId: string): URL {
  const url = new URL('runtime-worker.js', assetsBase);
  url.searchParams.set(HOST_BUILD_PARAM, hostBuildId);
  return url;
}

/** Worker を起動した画面側が、Worker と同じビルドか。識別子を付けずに起動した画面側は、別のビルドとして扱う */
export function isSameBuild(workerScriptHref: string, workerBuildId: string): boolean {
  return new URL(workerScriptHref).searchParams.get(HOST_BUILD_PARAM) === workerBuildId;
}
