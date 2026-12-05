// 課題を一覧に出すかの規則。ベータ版は showBeta、応用は showAdvanced のときだけ出す
import type { MissionManifest } from '../contract';
import type { MissionFilter } from './effect-settings';

/** 課題が一覧に出ていない理由になっている設定。出ているなら空 */
export const hiddenBy = ({ release, difficulty }: Pick<MissionManifest, 'release' | 'difficulty'>, filter: MissionFilter): (keyof MissionFilter)[] => {
  const reasons: (keyof MissionFilter)[] = [];
  if (release === 'beta' && !filter.showBeta) reasons.push('showBeta');
  if (difficulty === 'advanced' && !filter.showAdvanced) reasons.push('showAdvanced');
  return reasons;
};
