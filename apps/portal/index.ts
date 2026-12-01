// 教材アプリ「社内ポータル」。リクエストごとにページ（HTML）と応答ヘッダを返し、ブラウザが本物の HTTP 応答として開く（必要機能 http-pages）。
// サインインと、サインインのあとに もとのページへ戻るリダイレクトを持つ
import type { AppModule } from '../../runtimes/browser/app-module';
import { EVENT_LABELS, describeEvent, describeExchange } from './events';
import { USERS, portalFixture } from './fixtures';
import { BASELINE, HOOKS } from './hooks';
import { HOME_ROUTE } from './pages';
import { SCHEMA } from './schema';
import { handle } from './server';
import { PORTAL_TESTS } from './tests';

export const portalApp: AppModule = {
  descriptor: {
    id: 'portal',
    version: '1.0.1',
    features: ['signin', 'notices'],
    users: [...USERS],
    entryRoute: HOME_ROUTE,
    hooks: HOOKS,
  },
  schema: SCHEMA,
  fixtures: { 'portal.default': portalFixture },
  implementations: BASELINE,
  tests: PORTAL_TESTS,
  handle,
  pages: {},
  describeEvent,
  describeExchange,
  eventLabels: Object.values(EVENT_LABELS),
  // 操作はページの中のリンクとフォームで行う。ページを通すと、ブラウザが応答に従うところまで見える
  requestEditor: false,
};
