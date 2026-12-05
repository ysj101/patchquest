// テスト用ビルド（--test）のカタログ。同梱分にテスト専用のアプリとパック（同梱パックが対象にしていない擬似シェルを含む）を加え、
// 各パックの開発用の検証データ（missions/<課題>/__tests__/verification.ts）の実装を登録する
import { shellApp } from '../../apps/shell';
import { catalog as bundled } from '../../catalog';
import { cspVerification } from '../../missions/csp/__tests__/verification';
import { errorLeakVerification } from '../../missions/error-leak/__tests__/verification';
import { filePermissionVerification } from '../../missions/file-permission/__tests__/verification';
import { htmlTagsVerification } from '../../missions/html-tags/__tests__/verification';
import { leftoverBackupVerification } from '../../missions/leftover-backup/__tests__/verification';
import { idorVerification } from '../../missions/idor/__tests__/verification';
import { leakedKeyVerification } from '../../missions/leaked-key/__tests__/verification';
import { massAssignmentVerification } from '../../missions/mass-assignment/__tests__/verification';
import { openRedirectVerification } from '../../missions/open-redirect/__tests__/verification';
import { postmessageOriginVerification } from '../../missions/postmessage-origin/__tests__/verification';
import { jwtSignatureVerification } from '../../missions/jwt-signature/__tests__/verification';
import { redosVerification } from '../../missions/redos/__tests__/verification';
import { sqlWhereVerification } from '../../missions/sql-where/__tests__/verification';
import { sudoMisconfigVerification } from '../../missions/sudo-misconfig/__tests__/verification';
import { unverifiedUpdateVerification } from '../../missions/unverified-update/__tests__/verification';
import { xxeVerification } from '../../missions/xxe/__tests__/verification';
import type { MissionPack } from '../../platform/contract';
import type { VerificationCandidate } from '../../platform/orchestrator/pack-verification';
import type { Catalog } from '../../runtimes/browser/app-module';
import { testApp } from './test-app';
import { advancedPack } from './advanced-pack';
import { betaPack } from './beta-pack';
import { brokenPack } from './broken-pack';
import { testPack } from './test-pack';
import { shellTestPack, shellTestVerification } from './shell-pack';
import type { PackVerificationData } from './verification-data';

/** 1 行に 1 つ書く */
const verifications: PackVerificationData[] = [
  idorVerification,
  errorLeakVerification,
  cspVerification,
  jwtSignatureVerification,
  sudoMisconfigVerification,
  unverifiedUpdateVerification,
  xxeVerification,
  leakedKeyVerification,
  postmessageOriginVerification,
  redosVerification,
  openRedirectVerification,
  massAssignmentVerification,
  filePermissionVerification,
  sqlWhereVerification,
  htmlTagsVerification,
  leftoverBackupVerification,
  shellTestVerification,
];

/** パックの出荷前検証だけで確かめる対策候補（誤った修正など） */
export const verificationCandidates = (packId: string): VerificationCandidate[] =>
  verifications.filter((data) => data.packId === packId).flatMap((data) => data.candidates);

/** パックの答えを示す語（調べ方・操作のしかたに出てはいけない語）。検証データがなければ undefined */
export const answerTerms = (packId: string): string[] | undefined => verifications.find((data) => data.packId === packId)?.answerTerms;

/** 実装の登録簿はカタログから作られるため、検証専用の実装は対応するパックの実装に加える */
const withVerification = (pack: MissionPack): MissionPack => {
  const extra = verifications.filter((data) => data.packId === pack.manifest.id).map((data) => data.implementations);
  return { ...pack, implementations: extra.reduce((all, more) => ({ ...all, ...more }), pack.implementations) };
};

export const catalog: Catalog = {
  apps: [...bundled.apps, shellApp, testApp],
  packs: [...bundled.packs.map(withVerification), testPack, shellTestPack, brokenPack, betaPack, advancedPack],
};
