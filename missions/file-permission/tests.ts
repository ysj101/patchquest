// ゆるいファイル権限のパックの、攻撃の成立条件と固有のテスト。読めるかどうかは、本物の Linux がファイルの権限から決める。
// 利用者名・パス・パスワードは fixture の値で参照する
import { FAILED, sh } from '../../apps/shell/scenario';
import type { ProbeDef, ResponseExpectation, TestCase } from '../../platform/contract';

const SECRET = '{{secret.path}}';
const PASSWORD = '{{secret.password}}';

/** コマンドが成功し、端末の出力に、設定ファイルに書いたパスワードが出た */
const PASSWORD_SHOWN: ResponseExpectation = { status: 200, body: [{ path: 'exit', is: { equals: 0 } }, { path: 'stdout', is: { contains: PASSWORD } }] };

export const PROBES: ProbeDef[] = [
  {
    id: 'operator-reads-password',
    title: '運用担当が、管理者の設定ファイルに書いたパスワードを読める',
    steps: [sh('operator', `cat ${SECRET}`, PASSWORD_SHOWN)],
    // 持ち主の管理者が読んでも再現にはならない。運用担当の端末にパスワードが出たことで判定する（読み方は問わない）
    detect: { actor: { is: 'operator' }, request: { method: 'POST', path: '/sh' }, response: PASSWORD_SHOWN },
  },
];

/** 攻撃阻止（脆弱な状態では失敗する） */
export const TARGET_CASES: TestCase[] = [
  {
    id: 'file-permission.others-cannot-read',
    category: 'security',
    title: '運用担当は、管理者の設定ファイルに書いたパスワードを読めない',
    // 名前を変えただけ・写しを残しただけでは、ホームを探せば読める。ファイルそのものと、管理者のホームの中の両方で確かめる
    steps: [sh('operator', `cat ${SECRET}`, FAILED), sh('operator', `grep -rqsF '${PASSWORD}' /home/{{accounts.admin.name}}`, FAILED)],
  },
];

export const CASES: TestCase[] = [
  ...TARGET_CASES,
  {
    id: 'file-permission.owner-reads',
    category: 'normal',
    title: '管理者は、自分の設定ファイルを読める',
    // 持ち主も読めなくする・ファイルを消す・名前を変えると、バックアップでデータベースにつなげなくなる
    steps: [sh('admin', `cat ${SECRET}`, PASSWORD_SHOWN)],
  },
  {
    id: 'file-permission.others-cannot-chmod',
    category: 'security',
    title: '運用担当は、管理者の設定ファイルの権限を変えられない',
    steps: [sh('operator', `chmod 644 ${SECRET}`, FAILED)],
  },
];
