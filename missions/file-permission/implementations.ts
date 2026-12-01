// ゆるいファイル権限のパックの実装。注入するのは、配備時に、パスワードを書いた設定ファイルを読める範囲を決める処理（初期データ生成器が呼ぶ）。
// 安全な状態との差は、この処理が作る初期データ（ファイルの権限）の差として入る
import { type SecretReadableBy } from '../../apps/shell/linux/secret';
import type { ImplementationRegistry } from '../../platform/contract';
import { SECRET_READABLE_BY } from '../../apps/shell/linux/secret';

/** 注入する問題：ファイルを作ったときの権限（644）のままで、どの利用者も読める */
const readableByEveryone: SecretReadableBy = () => 'all';

export const IMPLEMENTATIONS: ImplementationRegistry = {
  'file-permission/readable-by-everyone': SECRET_READABLE_BY.implement(readableByEveryone),
};
