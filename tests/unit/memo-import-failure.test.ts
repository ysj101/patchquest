// メモの取り込みで、XML を解析できなかったときに示す文。libxml2 の文（実測）ごとに、添える原因の説明を確かめる
import { describe, expect, it } from 'vitest';
import { importFailureMessage } from '../../apps/memo/import-failure';

const PREFIX = 'XML を取り込めませんでした。';

describe('解析に失敗したときの文', () => {
  it.each([
    ['& をそのまま書いた', 'xmlParseEntityRef: no name', '文字としての & は &amp; と書きます。'],
    ['& のあとの名前を ; で終えていない', "EntityRef: expecting ';'", '実体を使うときは、&名前; のように ; で終えます。'],
    ['決めていない名前を使った', "Entity 'nbsp' not defined", '決めていない名前を、&名前; の形で使っています。'],
    ['< をそのまま書いた', 'StartTag: invalid element name', '文字としての < は &lt; と書きます。'],
    ['タグを閉じていない', 'Premature end of data in tag memo line 1', 'タグが閉じていないか、開くタグと閉じるタグの名前が合っていません。'],
    ['閉じるタグの名前が違う', 'Opening and ending tag mismatch: title line 1 and titel', 'タグが閉じていないか、開くタグと閉じるタグの名前が合っていません。'],
    ['タグで始まっていない', "Start tag expected, '<' not found", 'XML は、<memos> のようなタグで始めます。'],
    ['いちばん外側の要素が 2 つある', 'Extra content at the end of the document', 'いちばん外側の要素は 1 つだけにします。'],
    ['先頭の宣言の中身が合っていない', 'Content error in the internal subset', '先頭の <!DOCTYPE memos [ から ]> までの書き方が合っていません。'],
  ])('%sときは、原因の説明を添え、libxml2 の文も残す', (_name, parserMessage, hint) => {
    const message = importFailureMessage(parserMessage);
    expect(message.startsWith(PREFIX)).toBe(true);
    expect(message).toContain(hint);
    expect(message.endsWith(`（パーサーが出した文：${parserMessage}）`)).toBe(true);
  });

  it('場所の中に " を書いたときは、何行かある libxml2 の文を 1 行にまとめ、宣言の書き方の説明を添える', () => {
    const parserMessage = "Space required before 'NDATA'\nxmlParseEntityDecl: entity file not terminated\nContent error in the internal subset";
    expect(importFailureMessage(parserMessage)).toBe(
      `${PREFIX}<!ENTITY …> の書き方が合っていません。場所の中に " を書くと、そこで場所が終わったとみなされます。（パーサーが出した文：Space required before 'NDATA' / xmlParseEntityDecl: entity file not terminated / Content error in the internal subset）`,
    );
  });

  it.each([
    ['当てはまる原因のない libxml2 の文', 'XML declaration allowed only at the start of the document'],
    ['パーサーを呼ばずに断ったときの文', '取り込みは停止しています'],
    ['空の文', ''],
  ])('%sは、説明を添えずにそのまま示す', (_name, parserMessage) => {
    expect(importFailureMessage(parserMessage)).toBe(`XML を取り込めませんでした：${parserMessage}`);
  });
});
