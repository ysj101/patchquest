// 画面を持つエディタ（vim）へ送るキー入力（apps/shell/terminal-keys.ts）
import { describe, expect, it } from 'vitest';
import { keyBytes, type KeyPress } from '../../apps/shell/terminal-keys';

const press = (key: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...modifiers });
const ESC = '\u001b';

describe('キーを、端末が送る並びにする', () => {
  it('Enter・Esc・Tab・Backspace は、制御文字 1 つで送る', () => {
    expect(['Enter', 'Escape', 'Tab', 'Backspace'].map((key) => keyBytes(press(key), false))).toEqual(['\r', ESC, '\t', '\b']);
  });

  it('矢印キーは、エディタが頼んだ送り方で送る', () => {
    expect(['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].map((key) => keyBytes(press(key), false))).toEqual([`${ESC}[A`, `${ESC}[B`, `${ESC}[C`, `${ESC}[D`]);
    expect(keyBytes(press('ArrowUp'), true)).toBe(`${ESC}OA`);
  });

  it('Delete・Home・End・PageUp・PageDown は、エディタの設定（guest/vimrc）に合わせた並びで送る', () => {
    expect(['Delete', 'Home', 'End', 'PageUp', 'PageDown'].map((key) => keyBytes(press(key), false))).toEqual([`${ESC}[3~`, `${ESC}[1~`, `${ESC}[4~`, `${ESC}[5~`, `${ESC}[6~`]);
  });

  it('Ctrl と文字・記号のキーは、制御文字にする', () => {
    const ctrl = (key: string) => keyBytes(press(key, { ctrlKey: true }), false);
    expect([ctrl('a'), ctrl('F'), ctrl('z'), ctrl('['), ctrl('@'), ctrl(' '), ctrl('\\'), ctrl(']'), ctrl('^'), ctrl('_')]).toEqual(['\u0001', '\u0006', '\u001a', ESC, '\u0000', '\u0000', '\u001c', '\u001d', '\u001e', '\u001f']);
    expect(ctrl('1')).toBeNull();
    expect(ctrl('Enter')).toBeNull();
  });

  it('文字のキーは送らない（入力欄に入った文字を送る）', () => {
    expect(keyBytes(press('a'), false)).toBeNull();
    expect(keyBytes(press('あ'), false)).toBeNull();
    expect(keyBytes(press('Shift', { shiftKey: true }), false)).toBeNull();
  });

  it('Shift+Tab と、Alt・Meta を押した操作は、ブラウザに任せる', () => {
    expect(keyBytes(press('Tab', { shiftKey: true }), false)).toBeNull();
    expect(keyBytes(press('v', { metaKey: true }), false)).toBeNull();
    expect(keyBytes(press('ArrowLeft', { altKey: true }), false)).toBeNull();
  });
});
