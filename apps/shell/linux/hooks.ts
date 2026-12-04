// 教材アプリ「Linux 端末」が公開する交換点（フック）と、その安全な基準実装。処理の形は擬似シェルと同じ
import { Hook, type HookDescriptor, type ImplementationRegistry } from '../../../platform/contract';
import { leastPrivilege, type ProvisionSudoers } from '../hooks';
import { AUTHORIZE_DEPLOY_KEYS, DEPLOY_KEYS_HOOK, rotatedKeyOnly } from './repo';
import { SECRET_HOOK, SECRET_READABLE_BY, ownerOnly } from './secret';
import { SITE_BACKUP_LOCATION, SITE_HOOK, keepInHome } from './site';
import { UPDATE_HOOK, VERIFY_UPDATE, verifyBeforeApply } from './update';

/** 配備時に、運用担当へ sudo で許可するコマンドを決める処理（apps/shell/hooks.ts の ProvisionSudoers）。契約 1 */
export const PROVISION_HOOK = 'linux.sudoers.provision';
export const LINUX_PROVISION_SUDOERS = new Hook<ProvisionSudoers>(PROVISION_HOOK);

export const HOOKS: HookDescriptor[] = [
  {
    id: PROVISION_HOOK,
    realm: 'server',
    contract: 1,
    baseline: 'linux/sudoers-least-privilege',
    description: '配備時に、運用担当へ sudo で許可するコマンドを決める処理（設定ファイルの本文になる）',
  },
  {
    id: UPDATE_HOOK,
    realm: 'server',
    contract: 1,
    baseline: 'linux/update-verify',
    description: '配備時に、取り込みのプログラムが更新を動かす前に行う確認を決める処理（取り込みのプログラムの行になる。更新の取り込みを持つ機械だけが使う）',
  },
  {
    id: DEPLOY_KEYS_HOOK,
    realm: 'server',
    contract: 1,
    baseline: 'linux/deploy-rotated-key',
    description: '配備時に、デプロイ用の利用者へのログインを許す公開鍵を決める処理（authorized_keys の行になる。リポジトリとデプロイ用の鍵を持つ機械だけが使う）',
  },
  {
    id: SECRET_HOOK,
    realm: 'server',
    contract: 1,
    baseline: 'linux/secret-owner-only',
    description: '配備時に、パスワードを書いた設定ファイルを読める範囲を決める処理（ファイルの権限になる。パスワードを書いた設定ファイルを持つ機械だけが使う）',
  },
  {
    id: SITE_HOOK,
    realm: 'server',
    contract: 1,
    baseline: 'linux/site-backup-in-home',
    description: '配備時に、設定の控えを置く場所を決める処理（公開フォルダか、運用担当のホームか。公開フォルダを持つ機械だけが使う）',
  },
];

export const BASELINE: ImplementationRegistry = {
  'linux/sudoers-least-privilege': LINUX_PROVISION_SUDOERS.implement(leastPrivilege),
  'linux/update-verify': VERIFY_UPDATE.implement(verifyBeforeApply),
  'linux/deploy-rotated-key': AUTHORIZE_DEPLOY_KEYS.implement(rotatedKeyOnly),
  'linux/secret-owner-only': SECRET_READABLE_BY.implement(ownerOnly),
  'linux/site-backup-in-home': SITE_BACKUP_LOCATION.implement(keepInHome),
};
