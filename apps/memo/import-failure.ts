// 取り込みの XML を解析できなかったときに、利用者へ示す文を作る。libxml2 の英語の文に、よくある原因の説明を日本語で添える

interface KnownCause {
  /** libxml2 の文のうち、この原因のときに出るもの */
  pattern: RegExp;
  hint: string;
}

/** よくある原因だけを挙げる。上にあるものを先に選ぶ（1 つの失敗で、libxml2 は何行も出すことがある） */
const KNOWN_CAUSES: KnownCause[] = [
  {
    pattern: /xmlParseEntityRef: no name|EntityRef: expecting ';'/,
    hint: '& をそのまま書いていませんか。文字としての & は &amp; と書きます。実体を使うときは、&名前; のように ; で終えます。',
  },
  { pattern: /Entity '[^']*' not defined/, hint: '決めていない名前を、&名前; の形で使っています。先頭の <!ENTITY 名前 …> で決めた名前だけが使えます。' },
  { pattern: /StartTag: invalid element name/, hint: '< をそのまま書いていませんか。文字としての < は &lt; と書きます。' },
  { pattern: /xmlParseEntityDecl|SystemLiteral/, hint: '<!ENTITY …> の書き方が合っていません。場所の中に " を書くと、そこで場所が終わったとみなされます。' },
  { pattern: /Premature end of data|Opening and ending tag mismatch/, hint: 'タグが閉じていないか、開くタグと閉じるタグの名前が合っていません。<title> は </title> で閉じます。' },
  { pattern: /Start tag expected/, hint: 'XML は、<memos> のようなタグで始めます。' },
  { pattern: /Extra content at the end of the document/, hint: 'いちばん外側の要素は 1 つだけにします。<memos> を閉じたあとには、何も書けません。' },
  { pattern: /internal subset/, hint: '先頭の <!DOCTYPE memos [ から ]> までの書き方が合っていません。' },
];

/**
 * 解析に失敗したときの文。parserMessage は、libxml2 が出した文（英語。何行かあることがある）。
 * 当てはまる原因がなければ、libxml2 の文だけを示す
 */
export function importFailureMessage(parserMessage: string): string {
  const cause = KNOWN_CAUSES.find(({ pattern }) => pattern.test(parserMessage));
  if (!cause) return `XML を取り込めませんでした：${parserMessage}`;
  const original = parserMessage.split('\n').join(' / ');
  return `XML を取り込めませんでした。${cause.hint}（パーサーが出した文：${original}）`;
}
