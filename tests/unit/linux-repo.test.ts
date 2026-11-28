// git のリポジトリとデプロイ用の鍵を持つ機械（apps/shell/linux/repo.ts）の、教材用の鍵・指紋・履歴の組み立てが食い違っていないことを確かめる。
// 機械の中での履歴と git の動きは linux-repo.machine.test.ts、鍵の取り出しと作り直しの通しは、課題パックの出荷前検証（pack-verification.machine.test.ts）が確かめる
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LEAKED_FINGERPRINT, LEAKED_PRIVATE_KEY, LEAKED_PUBLIC_KEY, ROTATED_PUBLIC_KEY, fastImportStream, rotatedKeyOnly } from '../../apps/shell/linux/repo';

/** 公開鍵の行（種類 本体 コメント）の本体を、バイト列にする */
const blob = (publicKey: string): Buffer => Buffer.from(publicKey.split(' ')[1] ?? '', 'base64');

describe('教材用の鍵', () => {
  it('指紋は、公開鍵の本体の SHA-256（ssh-keygen -lf が出す形）と同じ', () => {
    expect(LEAKED_FINGERPRINT).toBe(`SHA256:${createHash('sha256').update(blob(LEAKED_PUBLIC_KEY)).digest('base64').replaceAll('=', '')}`);
  });

  it('秘密の鍵のファイルには、相方の公開鍵が入っている（作り直した鍵のものは入っていない）', () => {
    const body = Buffer.from(LEAKED_PRIVATE_KEY.split('\n').slice(1, -1).join(''), 'base64');
    expect(body.includes(blob(LEAKED_PUBLIC_KEY))).toBe(true);
    expect(body.includes(blob(ROTATED_PUBLIC_KEY))).toBe(false);
  });

  it('基準の実装は、作り直した鍵だけを登録する', () => {
    expect(rotatedKeyOnly({ leaked: LEAKED_PUBLIC_KEY, rotated: ROTATED_PUBLIC_KEY })).toEqual([ROTATED_PUBLIC_KEY]);
  });
});

describe('履歴を git fast-import が読む形にする', () => {
  it('作者と日時を固定し、中身はバイト数を先に書き、消すファイルは D で書く', () => {
    const stream = fastImportStream(
      [
        { at: '2026-10-02T17:40:00+09:00', message: '足す', files: { 'run.sh': 'echo あ', 'key': 'K' } },
        { at: '2026-10-05T09:05:00+09:00', message: '消す', files: { key: null } },
      ],
      'ito <ito@example.test>',
    );
    expect(stream).toBe(
      [
        'commit refs/heads/main',
        'author ito <ito@example.test> 1790930400 +0900',
        'committer ito <ito@example.test> 1790930400 +0900',
        'data 7',
        '足す',
        'M 100755 inline run.sh',
        // 「echo あ」と改行で 9 バイト（あ は 3 バイト）
        'data 9',
        'echo あ',
        'M 100644 inline key',
        'data 2',
        'K',
        '',
        'commit refs/heads/main',
        'author ito <ito@example.test> 1791158700 +0900',
        'committer ito <ito@example.test> 1791158700 +0900',
        'data 7',
        '消す',
        'D key',
        '',
      ].join('\n'),
    );
  });
});
