// ミッション「パスワードのファイルを、自分だけが読めるようにする」（ゆるいファイル権限）。5 分ほどで解ける短い課題。
// パスワードを書いた設定ファイル（~/.my.cnf）が、どの利用者も読める権限（644）で置かれている。ターミナルで ls -l で権限を読み、
// 別の利用者として cat で読めることを確かめ、持ち主が chmod 600 で直す。対策を選ぶのではなく、操作そのものが修正になる（repair: record）。
// 端末の中身は本物の Linux（教材アプリ「Linux 端末」）で、読めるかどうかは本物のファイルの権限で決まる
import { SECRET_HOOK } from '../../apps/shell/linux/secret';
import { linuxTerminalMission } from '../../apps/shell/scenario';
import type { MissionPack } from '../../platform/contract';
import { IMPLEMENTATIONS } from './implementations';
import { LEARNING, WORKED_EXAMPLE } from './learning';
import { CASES, PROBES, TARGET_CASES } from './tests';

export const filePermissionPack: MissionPack = {
  manifest: {
    schemaVersion: 1,
    id: 'file-permission',
    version: '1.0.0',
    kind: 'mission',
    // 新しい課題なので、ベータ版にする。設定で表示を有効にした人にだけ出る（AGENTS.md「新しい課題はベータ版にする」）
    release: 'beta',
    title: 'パスワードのファイルを、自分だけが読めるようにする',
    summary:
      'パスワードを書いた設定ファイルが、同じサーバのほかの利用者にも読める状態になっていないかを調べます。ls -l で権限を読み、ほかの利用者として読めることを確かめて、chmod で直します。端末の中では、本物の Linux が動きます。',
    learningObjectives: [
      'ls -l の先頭の文字から、持ち主・グループ・その他の利用者が、それぞれ読めるかどうかを読み取れる',
      '秘密を書いたファイルを、chmod で持ち主だけが読めるようにできる',
    ],
    estimatedMinutes: 5,
    vulnerability: { name: 'ゆるいファイル権限', plain: 'パスワードを書いたファイルが、同じサーバのほかの利用者にも読めてしまう問題', fullName: '重要な資源への誤った権限の割り当て', cwe: 'CWE-732', category: 'misconfiguration' },
    difficulty: 'beginner',
    story: {
      workedExample: WORKED_EXAMPLE,
      requester: { name: '原さん', role: 'サーバの管理者' },
      incident:
        '管理者の原さんから依頼がありました。「データベースのバックアップに使うパスワードを、管理者のホームの設定ファイルに書いてあります。同じサーバを使うほかの人に読まれないか、調べてください」',
      goal: 'パスワードを書いた設定ファイルを、持ち主の管理者だけが読めるようにします。管理者は今までどおり、そのファイルを読めるようにします。',
      protectedAssets: ['データベースのパスワード（管理者の設定ファイル）'],
      normalUse: ['管理者は、自分の設定ファイルを読める'],
    },
    // 調べるのも直すのも、ターミナルにコマンドを打って行う。ファイルの権限や中身を変えた操作だけを記録する
    ...linuxTerminalMission({
      versions: '^1.9.0',
      features: ['terminal', 'secret-file'],
      fixture: 'linux.secret',
      // 設定ファイルを、作ったときの権限（どの利用者も読める）のままにする
      recipe: { id: 'secret-readable-by-everyone', version: '1.0.0', hook: SECRET_HOOK, implementation: 'file-permission/readable-by-everyone' },
      probes: PROBES,
      targets: TARGET_CASES,
      cases: CASES,
    }),
    ...LEARNING,
  },
  implementations: IMPLEMENTATIONS,
};
