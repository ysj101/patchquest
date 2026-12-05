// メモ帳が記録する観測イベントの説明（調査パネルで表示する）。計測した値だけを示し、推測で原因を断定しない
import { isObj, isOneOf, keysOf, type AppRequest, type AppResponse, type ExchangeDescription, type JsonValue, type ObservedEvent } from '../../platform/contract';

/** 観測ログの項目名。表示と、課題パックの文章が名指しできる名前（AppModule.eventLabels）の両方に使う */
export const EVENT_LABELS = {
  'authz.decision': '認可',
  'sql.query': 'SQL',
  'sql.error': 'SQL の失敗',
  'validation.failed': '入力検証',
  'comment.rendered': '画面に出たコメント',
  'regex.match': '正規表現',
  'xml.parse': 'XML の解析',
  'message.received': '届いたメッセージ',
  'token.checked': 'トークン',
} as const;

/** 記録した値を、そのまま文字にする。文字列でなければ JSON にする */
const shown = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : JSON.stringify(value ?? null));

/** パーサーが読もうとした資源 1 件。渡したバイト数は実測 */
function describeResource(resource: JsonValue): string {
  if (!isObj(resource)) return shown(resource);
  const outcome = resource.opened === true ? `渡した ${shown(resource.bytes)} バイト` : '開けなかった';
  return `${shown(resource.uri)}（${outcome}）`;
}

/** 値が空でない配列なら、各要素を describe して sep でつなぐ。そうでなければ「なし」 */
const listed = (value: JsonValue | undefined, describe: (item: JsonValue) => string, sep: string): string =>
  Array.isArray(value) && value.length > 0 ? value.map(describe).join(sep) : 'なし';

/** XML の解析。渡したオプション、求められた資源と渡したバイト数、失敗したときはその理由 */
function describeXmlParse(data: ObservedEvent['data']): string {
  const failure = typeof data.error === 'string' ? `\n解析の失敗：${data.error}` : '';
  return `${EVENT_LABELS['xml.parse']}：オプション ${listed(data.options, shown, ' | ')}\n求められた資源：${listed(data.resources, describeResource, '、')}${failure}`;
}

/**
 * 取り込みのやり取りは、取り込んだ XML を書いたとおりに示す（JSON の文字列のままでは、改行が \\n になって読めない）。
 * ほかのやり取りは説明しない（リクエストと応答をそのまま示す）
 */
export function describeExchange(request: AppRequest, response: AppResponse): ExchangeDescription | null {
  if (request.method !== 'POST' || request.path !== '/api/import' || !isObj(request.body) || typeof request.body.xml !== 'string') return null;
  return {
    mark: { ok: response.status < 400, text: String(response.status) },
    blocks: [
      { title: '取り込んだ XML', text: request.body.xml },
      { title: `応答（status ${response.status}）`, text: JSON.stringify(response.body, null, 2) },
    ],
  };
}

/** 「スタンプを送る」画面にメッセージを送った窓（message.received の sender）の、観測ログでの呼び名 */
export const MESSAGE_SENDERS = { picker: 'スタンプの部品', ad: '広告の枠', other: 'そのほかの窓' } as const;
export type MessageSender = keyof typeof MESSAGE_SENDERS;

const senderLabel = (sender: unknown): string => {
  if (isOneOf(keysOf(MESSAGE_SENDERS), sender)) return MESSAGE_SENDERS[sender];
  return `不明（${JSON.stringify(sender)}）`;
};

/** トークンの判断と、教材ロジックが測った署名の照合の結果 */
function describeToken(data: ObservedEvent['data']): string {
  const decision = data.decision === 'accept' ? '受け付けた' : '断った';
  const reason = typeof data.reason === 'string' ? data.reason : '理由の記録なし';
  const subject = typeof data.subject === 'string' ? data.subject : '読めない';
  const signature = data.signatureValid === true ? '鍵で計算した値と合う' : '鍵で計算した値と合わない';
  return `${EVENT_LABELS['token.checked']}：${decision}（${reason}）・トークンに書かれた利用者 ${subject}・署名 ${signature}`;
}

const count = (value: JsonValue | undefined) => Number(value).toLocaleString('ja-JP');
const text = (value: JsonValue | undefined) => (typeof value === 'string' ? value : JSON.stringify(value));

const REGEX_OUTCOME: Record<string, (data: ObservedEvent['data']) => string> = {
  match: () => '一致した',
  'no-match': () => '一致しない',
  // 上限（match limit）はエンジンの中の処理の数え方で、「試した回数」とは別のもの
  limit: (data) => `結論が出ないまま打ち切り（エンジンの処理の上限 match limit ${count(data.matchLimit)} に達した）`,
};

/** 照合の記録。回数は、エンジンがパターンの項目を試した回数（callout の回数）で、後戻りの回数そのものではない */
function describeRegexMatch(data: ObservedEvent['data']): string | null {
  const outcome = typeof data.outcome === 'string' ? REGEX_OUTCOME[data.outcome] : undefined;
  if (!outcome) return null;
  return [
    `${EVENT_LABELS['regex.match']}：${text(data.pattern)}（${text(data.engine)}）`,
    `入力：${text(data.subject)}（${count(data.length)} 文字）`,
    `結果：${outcome(data)}`,
    `パターンの項目を試した回数：${count(data.steps)} 回`,
  ].join('\n');
}

/** 画面に出たコメント。1 行目は画面の文字、2 行目（html があるとき）は、ブラウザがその場所の要素から書き戻した HTML */
function describeRenderedComment(data: ObservedEvent['data']): string | null {
  if (typeof data.text !== 'string') return null;
  const lines = [`${EVENT_LABELS['comment.rendered']}：${data.text}`];
  if (typeof data.html === 'string') lines.push(`ブラウザが組み立てた HTML：${data.html}`);
  return lines.join('\n');
}

export function describeEvent(event: ObservedEvent): string | null {
  const d = event.data;
  switch (event.type) {
    case 'authz.decision':
      return `${EVENT_LABELS['authz.decision']}：${d.decision === 'allow' ? '許可' : '拒否'}（${String(d.reason)}）・主体 ${String(d.subject)}・対象 ${String(d.resource)}・所有者 ${String(d.owner)}`;
    case 'sql.query':
      return `${EVENT_LABELS['sql.query']}：${String(d.sql)}\nバインド値：${JSON.stringify(d.bind)}\n返却行：${String(d.rows)} 件・所有者 ${JSON.stringify(d.owners)}`;
    case 'sql.error':
      return `${EVENT_LABELS['sql.error']}：${String(d.message)}\n${String(d.sql)}`;
    case 'validation.failed':
      return `${EVENT_LABELS['validation.failed']}：${String(d.message)}`;
    case 'comment.rendered': {
      return describeRenderedComment(d);
    }
    case 'regex.match':
      return describeRegexMatch(d);
    case 'xml.parse':
      return describeXmlParse(d);
    case 'message.received':
      // 1 行目は観測ログの見出しにも出る。開かなくても、受け入れたか捨てたかが分かるようにする
      return [
        `${EVENT_LABELS['message.received']}：${typeof d.data === 'string' ? d.data : JSON.stringify(d.data)} → ${d.accepted === true ? '受け入れた' : '捨てた'}`,
        `送り主の窓（event.source）：${senderLabel(d.sender)}`,
        `送り主のオリジン（event.origin）：${JSON.stringify(d.origin)}`,
        d.accepted === true ? '結果：受け入れた（スタンプを書き込んだ）' : '結果：捨てた（何も書き込まない）',
      ].join('\n');
    case 'token.checked':
      return describeToken(d);
    default:
      return null;
  }
}
