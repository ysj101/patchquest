const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function isVersion(value: string): boolean {
  return SEMVER.test(value);
}

/** range は 'x.y.z'（完全一致）か '^x.y.z'（同じメジャー版で x.y.z 以上） */
export function isVersionRange(range: string): boolean {
  return isVersion(range.startsWith('^') ? range.slice(1) : range);
}

function parseVersion(version: string): [number, number, number] {
  const [major, minor, patch, ...rest] = version.split('.').map(Number);
  if (major === undefined || minor === undefined || patch === undefined || rest.length > 0) throw new Error(`x.y.z 形式ではありません: ${version}`);
  return [major, minor, patch];
}

export function satisfies(version: string, range: string): boolean {
  if (!isVersion(version) || !isVersionRange(range)) return false;
  if (!range.startsWith('^')) return version === range;
  const [major, minor, patch] = parseVersion(version);
  const [rMajor, rMinor, rPatch] = parseVersion(range.slice(1));
  if (major !== rMajor) return false;
  return minor > rMinor || (minor === rMinor && patch >= rPatch);
}
