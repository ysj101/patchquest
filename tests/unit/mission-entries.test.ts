// ベータ版・応用の課題を、それぞれ設定で表示を有効にしたときだけ一覧・URL・記録ページの対象にし、実績「全課題」には数えないことを確かめる。
// カタログはテスト用（tests/support/catalog.ts）で、テスト専用のベータ版は test-beta、応用は test-advanced
import { describe, expect, it } from 'vitest';
import type { MissionFilter } from '../../platform/ui/effect-settings';
import { missionEntries, visiblePacks } from '../../platform/ui/mission-entries';
import { profileOptions } from '../../platform/ui/profile-options';
import { makeAttempt } from '../support/attempt';

const NONE: MissionFilter = { showBeta: false, showAdvanced: false };
const ALL: MissionFilter = { showBeta: true, showAdvanced: true };
const ids = (filter: MissionFilter) => visiblePacks(filter).map((pack) => pack.manifest.id);

describe.each([
  { name: 'ベータ版', key: 'showBeta', hidden: 'test-beta', bundled: 'postmessage-origin' },
  { name: '応用', key: 'showAdvanced', hidden: 'test-advanced', bundled: 'sqli' },
] as const)('$name の課題の表示', ({ key, hidden, bundled }) => {
  const only: MissionFilter = { ...NONE, [key]: true };

  it('表示を有効にしていなければ、出さない', () => {
    expect(ids(NONE)).not.toContain(hidden);
    expect(ids(NONE)).not.toContain(bundled);
    expect(ids(NONE)).toContain('test-pack');
    expect(ids({ ...ALL, [key]: false })).not.toContain(hidden);
  });

  it('表示を有効にすると、同梱の順のまま出す', () => {
    expect(ids(only)).toContain(hidden);
    expect(ids(only)).toContain(bundled);
    expect(ids(only).filter((id) => ids(NONE).includes(id))).toEqual(ids(NONE));
  });

  it('一覧の行も同じ課題だけにし、隠した課題は記録があっても出さない', () => {
    const records = [makeAttempt('隠した課題の演習', { missionId: hidden })];
    expect(missionEntries(records, NONE).map((entry) => entry.pack.manifest.id)).toEqual(ids(NONE));
    const shown = missionEntries(records, only).find((entry) => entry.pack.manifest.id === hidden);
    expect(shown?.latest?.attemptId).toBe('隠した課題の演習');
  });

  it('実績「全課題」には数えず、習熟度の分類には含める', () => {
    expect(profileOptions.missionIds).not.toContain(hidden);
    expect(profileOptions.missionIds).not.toContain(bundled);
    expect(profileOptions.missionIds).toContain('test-pack');
    expect(profileOptions.categories[hidden]).toBe('authorization');
  });
});

it('ベータ版で応用の課題は、両方の表示を有効にしたときだけ出す', () => {
  const both = visiblePacks(ALL).filter((pack) => pack.manifest.release === 'beta' && pack.manifest.difficulty === 'advanced').map((pack) => pack.manifest.id);
  expect(both.length).toBeGreaterThan(0);
  for (const filter of [NONE, { ...NONE, showBeta: true }, { ...NONE, showAdvanced: true }]) expect(ids(filter).filter((id) => both.includes(id))).toEqual([]);
});
