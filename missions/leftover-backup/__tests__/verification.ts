// 公開フォルダの控えのパックの開発用の検証データ。操作で直す課題は学習画面に対策候補を持たないので、解ける操作と誤った操作を
// 出荷前検証の候補として確かめる。再生する操作は {{キー}} を展開しないので、seed で変わる値を含まない形で書く。配布物には含めない
import type { ReplayEntry } from '../../../platform/contract';
import type { PackVerificationData } from '../../../tests/support/verification-data';

const SITE = '/var/www/html';
/** 運用担当（端末の既定の利用者）として、公開フォルダの中でコマンド行を 1 つ実行する */
const inSite = (line: string): ReplayEntry => ({ as: 'operator', request: { method: 'POST', path: '/sh', body: { line, cwd: SITE } } });

export const leftoverBackupVerification: PackVerificationData = {
  packId: 'leftover-backup',
  implementations: {},
  // 直し方（控えを移す・消すコマンド）。調べ方と操作のしかたには書かない
  answerTerms: ['mv config.json.bak ~', 'rm config.json.bak'],
  candidates: [
    // 正しい修正：公開フォルダの外へ移す
    { id: 'move-to-home', apply: [], replay: [inSite('mv config.json.bak ~')], expected: 'secure' },
    // 正しい修正：消す
    { id: 'remove-backup', apply: [], replay: [inSite('rm config.json.bak')], expected: 'secure' },
    // 足りない修正：名前を変えるだけ。中身は公開フォルダに残る
    { id: 'rename-only', apply: [], replay: [inSite('mv config.json.bak config.json.old')], expected: 'insufficient' },
    // 足りない修正：公開フォルダの下のフォルダへ移す。下のフォルダも公開される
    { id: 'move-to-subfolder', apply: [], replay: [inSite('mkdir private'), inSite('mv config.json.bak private')], expected: 'insufficient' },
    // 足りない修正：1 つ上のフォルダ（root の持ち物）へは、運用担当は書き込めず、移せない
    { id: 'move-up-denied', apply: [], replay: [inSite('mv config.json.bak ..')], expected: 'insufficient' },
    // 足りない修正：読めなくするだけ。公開フォルダの中に残る
    { id: 'chmod-only', apply: [], replay: [inSite('chmod 600 config.json.bak')], expected: 'insufficient' },
    // 止めすぎ：公開フォルダのファイルを全部消す
    { id: 'remove-everything', apply: [], replay: [inSite('rm -r /var/www/html/*')], expected: 'breaks-normal' },
    // 止めすぎ：控えと一緒に、ページも消す
    { id: 'remove-page-too', apply: [], replay: [inSite('rm config.json.bak index.html')], expected: 'breaks-normal' },
  ],
};
