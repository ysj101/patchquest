// 保存した Content-Security-Policy の値のうち、ブラウザが学習者の意図と違う意味に読む書き方を見つける。値は変えず、注意の文だけを返す

/** 引用符（'）で囲んで書く、決まった言葉。囲まないと、ブラウザはその名前のサーバと読む */
const KEYWORDS = ['self', 'none', 'unsafe-inline', 'unsafe-eval'];

const HEADER_NAME = /^\s*content-security-policy\s*:/i;

/** 値の中の、引用符で囲まれていない決まった言葉（指定の名前のあとに書いたものだけ。重なりは 1 つにまとめる） */
function bareKeywords(value: string): string[] {
  const sources = value.split(';').flatMap((directive) => directive.trim().split(/\s+/).slice(1));
  return KEYWORDS.filter((keyword) => sources.some((source) => source.toLowerCase() === keyword));
}

/** 値についての注意。注意することがなければ空 */
export function policyNotes(value: string): string[] {
  const notes = bareKeywords(value).map((keyword) => `${keyword} が引用符（'）で囲まれていません。ブラウザは、${keyword} という名前のサーバと読みます。決まった言葉として使うときは、'${keyword}' と書きます。`);
  if (HEADER_NAME.test(value)) notes.unshift('値に、ヘッダの名前（Content-Security-Policy:）が入っています。この欄には、名前のあとの値だけを入れます。');
  return notes;
}
