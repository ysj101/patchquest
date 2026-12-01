import { isObj, type AppResponse, type JsonValue } from '../../platform/contract';

export function json(status: number, body: JsonValue): AppResponse {
  return { status, body };
}

/** 断られた応答の理由。本文に error の文がなければ、状態コードを示す */
export function errorText(res: AppResponse): string {
  const { body } = res;
  return isObj(body) && typeof body.error === 'string' ? body.error : `エラー（${res.status}）`;
}
