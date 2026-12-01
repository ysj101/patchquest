// パスワードを書いた設定ファイルを持つ機械の初期データ。共通の機械の、管理者のホームに、MySQL のクライアントが読む設定ファイル（~/.my.cnf）を足す。
// 名前と書き方は実物と同じで、利用者とパスワードは教材用。だれが読めるか（ファイルの権限）は、交換点が決める。機械に MySQL は入れていない
import { Hook } from '../../../platform/contract';
import type { FileNode } from '../model';
import { put, type MachineAddition } from '../fixtures';

/**
 * 配備時に、パスワードを書いた設定ファイルを読める範囲を決める処理。
 * 'owner' なら持ち主だけ（権限 600）、'all' ならどの利用者も読める（権限 644）で置く。契約 1
 */
export const SECRET_HOOK = 'linux.secret.readable';
export type SecretReadableBy = () => FileNode['readable'];
export const SECRET_READABLE_BY = new Hook<SecretReadableBy>(SECRET_HOOK);

/** 設定ファイルの名前。MySQL のクライアントが、ホームから読むもの */
const FILE_NAME = '.my.cnf';
/** 設定ファイルに書く、データベースのパスワード。教材用で、どこのデータベースにも使っていない */
const SECRET_WORD = 'k7Vq-backup-2f9X';

/** 安全な基準実装：持ち主だけが読み書きできる */
export const ownerOnly: SecretReadableBy = () => 'owner';

/**
 * 共通の機械に、パスワードを書いた設定ファイルを足す。持ち主は管理者で、場所は運用メモに書く。
 * ホームの下に置くので、権限を変える操作は、機械の状態の変化として数える（guest/agent の TRACKED）
 */
export const secretAddition: MachineAddition = (db, { admin }, hook) => {
  const path = `/home/${admin}/${FILE_NAME}`;
  put(db, { path, kind: 'file', owner: admin, readable: hook(SECRET_READABLE_BY)(), content: ['[client]', 'user=backup', `password=${SECRET_WORD}`].join('\n') });
  return {
    operations: [],
    notes: [`- データベースのバックアップ：管理者（${admin}）が行う。接続に使うパスワードは ${path} に書いてある`],
    refs: { 'secret.path': path, 'secret.password': SECRET_WORD },
  };
};
