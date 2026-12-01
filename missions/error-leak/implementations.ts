// 課題「エラーの文から、中の作りがもれるのを防ぐ」の実装。データベースのエラーの文と SQL の文を応答に入れる注入と、不十分な対策・正常系を壊す対策。
// 正しい対策（決まった文を返し、くわしい内容はログに残す）は教材アプリの基準実装 memo/name-failure-fixed-message を使う。エラーの文は、本物の SQLite が返したもの
import type { ImplementationRegistry } from '../../platform/contract';
import { logNameFailure, type RespondToNameFailure } from '../../apps/memo/profile';
import { json } from '../../apps/shared/http';
import { RESPOND_TO_NAME_FAILURE } from '../../apps/memo/hook-points';

/** 注入する脆弱な実装。ログに残したうえで、同じ内容（エラーの文と SQL の文）を応答にも入れる */
export const failureWithInternals: RespondToNameFailure = (ctx, failure) => {
  logNameFailure(ctx, failure);
  return json(500, { error: `${failure.message} [SQL: ${failure.sql}]` });
};

/** 対策（不十分）。SQL の文だけを外す。データベースのエラーの文は残り、表と列の名前が読める */
const failureWithoutSql: RespondToNameFailure = (ctx, failure) => {
  logNameFailure(ctx, failure);
  return json(500, { error: failure.message });
};

/** 対策（正常系が壊れる）。失敗を成功として返し、ログにも残さない。利用者も運用する人も、失敗に気づけない */
const failureAsSuccess: RespondToNameFailure = () => json(200, {});

export const IMPLEMENTATIONS: ImplementationRegistry = {
  'error-leak/failure-with-internals': RESPOND_TO_NAME_FAILURE.implement(failureWithInternals),
  'error-leak/failure-without-sql': RESPOND_TO_NAME_FAILURE.implement(failureWithoutSql),
  'error-leak/failure-as-success': RESPOND_TO_NAME_FAILURE.implement(failureAsSuccess),
};
