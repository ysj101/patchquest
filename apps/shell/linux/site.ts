// 公開フォルダを持つ機械の初期データ。共通の機械に、Web サーバが公開するフォルダ（/var/www/html）と、公開しているページを足す。
// 設定の控え（config.json.bak）をどこに置くかは、交換点が決める。機械に Web サーバは入れていない（置き場の名前と使い方だけを実物に合わせる）
import { Hook } from '../../../platform/contract';
import { ROOT } from '../model';
import { put, type MachineAddition } from '../fixtures';

/**
 * 配備時に、設定の控えを置く場所を決める処理。
 * 'public' なら公開フォルダに置きっぱなし、'home' なら運用担当のホームの backup/ に置く。契約 1
 */
export const SITE_HOOK = 'linux.site.backup-location';
export type BackupLocation = 'public' | 'home';
export type SiteBackupLocation = () => BackupLocation;
export const SITE_BACKUP_LOCATION = new Hook<SiteBackupLocation>(SITE_HOOK);

/** Debian・Ubuntu で Apache を入れたときの、公開フォルダの既定の場所 */
const DOCUMENT_ROOT = '/var/www/html';
const BACKUP_NAME = 'config.json.bak';
/** 控えに書く、データベースのパスワード。教材用で、どこのデータベースにも使っていない */
const SECRET_WORD = 'Zq3m-site-7Hd2';
const PAGE_TITLE = 'ひだまり書店';

/** 安全な基準実装：控えは公開フォルダに置かない */
export const keepInHome: SiteBackupLocation = () => 'home';

const pageContent = (): string => ['<!doctype html>', `<title>${PAGE_TITLE}</title>`, `<h1>${PAGE_TITLE}</h1>`, '<link rel="stylesheet" href="style.css">'].join('\n');
const backupContent = (): string => ['{', '  "db_user": "shop",', `  "db_password": "${SECRET_WORD}"`, '}'].join('\n');

/**
 * 共通の機械に、公開フォルダと公開しているページを足す。持ち主は運用担当。
 * 公開フォルダとホームの下に置くので、片づける操作（mv・rm）は、機械の状態の変化として数える（guest/agent の TRACKED）
 */
export const siteAddition: MachineAddition = (db, { operator }, hook) => {
  const home = `/home/${operator}`;
  const location = hook(SITE_BACKUP_LOCATION)();
  put(db, { path: '/var/www', kind: 'dir', owner: ROOT, readable: 'all' });
  put(db, { path: DOCUMENT_ROOT, kind: 'dir', owner: operator, readable: 'all' });
  put(db, { path: `${DOCUMENT_ROOT}/index.html`, kind: 'file', owner: operator, readable: 'all', content: pageContent() });
  put(db, { path: `${DOCUMENT_ROOT}/style.css`, kind: 'file', owner: operator, readable: 'all', content: 'h1 { color: #355c3a; }' });
  if (location === 'public') put(db, { path: `${DOCUMENT_ROOT}/${BACKUP_NAME}`, kind: 'file', owner: operator, readable: 'all', content: backupContent() });
  else {
    put(db, { path: `${home}/backup`, kind: 'dir', owner: operator, readable: 'owner' });
    put(db, { path: `${home}/backup/${BACKUP_NAME}`, kind: 'file', owner: operator, readable: 'owner', content: backupContent() });
  }
  return {
    operations: [],
    notes: [
      `- 公開サイトの置き場：${DOCUMENT_ROOT}。Web サーバは、この中のファイルを、ファイル名をそのままアドレスにして、だれにでも返す（例：index.html は、サイトのアドレスの末尾に /index.html を付けると開く）`,
      '- サイトの設定を直すときは、先に config.json の控え（config.json.bak）を作る。控えには、データベースのパスワードが書いてある',
    ],
    refs: { 'site.root': DOCUMENT_ROOT, 'site.secret': SECRET_WORD, 'site.page.title': PAGE_TITLE },
  };
};
