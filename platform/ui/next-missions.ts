// 解決した課題の振り返りに出す、進み先の課題の案内を決める（純粋な関数）。課題を自動では出さず、出し方を伝えるだけにする
import type { AttemptRecord, MissionPack } from '../contract';
import { allBadgesAchieved } from '../progress/stages';
import type { MissionFilter } from './effect-settings';
import { SHOW_ADVANCED_LABEL, SHOW_BETA_LABEL } from './labels';
import { hiddenBy } from './mission-visibility';

const SETTING_LABEL: Record<keyof MissionFilter, string> = { showBeta: SHOW_BETA_LABEL, showAdvanced: SHOW_ADVANCED_LABEL };

export interface NextMission {
  id: string;
  title: string;
  /** 一覧に出すために有効にする設定の名前。すでに一覧に出ているときは空 */
  settingsToShow: string[];
}

/** 進み先のうち、まだ解決していない課題。パックの記述の順に並べる。カタログにない ID は検証が止めるので、ここでは飛ばす */
export function nextMissions(pack: MissionPack, catalogPacks: readonly MissionPack[], filter: MissionFilter, solvedIds: ReadonlySet<string>): NextMission[] {
  return (pack.manifest.nextMissionIds ?? [])
    .filter((id) => !solvedIds.has(id))
    .flatMap((id) => catalogPacks.filter((candidate) => candidate.manifest.id === id))
    .map(({ manifest }) => ({ id: manifest.id, title: manifest.title, settingsToShow: hiddenBy(manifest, filter).map((key) => SETTING_LABEL[key]) }));
}

/** 再現・防御・理解がそろった記録がある課題 ID */
export const solvedMissionIds = (records: readonly AttemptRecord[]): Set<string> => new Set(records.filter(allBadgesAchieved).map((record) => record.missionId));
