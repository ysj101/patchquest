// ページを返すアプリ（http-pages）の Service Worker を用意できないときの文（runtimes/browser/pages/registration.ts）
import { describe, expect, it } from 'vitest';
import { splitSentences } from '../../platform/contract';
import { SERVICE_WORKER_UNAVAILABLE, registrationFailure } from '../../runtimes/browser/pages/registration';

describe('Service Worker を登録できなかったときの文', () => {
  it('原因になる設定と直し方を日本語で先に書き、ブラウザが出した理由を、例外の名前と一緒に最後に添える', () => {
    const message = registrationFailure(new DOMException('Failed to register a ServiceWorker: The user denied permission to use Service Worker.', 'SecurityError'));
    expect(splitSentences(message).slice(0, 3)).toEqual([
      'この課題は、ページを配る仕組み（Service Worker）を使いますが、ブラウザが登録を断りました。',
      'Chrome の設定で、このサイトのデータの保存（Cookie とサイトデータ）をブロックしていると、登録できません。',
      '設定で、このサイトがデータを保存できるようにしてから、ページを読み込み直してください。',
    ]);
    expect(message.endsWith('ブラウザが出した理由：SecurityError: Failed to register a ServiceWorker: The user denied permission to use Service Worker.')).toBe(true);
  });

  it('名前のない例外と、例外でない値でも、理由をそのまま添える', () => {
    expect(registrationFailure(new Error('壊れました'))).toContain('ブラウザが出した理由：壊れました');
    expect(registrationFailure('文字列の理由')).toContain('ブラウザが出した理由：文字列の理由');
    expect(registrationFailure(undefined)).toContain('ブラウザが出した理由：undefined');
  });

  it('機能そのものがないときの文は、開き方を案内する', () => {
    expect(SERVICE_WORKER_UNAVAILABLE).toContain('HTTPS か localhost');
  });
});
