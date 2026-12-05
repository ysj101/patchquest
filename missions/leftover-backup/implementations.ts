// 公開フォルダの控えのパックの実装。注入するのは、配備時に、設定の控えを置く場所を決める処理（初期データ生成器が呼ぶ）。
// 安全な状態との差は、この処理が作る初期データ（控えのファイルの場所）の差として入る
import type { ImplementationRegistry } from '../../platform/contract';
import { SITE_BACKUP_LOCATION, type SiteBackupLocation } from '../../apps/shell/linux/site';

/** 注入する問題：控えを、公開フォルダに置きっぱなしにする */
const leftInPublicFolder: SiteBackupLocation = () => 'public';

export const IMPLEMENTATIONS: ImplementationRegistry = {
  'leftover-backup/left-in-public-folder': SITE_BACKUP_LOCATION.implement(leftInPublicFolder),
};
