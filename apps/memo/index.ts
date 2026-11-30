// 教材アプリ「メモ帳」。非公開メモの CRUD と、共有ページのコメント・スタンプ・検索・XML からの取り込み、演習ハーネスによる利用者の切り替えを持つ
import type { AppModule } from '../../runtimes/browser/app-module';
import { EVENT_LABELS, describeEvent, describeExchange } from './events';
import { USERS, memoFixture } from './fixtures';
import { BASELINE, HOOKS } from './hooks';
import { IMPORT_TESTS } from './import-tests';
import { SCHEMA } from './schema';
import { handle } from './server';
import { EMBEDS } from './stamp-view';
import { MEMO_TESTS } from './tests';
import { render } from './view';

export const memoApp: AppModule = {
  descriptor: {
    id: 'memo',
    version: '1.8.0',
    features: ['memo', 'comments', 'search', 'login-token', 'stamps', 'import', 'profile'],
    users: [...USERS],
    entryRoute: '/memos',
    hooks: HOOKS,
  },
  schema: SCHEMA,
  fixtures: { 'memo.default': memoFixture },
  implementations: BASELINE,
  tests: [...MEMO_TESTS, ...IMPORT_TESTS],
  handle,
  // 表示名の入力チェックは、本物の正規表現エンジンで照合する。上限は PHP の既定値（pcre.backtrack_limit）と同じ
  regex: { matchLimit: 1_000_000 },
  render,
  embeds: EMBEDS,
  describeEvent,
  describeExchange,
  eventLabels: Object.values(EVENT_LABELS),
};
