// カードのコマンドの「置き換える部分」（〈…〉で囲んだ部分）の見分け方と、書き誤りの検証を確かめる
import { describe, expect, it } from 'vitest';
import { splitCommandSlots, validatePack } from '../../platform/contract';
import { sampleApp as app, samplePack } from '../support/sample-pack';

const MISTAKES = ['cat 〈閉じていない', 'cat 〈〉', 'cat 〈 〉', 'cat 〈〈入れ子〉〉', 'cat 開いていない〉'];

describe('splitCommandSlots', () => {
  it('〈…〉で囲んだ部分を置き換える部分、残りをそのまま打つ部分として、囲みの記号を除いて返す', () => {
    expect(splitCommandSlots('echo 〈足す行〉 >> update.sh')).toEqual([
      { slot: false, text: 'echo ' },
      { slot: true, text: '足す行' },
      { slot: false, text: ' >> update.sh' },
    ]);
    expect(splitCommandSlots('cp 〈元〉 〈先〉')).toEqual([
      { slot: false, text: 'cp ' },
      { slot: true, text: '元' },
      { slot: false, text: ' ' },
      { slot: true, text: '先' },
    ]);
  });

  it('囲みのないコマンドは、そのまま打つ部分 1 つとして返す', () => {
    expect(splitCommandSlots("sed -i '$d' update.sh")).toEqual([{ slot: false, text: "sed -i '$d' update.sh" }]);
  });

  it.each(MISTAKES)('書き誤り「%s」は null を返す', (command) => {
    expect(splitCommandSlots(command)).toBeNull();
  });
});

describe('カードのコマンドの検証', () => {
  it('置き換える部分を〈…〉で囲んだコマンドを受け付ける', () => {
    const pack = samplePack();
    pack.manifest.approach = { cards: [{ title: '見出し', commands: ['sudo cat 〈ファイルのパス〉'], observe: '見るところ' }] };
    expect(validatePack(pack, { app })).toEqual([]);
  });

  it.each(MISTAKES)('コマンド「%s」の囲みが誤っていれば拒否する', (command) => {
    const pack = samplePack();
    pack.manifest.approach = { cards: [{ title: '見出し', commands: ['ls', command], observe: '見るところ' }] };
    expect(validatePack(pack, { app })).toEqual([expect.stringContaining('approach.cards[0].commands[1]: 置き換える部分は')]);
  });
});
