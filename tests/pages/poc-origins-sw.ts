// PoC（Issue #233）：別サイトから届いたリクエストで、Service Worker に何が見えるかを返す。E2E（poc-origins.spec.ts）が登録する
// 製品の Service Worker（runtimes/browser/pages/）はリクエストのヘッダを教材アプリへ渡さないので、Cookie が見えるかはこれで確かめる

interface FetchScope {
  addEventListener(type: 'fetch', listener: (event: { request: Request; respondWith(response: Promise<Response>): void }) => void): void;
}
const isFetchScope = (scope: object): scope is FetchScope => 'addEventListener' in scope && 'registration' in scope;

const scope: object = self;
if (!isFetchScope(scope)) throw new Error('poc-origins-sw.ts は Service Worker として読み込む');
const sw = scope;

/** 受け取ったリクエスト（方法と本文）を body の data-note に入れた文書 */
const received = (note: string) =>
  `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>PoC 文書</title></head><body data-note="${encodeURIComponent(note)}"><p>PoC 文書</p></body></html>`;

/** echo：受け取ったリクエストを文書で返す。api：Service Worker が見たリクエストの Cookie ヘッダを返す */
async function respond(request: Request): Promise<Response> {
  switch (new URL(request.url).pathname.split('/').pop()) {
    case 'echo':
      return new Response(received(`${request.method} ${await request.text()}`), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    case 'api':
      return new Response(JSON.stringify({ cookie: request.headers.get('cookie') }), { headers: { 'content-type': 'application/json' } });
    default:
      return new Response('not found', { status: 404 });
  }
}

sw.addEventListener('fetch', (event) => {
  event.respondWith(respond(event.request));
});
