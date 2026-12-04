// 解決した課題の振り返りに出す、進み先の案内。一覧に出ているか・設定で出せるか・すでに解決したかで内容が決まる
import { describe, expect, it } from 'vitest';
import type { MissionPack } from '../../platform/contract';
import type { MissionFilter } from '../../platform/ui/effect-settings';
import { SHOW_ADVANCED_LABEL, SHOW_BETA_LABEL } from '../../platform/ui/labels';
import { hiddenBy } from '../../platform/ui/mission-visibility';
import { nextMissions, solvedMissionIds } from '../../platform/ui/next-missions';
import { makeAttempt } from '../support/attempt';
import { advancedPack } from '../support/advanced-pack';
import { betaPack } from '../support/beta-pack';
import { testPack } from '../support/test-pack';

const NONE: MissionFilter = { showBeta: false, showAdvanced: false };
const ALL: MissionFilter = { showBeta: true, showAdvanced: true };
const advancedBetaPack: MissionPack = { manifest: { ...advancedPack.manifest, id: 'test-advanced-beta', title: '応用のベータ版', release: 'beta' }, implementations: {} };
const catalogPacks = [testPack, betaPack, advancedPack, advancedBetaPack];
const learning = (nextMissionIds?: string[]): MissionPack => ({ ...testPack, manifest: { ...testPack.manifest, id: 'learning', nextMissionIds } });
const NO_SOLVED = new Set<string>();

describe('進み先の案内', () => {
  it('進み先を書いていないパックには、案内がない', () => {
    expect(nextMissions(learning(), catalogPacks, NONE, NO_SOLVED)).toEqual([]);
  });

  it('一覧に出ている課題は、題名だけを返す', () => {
    expect(nextMissions(learning(['test-pack']), catalogPacks, NONE, NO_SOLVED)).toEqual([{ id: 'test-pack', title: testPack.manifest.title, settingsToShow: [] }]);
    expect(nextMissions(learning(['test-advanced']), catalogPacks, { ...NONE, showAdvanced: true }, NO_SOLVED)).toEqual([
      { id: 'test-advanced', title: advancedPack.manifest.title, settingsToShow: [] },
    ]);
  });

  it('一覧に出ていない課題は、出すために有効にする設定の名前を添える', () => {
    const missions = nextMissions(learning(['test-advanced', 'test-beta', 'test-advanced-beta']), catalogPacks, NONE, NO_SOLVED);
    expect(missions.map((mission) => [mission.id, mission.settingsToShow])).toEqual([
      ['test-advanced', [SHOW_ADVANCED_LABEL]],
      ['test-beta', [SHOW_BETA_LABEL]],
      ['test-advanced-beta', [SHOW_BETA_LABEL, SHOW_ADVANCED_LABEL]],
    ]);
  });

  it('片方の設定を有効にしたあとは、残りの設定だけを添える', () => {
    const [mission] = nextMissions(learning(['test-advanced-beta']), catalogPacks, { ...NONE, showBeta: true }, NO_SOLVED);
    expect(mission?.settingsToShow).toEqual([SHOW_ADVANCED_LABEL]);
    expect(nextMissions(learning(['test-advanced-beta']), catalogPacks, ALL, NO_SOLVED)[0]?.settingsToShow).toEqual([]);
  });

  it('すでに解決した課題は出さず、残りは書いた順に返す', () => {
    const missions = nextMissions(learning(['test-beta', 'test-pack', 'test-advanced']), catalogPacks, ALL, new Set(['test-pack']));
    expect(missions.map((mission) => mission.id)).toEqual(['test-beta', 'test-advanced']);
    expect(nextMissions(learning(['test-pack']), catalogPacks, ALL, new Set(['test-pack']))).toEqual([]);
  });

  it('カタログにない ID は飛ばす', () => {
    expect(nextMissions(learning(['unknown', 'test-pack']), catalogPacks, ALL, NO_SOLVED).map((mission) => mission.id)).toEqual(['test-pack']);
  });
});

describe('解決した課題', () => {
  it('再現・防御・理解がそろった記録がある課題だけを数える', () => {
    const done = { achieved: true, at: '2026-10-12T01:00:00Z' };
    const solved = makeAttempt('solved', { missionId: 'a', badges: { reproduction: done, defense: done, understanding: done } });
    const partial = makeAttempt('partial', { missionId: 'b', badges: { reproduction: done, defense: done, understanding: { achieved: false } } });
    expect([...solvedMissionIds([solved, partial])]).toEqual(['a']);
    expect([...solvedMissionIds([])]).toEqual([]);
  });
});

describe('課題を一覧に出さない理由', () => {
  it.each([
    ['ベータ版でも応用でもない', 'stable', 'beginner', NONE, []],
    ['難易度のない練習', 'stable', undefined, NONE, []],
    ['ベータ版', 'beta', 'beginner', NONE, ['showBeta']],
    ['応用', 'stable', 'advanced', NONE, ['showAdvanced']],
    ['ベータ版で応用', 'beta', 'advanced', NONE, ['showBeta', 'showAdvanced']],
    ['ベータ版で応用（ベータ版だけ有効）', 'beta', 'advanced', { showBeta: true, showAdvanced: false }, ['showAdvanced']],
    ['ベータ版で応用（両方有効）', 'beta', 'advanced', ALL, []],
  ] as const)('%s', (_, release, difficulty, filter, expected) => {
    expect(hiddenBy({ release, difficulty }, filter)).toEqual(expected);
  });
});
