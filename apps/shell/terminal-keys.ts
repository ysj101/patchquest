// 画面を持つエディタ（vim）へ送るキー入力。キーボードのキーを、端末（vt100）が送るバイトの並びにする。DOM には触れない。
// 文字のキーは、ここでは扱わない（入力欄に入った文字を送る。日本語入力の変換を通すため）

/** キーを押したという出来事のうち、ここで使うもの（KeyboardEvent と同じ名前） */
export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

const ESC = '\u001b';
/** Backspace は、vt100 の定義（^H）で送る */
const NAMED: Record<string, string> = {
  Enter: '\r',
  Backspace: '\b',
  Tab: '\t',
  Escape: ESC,
  Delete: `${ESC}[3~`,
  Home: `${ESC}[1~`,
  End: `${ESC}[4~`,
  PageUp: `${ESC}[5~`,
  PageDown: `${ESC}[6~`,
};
const ARROWS: Record<string, string> = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D' };
/** Ctrl と一緒に押すと制御文字になる記号 */
const CONTROL_SYMBOLS: Record<string, string> = { '@': '\u0000', ' ': '\u0000', '[': ESC, '\\': '\u001c', ']': '\u001d', '^': '\u001e', _: '\u001f' };

/** Ctrl と文字のキーを、制御文字にする（Ctrl+A は 1、Ctrl+Z は 26）。制御文字にならないキーは null */
function controlChar(key: string): string | null {
  if (/^[a-z]$/i.test(key)) return String.fromCharCode(key.toLowerCase().charCodeAt(0) - 96);
  return CONTROL_SYMBOLS[key] ?? null;
}

/**
 * 押したキーを、エディタへ送る並びにする。送らないキーは null（文字のキー、ブラウザに任せる操作）。
 * Shift+Tab は送らない（キーボードだけで、エディタの画面の外へ出られるようにする）。
 * applicationKeys は、エディタが矢印キーをアプリケーション用の並びで送るよう頼んでいるか（TerminalScreen.applicationKeys）
 */
export function keyBytes(press: KeyPress, applicationKeys: boolean): string | null {
  if (press.metaKey || press.altKey) return null;
  if (press.ctrlKey) return controlChar(press.key);
  if (press.key === 'Tab' && press.shiftKey) return null;
  const arrow = ARROWS[press.key];
  if (arrow !== undefined) return `${ESC}${applicationKeys ? 'O' : '['}${arrow}`;
  return NAMED[press.key] ?? null;
}
