// ページを返すアプリ（http-pages）の Service Worker を用意できないときに、学習者に見せる文。DOM にも Service Worker にも触れない
import { errorMessage } from '../../../platform/contract';

/** ブラウザに Service Worker の機能そのものがないとき（HTTPS でも localhost でもない場所から開いた、など） */
export const SERVICE_WORKER_UNAVAILABLE =
  'この課題は、ページを配る仕組み（Service Worker）を使います。いまの開き方では、ブラウザが Service Worker を使わせません。HTTPS か localhost で配られた教材を、Chrome のふつうのウィンドウで開いてください。';

/** ブラウザが登録を断ったときの文。断られる原因でいちばん多い設定と直し方を先に書き、ブラウザが出した理由（英語のまま）を最後に添える */
export function registrationFailure(reason: unknown): string {
  const name = reason instanceof Error && reason.name !== 'Error' ? `${reason.name}: ` : '';
  return [
    'この課題は、ページを配る仕組み（Service Worker）を使いますが、ブラウザが登録を断りました。',
    'Chrome の設定で、このサイトのデータの保存（Cookie とサイトデータ）をブロックしていると、登録できません。',
    '設定で、このサイトがデータを保存できるようにしてから、ページを読み込み直してください。',
    `ブラウザが出した理由：${name}${errorMessage(reason)}`,
  ].join('');
}
