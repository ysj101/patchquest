// 進み先の課題（manifest.nextMissionIds）の契約：カタログにある別の課題だけを、重複なく書ける
import { describe, expect, it } from 'vitest';
import { validatePack } from '../../platform/contract';
import { samplePack, sampleApp } from '../support/sample-pack';

const MISSION_IDS = [samplePack().manifest.id, 'next-a', 'next-b'];

function problems(nextMissionIds: unknown, missionIds: readonly string[] | null = MISSION_IDS): string[] {
  const pack = samplePack();
  if (nextMissionIds !== undefined) Reflect.set(pack.manifest, 'nextMissionIds', nextMissionIds);
  return validatePack(pack, { app: sampleApp, missionIds: missionIds ?? undefined });
}

describe('進み先の課題の検証', () => {
  it('書いていないパックは、そのまま通る', () => {
    expect(problems(undefined)).toEqual([]);
  });

  it('カタログにある課題を 1 つ以上書けば通る', () => {
    expect(problems(['next-a'])).toEqual([]);
    expect(problems(['next-b', 'next-a'])).toEqual([]);
  });

  it.each<[string, unknown, RegExp]>([
    ['カタログにない課題 ID', ['next-a', 'unknown-mission'], /^nextMissionIds\[1\]: カタログにない課題「unknown-mission」/],
    ['自分自身', [samplePack().manifest.id], /^nextMissionIds\[0\]: 自分自身/],
    ['同じ課題の重複', ['next-a', 'next-a'], /^nextMissionIds\[1\]: 「next-a」が重複しています/],
    ['空の並び', [], /^nextMissionIds: 1件以上必要です/],
    ['空の ID', [''], /^nextMissionIds\[0\]: 空でない文字列/],
    ['文字列でない ID', [1], /^nextMissionIds\[0\]: 空でない文字列/],
    ['配列でない値', 'next-a', /^nextMissionIds: 配列が必要です/],
  ])('%s は拒否する', (_, value, message) => {
    expect(problems(value)).toEqual([expect.stringMatching(message)]);
  });

  it('カタログの課題 ID を渡さない検証では、存在までは確かめない（形だけ確かめる）', () => {
    expect(problems(['unknown-mission'], null)).toEqual([]);
  });
});
