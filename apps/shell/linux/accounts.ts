// 初期データの利用者とグループを、演習用の機械（本物の Linux）に作るコマンドの並びを決める
import { quote } from './script';

export interface AccountRow {
  name: string;
  uid: number;
  home: string;
}

export interface MembershipRow {
  account: string;
  grp: string;
}

/**
 * 利用者を先に作り、グループはそのあとに作る。
 * 番号を指定しない addgroup は空いている先頭の番号を取り、adduser -u は同じ番号のグループがあると失敗するため
 */
export function accountCommands(accounts: readonly AccountRow[], memberships: readonly MembershipRow[]): string[] {
  const names = new Set(accounts.map((account) => account.name));
  // 利用者と同じ名前のグループは、利用者を作るときにできる
  const groups = [...new Set(memberships.map((membership) => membership.grp))].filter((group) => !names.has(group));
  return [
    ...accounts.map((account) => `adduser -D -u ${account.uid} -h ${quote(account.home)} ${quote(account.name)}`),
    ...groups.map((group) => `addgroup ${quote(group)}`),
    ...memberships.filter((membership) => membership.grp !== membership.account).map((membership) => `addgroup ${quote(membership.account)} ${quote(membership.grp)}`),
  ];
}
