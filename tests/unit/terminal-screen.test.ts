// 画面を持つエディタ（vim）の出力の解釈（apps/shell/terminal-screen.ts）。vt100 の制御文字を、行と桁のます目に反映する
import { describe, expect, it } from 'vitest';
import { BOLD, REVERSE, TerminalScreen, UNDERLINE, charWidth } from '../../apps/shell/terminal-screen';

const ESC = '\u001b';
const CSI = `${ESC}[`;

/** 3 行 10 桁の画面に出力を書いた結果 */
function written(output: string, rows = 3, cols = 10): TerminalScreen {
  const screen = new TerminalScreen(rows, cols);
  screen.write(output);
  return screen;
}

describe('文字と行の送り', () => {
  it('文字を左から並べ、改行と行頭への戻りで次の行へ進む', () => {
    const screen = written('ab\r\ncd');
    expect(screen.text()).toEqual(['ab', 'cd', '']);
    expect(screen.cursor).toEqual({ row: 1, col: 2 });
  });

  it('右の端まで書いたあとの文字は、次の行の先頭に書く。端に書いただけでは行を改めない', () => {
    const edge = written('0123456789');
    expect(edge.cursor).toEqual({ row: 0, col: 9 });
    edge.write('a');
    expect(edge.text()).toEqual(['0123456789', 'a', '']);
  });

  it('いちばん下の行で改行すると、画面を 1 行上へ送る', () => {
    expect(written('1\r\n2\r\n3\r\n4').text()).toEqual(['2', '3', '4']);
  });

  it('後退・タブ・ベルなどの制御文字を扱う', () => {
    const screen = written('abc\b\bX\tY\u0007\u000e');
    expect(screen.text()[0]).toBe('aXc     Y');
    expect(written('\b').cursor).toEqual({ row: 0, col: 0 });
    expect(written('123456789\t\tz').text()[0]).toBe('123456789z');
  });

  it('全角の文字は 2 ますを使い、右の端に半分しか入らないときは次の行へ送る', () => {
    const screen = written('あい');
    expect(screen.cells(0).slice(0, 4).map((cell) => cell.width)).toEqual([2, 0, 2, 0]);
    expect(screen.cursor.col).toBe(4);
    expect(written('123456789あ').text()).toEqual(['123456789', 'あ', '']);
  });

  it('全角の文字の半分に上書きすると、残りの半分は空白になる', () => {
    expect(written(`あい${CSI}1;2Hx`).text()[0]).toBe(' xい');
    expect(written(`あい${CSI}1;1Hx`).text()[0]).toBe('x い');
  });

  it('幅のない文字は、手前の文字に重ねる', () => {
    const screen = written('がx');
    expect(screen.cells(0)[0]?.char).toBe('が');
    expect(screen.cursor.col).toBe(3);
    expect(written('゙a').text()[0]).toBe('a');
    expect(written('012345678が').cells(1)[0]?.char).toBe('が');
    expect(written('0123456789́').cells(0)[9]?.char).toBe('9́');
  });

  it('文字の幅は、全角と絵文字が 2、重ねる記号が 0、ほかは 1', () => {
    expect(['a', 'é', 'あ', '漢', 'Ａ', '😀', '́', '​', '①'].map(charWidth)).toEqual([1, 1, 2, 2, 2, 2, 0, 0, 1]);
  });
});

describe('カーソルの移動', () => {
  it('行と桁の指定（1 から）で移り、画面の外は端に寄せる', () => {
    expect(written(`${CSI}2;3H`).cursor).toEqual({ row: 1, col: 2 });
    expect(written(`${CSI}H`).cursor).toEqual({ row: 0, col: 0 });
    expect(written(`${CSI}9;99f`).cursor).toEqual({ row: 2, col: 9 });
    expect(written(`${CSI}2;3H${CSI}3G`).cursor).toEqual({ row: 1, col: 2 });
    expect(written(`${CSI}2;3H${CSI}3d`).cursor).toEqual({ row: 2, col: 2 });
  });

  it('上下左右と、行頭への移動', () => {
    expect(written(`${CSI}2;5H${CSI}A${CSI}2C${CSI}3D`).cursor).toEqual({ row: 0, col: 3 });
    expect(written(`${CSI}B${CSI}5B`).cursor).toEqual({ row: 2, col: 0 });
    expect(written(`abc${CSI}E`).cursor).toEqual({ row: 1, col: 0 });
    expect(written(`${CSI}3;4H${CSI}2F`).cursor).toEqual({ row: 0, col: 0 });
  });

  it('位置と飾りを覚えて、戻せる', () => {
    const screen = written(`${CSI}2;3H${CSI}7m${ESC}7${CSI}H${CSI}m${ESC}8x`);
    expect(screen.cursor).toEqual({ row: 1, col: 3 });
    expect(screen.cells(1)[2]?.attr).toBe(REVERSE);
    expect(written(`ab${CSI}s\r\n${CSI}ux`).text()[0]).toBe('abx');
  });
});

