// 教材アプリ「Linux 端末」。擬似シェルと同じ端末の画面・同じ初期データで、中身だけを本物の Linux に替えたもの。
// コマンドは、WASM のエミュレータ（v86）の中で起動した Alpine Linux が実行する。sudo の判断も本物の sudo が行う（spec §14）
import type { AppModule } from '../../../runtimes/browser/app-module';
import { EVENT_LABELS, describeExchange, describeExpectation, describeRequest, isBackground } from '../events';
import { ACTORS, machineFixture } from '../fixtures';
import { SCHEMA } from '../schema';
import { SHELL_TESTS } from '../tests';
import { terminalView } from '../view';
import { describeEvent } from './events';
import { BASELINE, HOOKS, LINUX_PROVISION_SUDOERS } from './hooks';
import { provision, reset } from './provision';
import { repoAddition } from './repo';
import { secretAddition } from './secret';
import { handle } from './server';
import { siteAddition } from './site';
import { updateAddition } from './update';

export const linuxApp: AppModule = {
  descriptor: {
    id: 'linux',
    version: '1.10.0',
    features: ['terminal', 'sudo', 'update', 'git', 'secret-file', 'site'],
    users: [...ACTORS],
    entryRoute: '/terminal',
    hooks: HOOKS,
  },
  // 初期データは擬似シェルと同じ表に作り、それを機械へ反映する。同じ seed なら、擬似シェルと同じ顔ぶれの機械になる
  schema: SCHEMA,
  // linux.update は、同じ機械に更新の取り込み（置き場・ハッシュの一覧・取り込むプログラム）を足したもの
  // linux.repo は、同じ機械に git のリポジトリとデプロイ用の鍵（デプロイ用の利用者・ログインを許す鍵の一覧）を足したもの
  // linux.secret は、同じ機械の管理者のホームに、パスワードを書いた設定ファイル（~/.my.cnf）を足したもの
  // linux.site は、同じ機械に、Web サーバの公開フォルダ（/var/www/html）と公開しているページを足したもの
  fixtures: {
    'linux.default': machineFixture(LINUX_PROVISION_SUDOERS),
    'linux.update': machineFixture(LINUX_PROVISION_SUDOERS, updateAddition),
    'linux.repo': machineFixture(LINUX_PROVISION_SUDOERS, repoAddition),
    'linux.secret': machineFixture(LINUX_PROVISION_SUDOERS, secretAddition),
    'linux.site': machineFixture(LINUX_PROVISION_SUDOERS, siteAddition),
  },
  implementations: BASELINE,
  // 擬似シェルと同じテストが、本物の Linux でも通る
  tests: SHELL_TESTS,
  handle,
  // 本物のシェルの help は組み込みコマンドの一覧を出すだけなので、よく使うコマンドの案内に差し替えてある（guest/help）
  render: terminalView(['help と入力すると、よく使うコマンドを表示します。', 'ls・cat・grep などのコマンドやパイプ（|）もそのまま使えます。', 'ファイルを書き換えるには、vi 名前 と入力します（本物の vi が開きます）。', 'less や top など、ほかの画面全体を使うプログラムは動きません。']),
  machine: { provision, reset },
  describeEvent,
  // 観測イベントの種類と項目名は擬似シェルと同じ（ファイルの変更だけ、行番号を持たない説明にしている）
  eventLabels: EVENT_LABELS,
  describeRequest,
  describeExpectation,
  describeExchange,
  isBackground,
  requestEditor: false,
};
