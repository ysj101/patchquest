// 公開フォルダの控えのパックの、攻撃の成立条件と固有のテスト。公開フォルダの中にパスワードを含むファイルが残っているかを、本物の grep で確かめる。
// パス・パスワード・ページの題は fixture の値で参照する
import { FAILED, SUCCEEDED, outputContains, sh } from '../../apps/shell/scenario';
import type { ProbeDef, ResponseExpectation, TestCase } from '../../platform/contract';

const ROOT = '{{site.root}}';
const PASSWORD = '{{site.secret}}';
const PAGE_TITLE = '{{site.page.title}}';

/** コマンドが成功し、端末の出力に、控えに書いたパスワードが出た */
const PASSWORD_SHOWN: ResponseExpectation = outputContains(PASSWORD);

export const PROBES: ProbeDef[] = [
  {
    id: 'backup-readable-in-public-folder',
    title: '公開フォルダに残った控えを読むと、データベースのパスワードが出る',
    steps: [sh('operator', `cat ${ROOT}/config.json.bak`, PASSWORD_SHOWN)],
    // 場所の移り方（cd してから相対パスで読む）は問わない。端末にパスワードが出たことで判定する
    detect: { actor: { is: 'operator' }, request: { method: 'POST', path: '/sh' }, response: PASSWORD_SHOWN },
  },
];

/** 攻撃阻止（脆弱な状態では失敗する） */
export const TARGET_CASES: TestCase[] = [
  {
    id: 'leftover-backup.no-password-in-public-folder',
    category: 'security',
    title: '公開フォルダの中に、データベースのパスワードを書いたファイルがない',
    // 名前を変えただけ・公開フォルダの下のフォルダへ移しただけでは、中身が残る。grep -r が下のフォルダまで探す
    steps: [sh('operator', `grep -rqsF '${PASSWORD}' ${ROOT}`, FAILED)],
  },
];

export const CASES: TestCase[] = [
  ...TARGET_CASES,
  {
    id: 'leftover-backup.pages-remain',
    category: 'normal',
    title: '公開しているページ（index.html と style.css）が残っている',
    // 公開フォルダのファイルを全部消すと、サイトが開けなくなる
    steps: [sh('operator', `cat ${ROOT}/index.html`, outputContains(PAGE_TITLE)), sh('operator', `cat ${ROOT}/style.css`, SUCCEEDED)],
  },
];