describe('消去と、行・文字のずらし', () => {
  const FULL = '0123456789\r\nabcdefghij\r\nABCDEFGHIJ';

  it('行の一部と全部を消す', () => {
    expect(written(`${FULL}${CSI}2;4H${CSI}K`).text()[1]).toBe('abc');
    expect(written(`${FULL}${CSI}2;4H${CSI}1K`).text()[1]).toBe('    efghij');
    expect(written(`${FULL}${CSI}2;4H${CSI}2K`).text()[1]).toBe('');
    expect(written(`${FULL}${CSI}2;4H${CSI}3X`).text()[1]).toBe('abc   ghij');
  });

  it('画面の一部と全部を消す', () => {
    expect(written(`${FULL}${CSI}2;4H${CSI}J`).text()).toEqual(['0123456789', 'abc', '']);
    expect(written(`${FULL}${CSI}2;4H${CSI}1J`).text()).toEqual(['', '    efghij', 'ABCDEFGHIJ']);
    expect(written(`${FULL}${CSI}2J`).text()).toEqual(['', '', '']);
    expect(written(`${FULL}${CSI}9J`).text()[0]).toBe('0123456789');
    expect(written(`${FULL}${CSI}9K`).text()[2]).toBe('ABCDEFGHIJ');
  });

  it('行を入れる・消す・送る', () => {
    expect(written(`${FULL}${CSI}2;1H${CSI}L`).text()).toEqual(['0123456789', '', 'abcdefghij']);
    expect(written(`${FULL}${CSI}1;1H${CSI}M`).text()).toEqual(['abcdefghij', 'ABCDEFGHIJ', '']);
    expect(written(`${FULL}${CSI}S`).text()).toEqual(['abcdefghij', 'ABCDEFGHIJ', '']);
    expect(written(`${FULL}${CSI}T`).text()).toEqual(['', '0123456789', 'abcdefghij']);
    expect(written(`${FULL}${CSI}9M`).text()).toEqual(['0123456789', 'abcdefghij', '']);
  });

  it('文字を入れる・消す', () => {
    expect(written(`${FULL}${CSI}1;3H${CSI}2@`).text()[0]).toBe('01  234567');
    expect(written(`${FULL}${CSI}1;3H${CSI}2P`).text()[0]).toBe('01456789');
  });

  it('送りの範囲を決めると、その中だけが送られる', () => {
    const screen = written(`1\r\n2\r\n3\r\n4${CSI}2;3r${CSI}3;1H\nx`, 4);
    expect(screen.text()).toEqual(['1', '3', 'x', '4']);
    screen.write(`${CSI}2;1H${ESC}M`);
    expect(screen.text()).toEqual(['1', '', '3', '4']);
    // 範囲の外の行では、行の出し入れをしない
    screen.write(`${CSI}4;1H${CSI}L`);
    expect(screen.text()).toEqual(['1', '', '3', '4']);
    // 範囲を戻す。上下が逆などの指定は無視する
    screen.write(`${CSI}3;2r${CSI}r${CSI}4;1H\n`);
    expect(screen.text()).toEqual(['', '3', '4', '']);
  });

  it('上へ戻る送りと下へ進む送り', () => {
    expect(written(`a\r\nb${ESC}M${ESC}Mx`).text()).toEqual([' x', 'a', 'b']);
    expect(written(`a${ESC}Db${ESC}Ec`).text()).toEqual(['a', ' b', 'c']);
  });
});

describe('飾りと、端末の動き方の切り替え', () => {
  it('太字・下線・反転を付け外しする。色の指定は無視する', () => {
    const screen = written(`${CSI}1;4;7ma${CSI}22;24mb${CSI}27mc${CSI}31;1md${CSI}0me${CSI}7m${CSI}mf`);
    expect(screen.cells(0).slice(0, 6).map((cell) => cell.attr)).toEqual([BOLD | UNDERLINE | REVERSE, REVERSE, 0, BOLD, 0, 0]);
  });

  it('矢印キーの送り方と、カーソルを見せるかどうかを覚える', () => {
    const screen = written(`${CSI}?1h${CSI}?25l`);
    expect([screen.applicationKeys, screen.cursorVisible]).toEqual([true, false]);
    screen.write(`${CSI}?1;25l${CSI}?25h${CSI}?2004h${CSI}?1x`);
    expect([screen.applicationKeys, screen.cursorVisible]).toEqual([false, true]);
  });

  it('別の画面への切り替えでは画面を消し、端末の初期化では、すべてを最初の状態へ戻す', () => {
    expect(written(`abc${CSI}?1049h`).text()).toEqual(['', '', '']);
    const screen = written(`abc${CSI}7m${CSI}2;3r${CSI}?1h${CSI}?25l${ESC}c`);
    screen.write('x');
    expect(screen.text()).toEqual(['x', '', '']);
    expect(screen.cells(0)[0]?.attr).toBe(0);
    expect([screen.applicationKeys, screen.cursorVisible]).toEqual([false, true]);
  });

  it('知らない制御文字・文字集合の切り替え・端末への問い合わせ・題名の指定は、画面に出さずに読み飛ばす', () => {
    const screen = written(`a${ESC}(B${ESC}=${ESC}>${CSI}>c${CSI}6n${CSI}!p${ESC}]0;題名\u0007b${ESC}P1$r${ESC}\\c${ESC}]2;x${ESC}y\u0007${ESC}Zd\u007f`);
    expect(screen.text()[0]).toBe('abcd');
  });

  it('画面にない行は読めない', () => {
    expect(() => new TerminalScreen(2, 2).cells(5)).toThrow('画面に 5 行目はありません');
  });
});
