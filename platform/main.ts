// 学習UIの入口。動かせないアドレスで開かれたときは、理由と開き方を出して止める
import { startApp } from './ui/app';
import { h } from './ui/dom';

const root = document.getElementById('app');
if (!root) throw new Error('#app が見つかりません');

// 演習の ID と構成のハッシュ（Web Crypto）、ページを返す教材アプリ（Service Worker）は、安全な接続でしか使えない
if (window.isSecureContext) {
  void startApp(root);
} else {
  root.append(
    h(
      'main',
      { role: 'alert' },
      h('h1', {}, 'このアドレスでは、PatchQuest を動かせません'),
      h('p', {}, 'https:// で始まるアドレスか、http://localhost で開いてください。ブラウザが、PatchQuest の使う機能（暗号の計算と Service Worker）を、安全な接続でだけ使えるようにしているためです。'),
    ),
  );
}
