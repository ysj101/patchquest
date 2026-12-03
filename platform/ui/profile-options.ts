// カタログから、XP・実績・習熟度の計算に使う課題の一覧（ID と脆弱性の分類）を作る
import { catalog } from '@catalog';
import type { ProfileOptions } from '../progress/profile';
import { visiblePacks } from './mission-entries';

const missionPacks = catalog.packs.filter((pack) => pack.manifest.kind === 'mission');

export const profileOptions: ProfileOptions = {
  // 実績「全課題」は、設定によらず全員に見える課題だけで数える（ベータ版や応用を隠している人が解除できなくならないように）
  missionIds: visiblePacks({ showBeta: false, showAdvanced: false }).filter((pack) => pack.manifest.kind === 'mission').map((pack) => pack.manifest.id),
  categories: Object.fromEntries(missionPacks.flatMap((pack) => (pack.manifest.vulnerability ? [[pack.manifest.id, pack.manifest.vulnerability.category]] : []))),
};
