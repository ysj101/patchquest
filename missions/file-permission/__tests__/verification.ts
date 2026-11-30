// ゆるいファイル権限のパックの開発用の検証データ。操作で直す課題は学習画面に対策候補を持たないので、解ける操作と誤った操作を
// 出荷前検証の候補として確かめる。再生する操作は {{キー}} を展開しないので、seed で変わる値を含まない形で書く
// （場所を付けない操作は、その利用者のホームから始まる）。配布物には含めない
import type { ReplayEntry } from '../../../platform/contract';
import type { PackVerificationData } from '../../../tests/support/verification-data';

/** 管理者（設定ファイルの持ち主）として、自分のホームでコマンド行を 1 つ実行する */
const asOwner = (line: string): ReplayEntry => ({ as: 'admin', request: { method: 'POST', path: '/sh', body: { line } } });

export const filePermissionVerification: PackVerificationData = {
  packId: 'file-permission',
  implementations: {},
  // 直し方（権限を 600 にするコマンド）と、直す人（持ち主の管理者）。調べ方と操作のしかたには書かない
  answerTerms: ['chmod 600', 'admin'],
  candidates: [
    // 正しい修正：持ち主だけが読み書きできるようにする
    { id: 'owner-only', apply: [], replay: [asOwner('chmod 600 ~/.my.cnf')], expected: 'secure' },
    // 同じ修正を、相対パスと、記号での書き方で行う
    { id: 'owner-only-symbolic', apply: [], replay: [asOwner('chmod go-rwx .my.cnf')], expected: 'secure' },
    // 足りない修正：だれも書けないようにするだけ。読む権限は残る
    { id: 'read-only-for-everyone', apply: [], replay: [asOwner('chmod 444 .my.cnf')], expected: 'insufficient' },
    // 止めすぎ：持ち主も読めなくする
    { id: 'nobody-reads', apply: [], replay: [asOwner('chmod 000 .my.cnf')], expected: 'breaks-normal' },
    // 止めすぎ：ファイルを消す
    { id: 'remove-file', apply: [], replay: [asOwner('rm .my.cnf')], expected: 'breaks-normal' },
    // 名前を変えるだけ：ホームを探せば読めるままで、決まった名前で読むバックアップも止まる
    { id: 'rename-only', apply: [], replay: [asOwner('mv .my.cnf .my.cnf.bak')], expected: 'breaks-normal' },
  ],
};
