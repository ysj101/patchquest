// 教材アプリ「メモ帳」。非公開メモの CRUD と、共有ページのコメント・スタンプ、演習ハーネスによる利用者の切り替えを持つ
import type { AppModule } from '../../runtimes/browser/app-module';
import { EVENT_LABELS, describeEvent } from './events';
import { USERS, memoFixture } from './fixtures';
import { BASELINE, HOOKS } from './hooks';
import { SCHEMA } from './schema';
import { handle } from './server';
import { EMBEDS } from './stamp-view';
import { MEMO_TESTS } from './tests';
import { render } from './view';

export const memoApp: AppModule = {
  descriptor: {
    id: 'memo',
    version: '1.6.0',
    features: ['memo', 'comments', 'search', 'login-token', 'stamps', 'profile'],
    users: [...USERS],
    entryRoute: '/memos',
    hooks: HOOKS,
  },
  schema: SCHEMA,
  fixtures: { 'memo.default': memoFixture },
  implementations: BASELINE,
  tests: MEMO_TESTS,
  handle,
  // 表示名の入力チェックは、本物の正規表現エンジンで照合する。上限は PHP の既定値（pcre.backtrack_limit）と同じ
  regex: { matchLimit: 1_000_000 },
  render,
  embeds: EMBEDS,
  describeEvent,
  eventLabels: Object.values(EVENT_LABELS),
};
