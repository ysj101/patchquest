// ページを返すアプリ（http-pages）のサーバ役。スコープ（<assets>/pages/）の下へのリクエストを、札の持ち主の Host へ問い合わせ、
// 返ってきた中身を本物の HTTP 応答にしてブラウザへ返す。教材ロジックと状態は持たない（止まるとメモリを失うため）。外へは通信しない
import { HTTP_METHODS, isOneOf, type AppRequest, type AppResponse } from '../../../platform/contract';
import { classifyLocation, externalNotice, failureNotice } from './location';
import { ISOLATION_POLICY, type RelayAnswer, type RelayAsk } from './protocol';

/** lib.dom にない Service Worker の型のうち、ここで使う分 */
interface FetchEventLike {
  request: Request;
  respondWith(response: Promise<Response>): void;
}
interface LifecycleEventLike {
  waitUntil(work: Promise<unknown>): void;
}
interface WindowClientLike {
  postMessage(message: unknown, transfer: Transferable[]): void;
}
interface ServiceWorkerScope {
  registration: { scope: string };
  clients: { claim(): Promise<void>; matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<WindowClientLike[]> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'fetch', listener: (event: FetchEventLike) => void): void;
  addEventListener(type: 'install' | 'activate', listener: (event: LifecycleEventLike) => void): void;
}

const isServiceWorkerScope = (scope: object): scope is ServiceWorkerScope => 'registration' in scope && 'clients' in scope && 'skipWaiting' in scope;

const scope: object = self;
if (!isServiceWorkerScope(scope)) throw new Error('service-worker.ts は Service Worker として読み込む');
const sw = scope;
/** Host の応答を待つ上限。演習用の機械を使う呼び出しの上限（20 秒）より長くする */
const RELAY_TIMEOUT_MS = 30_000;

const plain = (status: number, message: string): Response =>
  new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'content-security-policy': ISOLATION_POLICY } });

/** 基盤が作るページ（教材アプリの応答ではないもの）。隔離の CSP を付ける */
const page = (html: string, status = 200): Response => new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': ISOLATION_POLICY } });

/** 1 つの Host に尋ねる。知らない札・時間切れは null */
function ask(host: WindowClientLike, message: RelayAsk): Promise<RelayAnswer> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      resolve(null);
    }, RELAY_TIMEOUT_MS);
    channel.port1.onmessage = (event: MessageEvent<RelayAnswer>) => {
      clearTimeout(timer);
      resolve(event.data);
    };
    host.postMessage(message, [channel.port2]);
  });
}

/** 開いているすべての学習UIに尋ね、札の持ち主の応答を返す。持ち主がいなければ null */
async function relay(message: RelayAsk): Promise<RelayAnswer> {
  const hosts = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return new Promise((resolve) => {
    let waiting = hosts.length;
    if (waiting === 0) resolve(null);
    for (const host of hosts) {
      void ask(host, message).then((answer) => {
        waiting -= 1;
        if (answer) resolve(answer);
        else if (waiting === 0) resolve(null);
      });
    }
  });
}

/** フォームの送信（POST）の本文を、名前と値の組にする */
async function formBody(request: Request): Promise<Record<string, string>> {
  const body: Record<string, string> = {};
  for (const [name, value] of await request.formData()) if (typeof value === 'string') body[name] = value;
  return body;
}

/**
 * 教材アプリの応答を HTTP 応答にする。location は、アプリの中を指すなら同じ札の下のパスへ書き換える。外のサイトを指すなら、移動させず、
 * 移動しようとしたアドレスを知らせるページに置き換える（アプリの外へは移動させない）。隔離の CSP は、教材アプリのヘッダとは別のポリシーとして必ず付ける
 */
function toHttp(response: AppResponse, pageBase: string): Response {
  const moved = response.headers?.location;
  const movement = moved === undefined ? undefined : classifyLocation(moved);
  if (moved !== undefined && movement === null) throw new Error(`移動先 ${moved} は、アプリの中のパスでも、外のサイトのアドレスでもありません`);
  if (movement?.kind === 'outside') return page(externalNotice(movement.url, `${pageBase}/`));
  const text = typeof response.body === 'string';
  const headers = new Headers({ 'content-type': text ? 'text/html; charset=utf-8' : 'application/json' });
  for (const [name, value] of Object.entries(response.headers ?? {})) {
    if (name !== 'location') headers.append(name, value);
    else if (movement?.kind === 'inside') headers.set(name, `${pageBase}${movement.path}`);
  }
  headers.append('content-security-policy', ISOLATION_POLICY);
  return new Response(typeof response.body === 'string' ? response.body : JSON.stringify(response.body), { status: response.status, headers });
}

async function respond(request: Request): Promise<Response> {
  const [token = '', ...rest] = request.url.slice(sw.registration.scope.length).split('/');
  const { method } = request;
  if (!isOneOf(HTTP_METHODS, method)) return plain(405, 'この方法では呼び出せません');
  const appRequest: AppRequest = { method, path: `/${rest.join('/')}` };
  if (request.method !== 'GET') appRequest.body = await formBody(request);
  const answer = await relay({ pqPages: { token, request: appRequest } });
  if (!answer) return plain(404, 'この画面は、もう使えません。学習画面から開き直してください。');
  const pageBase = `${sw.registration.scope}${token}`;
  try {
    return toHttp(answer.response, pageBase);
  } catch (error) {
    return page(failureNotice(error instanceof Error ? error.message : String(error), `${pageBase}/`), 502);
  }
}

sw.addEventListener('install', (event) => {
  event.waitUntil(sw.skipWaiting());
});
sw.addEventListener('activate', (event) => {
  event.waitUntil(sw.clients.claim());
});
sw.addEventListener('fetch', (event) => {
  event.respondWith(respond(event.request));
});
