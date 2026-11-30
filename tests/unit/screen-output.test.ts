// 画面を持つエディタの出力をためて渡す処理（apps/shell/linux/screen-output.ts）
import { describe, expect, it } from 'vitest';
import { ScreenOutput } from '../../apps/shell/linux/screen-output';

const encoder = new TextEncoder();
const END = '\u0002PQ-END\u0003';

function pushed(output: ScreenOutput, ...chunks: (string | number[])[]): ScreenOutput {
  for (const chunk of chunks) for (const byte of typeof chunk === 'string' ? encoder.encode(chunk) : chunk) output.push(byte);
  return output;
}

describe('エディタの出力をためて、文字列にして渡す', () => {
  it('ためた出力を渡し、渡したものは残さない', () => {
    const output = pushed(new ScreenOutput(), 'abc');
    expect(output.received).toBe(3);
    expect(output.take()).toBe('abc');
    expect(output.take()).toBe('');
    expect(output.ended).toBe(false);
  });

  it('文字の途中で切れたバイトは、続きが届いてから渡す', () => {
    const [first = 0, ...rest] = encoder.encode('あ');
    const output = pushed(new ScreenOutput(), 'x', [first]);
    expect(output.take()).toBe('x');
    pushed(output, rest);
    expect(output.take()).toBe('あ');
  });

  it('終わりの印が届いたら、印を出力に混ぜずに、エディタが終わったことを覚える', () => {
    const output = pushed(new ScreenOutput(), `bye${END}`);
    expect([output.finished, output.ended]).toEqual([true, true]);
    expect(output.take()).toBe('bye');
    pushed(output, 'あとの出力');
    expect(output.take()).toBe('');
  });

  it('終わりの印の途中かもしれない末尾は、続きが届くまで渡さない', () => {
    const output = pushed(new ScreenOutput(), 'a\u0002PQ');
    expect(output.take()).toBe('a');
    pushed(output, '-END\u0003');
    expect(output.finished).toBe(true);
    expect(output.take()).toBe('');
  });

  it('印に似ているだけの出力は、そのまま渡す', () => {
    const output = pushed(new ScreenOutput(), '\u0002PQ-ENDING\u0003x');
    expect(output.finished).toBe(false);
    expect(output.take()).toBe('\u0002PQ-ENDING\u0003x');
    expect(pushed(new ScreenOutput(), 'D\u0003').take()).toBe('D\u0003');
  });

  it('途中で止められたら、終わったことだけを覚え、自分で終わったことにはしない', () => {
    const output = pushed(new ScreenOutput(), 'ab\u0002P');
    output.end();
    expect([output.finished, output.ended]).toEqual([false, true]);
    expect(output.take()).toBe('ab\u0002P');
  });
});
