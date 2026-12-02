// 画面側と Worker のビルドが食い違ったときの知らせ。配布の更新より前に開いたページで起きる
import { confirmDialog } from './components';

/**
 * 知らせを出す関数を返す。読み込み直しは、利用者が選んだときだけ行う。
 * 別のビルドの Worker は、どの呼び出しにも失敗を返し続ける。そのたびに出すと「あとで」を選んでも消えないので、出すのは、ページを開いてから 1 回だけにする
 */
export function updateNotifier(reload: () => void): () => void {
  let notified = false;
  const notify = async (): Promise<void> => {
    if (notified) return;
    notified = true;
    const confirmed = await confirmDialog({
      title: 'PatchQuest が新しくなりました',
      body: 'このページを開いたあとに、PatchQuest が新しくなりました。古いページのままでは、課題を動かせません。ページを読み込み直してください。',
      confirm: '読み込み直す',
      cancel: 'あとで',
    });
    if (confirmed) reload();
  };
  return () => void notify();
}
