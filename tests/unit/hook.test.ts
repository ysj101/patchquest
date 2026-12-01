import { describe, expect, it } from 'vitest';
import { Hook, isIssuedImplementation, validatePack } from '../../platform/contract';
import { noop, sampleApp, samplePack } from '../support/sample-pack';

type Greet = (name: string) => string;

describe('Hook', () => {
  it('implement で作った実装を run に渡すと、登録した関数がそのまま返る', () => {
    const greet = new Hook<Greet>('test.greet');
    const hello: Greet = (name) => `こんにちは、${name}`;
    const entry = greet.implement(hello);
    expect(entry.hook).toBe('test.greet');
    expect(greet.run(entry)).toBe(hello);
    expect(greet.run(entry)('alice')).toBe('こんにちは、alice');
  });

  it('同じ ID でも、別の札で作った実装は受け取らない', () => {
    const entry = new Hook<Greet>('test.greet').implement((name) => name);
    expect(() => new Hook<Greet>('test.greet').run(entry)).toThrow('フック test.greet の札で作った実装ではありません');
  });

  it('登録されていない実装（undefined）と、札を通さずに書いた実装は受け取らない', () => {
    const greet = new Hook<Greet>('test.greet');
    expect(() => greet.run(undefined)).toThrow(/札で作った実装ではありません/);
    expect(() => greet.run({ hook: 'test.greet', run: (name: string) => name })).toThrow(/札で作った実装ではありません/);
  });
});

describe('isIssuedImplementation', () => {
  it('札の implement で作った実装だけを、札で作ったものと答える', () => {
    expect(isIssuedImplementation(new Hook<Greet>('test.greet').implement((name) => name))).toBe(true);
    for (const value of [{ hook: 'test.greet', run: () => '' }, null, undefined, 'test.greet']) expect(isIssuedImplementation(value)).toBe(false);
  });
});

describe('validatePack', () => {
  it('フックの札を通さずに書いた実装は拒否する（札から取り出せないため）', () => {
    const pack = samplePack();
    pack.implementations['sample/no-owner-check'] = { hook: 'memo.read.authorize', run: noop };
    expect(validatePack(pack, { app: sampleApp })).toEqual(['implementations.sample/no-owner-check: フックの札の implement で作ってください']);
  });
});
