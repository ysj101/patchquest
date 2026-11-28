// 同梱パックの出荷前検証を Node で確かめるテストの部品。機械を起動するパックとそれ以外で、テストのファイルを分けて使う
// （機械を起動するテストは *.machine.test.ts に置き、コミット時のフックから外す）
import { catalog } from '../../catalog';
import { usesMachine, type MissionPack } from '../../platform/contract';
import { compatibleApp } from '../../platform/orchestrator/orchestrator';
import { VERIFICATION_SEEDS, verifyPack, type PackCheck } from '../../platform/orchestrator/pack-verification';
import { verificationCandidates } from './catalog';
import { machineEvaluator, nodeEvaluator } from './engine-runtime';
import { forNode } from './request-only';

const onMachine = (pack: MissionPack): boolean => usesMachine(pack.manifest.runtime.capabilities);

export const VERIFICATION_TIMEOUT_MS = 600_000;

/** 同梱パックのうち、機械を起動するもの（machine: true）か、それ以外（false）を、describe.each に渡す形（ID とパック）で返す */
export const verificationPacks = ({ machine }: { machine: boolean }) =>
  catalog.packs.filter((pack) => onMachine(pack) === machine).map((pack) => [pack.manifest.id, pack] as const);

/**
 * 本物の Linux を動かすパック（linux-vm）は、1 つの seed の検証に数十秒かかる。Node では最初の seed だけを確かめ、
 * 残りの seed はブラウザの verify:packs で確かめる
 */
export const seedsFor = (pack: MissionPack): readonly number[] => (onMachine(pack) ? VERIFICATION_SEEDS.slice(0, 1) : VERIFICATION_SEEDS);

/** 1 つの seed で出荷前検証を行い、通らなかった確認を返す（基準は全件合格・レシピは対象のテストだけが失敗・対策は期待どおり、のどれかが崩れたもの） */
export async function failedChecks(bundled: MissionPack, seed: number): Promise<PackCheck[]> {
  const app = compatibleApp(catalog.apps, bundled);
  if (!app) throw new Error(`${bundled.manifest.id} に対応する教材アプリがない`);
  const node = forNode(app, bundled);
  const evaluator = onMachine(bundled) ? machineEvaluator() : nodeEvaluator();
  const result = await verifyPack(node.pack, node.app, evaluator, seed, verificationCandidates(bundled.manifest.id), { partial: true });
  await evaluator.dispose();
  return result.checks.filter((check) => !check.ok);
}
