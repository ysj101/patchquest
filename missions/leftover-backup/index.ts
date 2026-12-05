// ミッション「公開フォルダに置きっぱなしの控えを片づける」（公開されるバックアップファイル）。5 分ほどで解ける、端末を初めて触る人向けの短い課題。
// Web サーバの公開フォルダ（/var/www/html）に、設定の控え（config.json.bak）が置きっぱなしで、データベースのパスワードが読める。
// ターミナルで pwd・ls・cd・cat を使って公開フォルダへ移り、控えを見つけて、mv か rm で片づける。操作そのものが修正になる（repair: record）。
// 端末の中身は本物の Linux（教材アプリ「Linux 端末」）。機械に Web サーバは入っていない
import { SITE_HOOK } from '../../apps/shell/linux/site';
import { linuxTerminalMission } from '../../apps/shell/scenario';
import type { MissionPack } from '../../platform/contract';
import { IMPLEMENTATIONS } from './implementations';
import { LEARNING, WORKED_EXAMPLE } from './learning';
import { CASES, PROBES, TARGET_CASES } from './tests';

export const leftoverBackupPack: MissionPack = {
  manifest: {
    schemaVersion: 1,
    id: 'leftover-backup',
    version: '1.0.0',
    kind: 'mission',
    // 新しい課題なので、ベータ版にする。設定で表示を有効にした人にだけ出る（AGENTS.md「新しい課題はベータ版にする」）
    release: 'beta',
    title: '公開フォルダに置きっぱなしの控えを片づける',
    summary:
      'サイトの公開フォルダに、設定の控えが置きっぱなしになっていないかを調べます。pwd・ls・cd・cat で場所を移ってファイルを見て、パスワードが読めることを確かめ、mv か rm で片づけます。端末の中では、本物の Linux が動きます。',
    learningObjectives: [
      'pwd・cd・ls・cat で、いまの場所を確かめ、公開フォルダに移って、並んでいるファイルの中身を見られる',
      '公開するつもりのないファイルを、mv で公開フォルダの外へ移すか、rm で消して片づけられる',
    ],
    estimatedMinutes: 5,
    vulnerability: {
      name: '公開される控え',
      plain: 'サイトの公開フォルダに置きっぱなしの控えのファイルが、アドレスを知っている人にだれにでも読めてしまう問題',
      fullName: 'バックアップファイルが、権限のない人に届く場所にある',
      cwe: 'CWE-530',
      category: 'misconfiguration',
    },
    difficulty: 'beginner',
    nextMissionIds: ['file-permission'],
    story: {
      workedExample: WORKED_EXAMPLE,
      requester: { name: '森さん', role: 'ネット書店「ひだまり書店」の店長' },
      incident:
        '店長の森さんから依頼がありました。「サイトの設定を直したとき、元の設定の控えを作りました。公開フォルダに、公開するつもりのないファイルが残っていないか、調べてください」',
      goal: '公開フォルダに残った控えを片づけて、パスワードがサイトから読めないようにします。サイトのページは今までどおり開けるようにします。',
      protectedAssets: ['データベースのパスワード（設定の控え）'],
      normalUse: ['サイトのページ（index.html と style.css）が、今までどおり公開されている'],
    },
    // 調べるのも直すのもターミナルにコマンドを打って行う。ファイルの場所や有無を変えた操作だけを記録する
    ...linuxTerminalMission({
      versions: '^1.10.0',
      features: ['terminal', 'site'],
      fixture: 'linux.site',
      // 設定の控えを、公開フォルダに置きっぱなしにする
      recipe: { id: 'backup-left-in-public-folder', version: '1.0.0', hook: SITE_HOOK, implementation: 'leftover-backup/left-in-public-folder' },
      probes: PROBES,
      targets: TARGET_CASES,
      cases: CASES,
    }),
    ...LEARNING,
  },
  implementations: IMPLEMENTATIONS,
};
