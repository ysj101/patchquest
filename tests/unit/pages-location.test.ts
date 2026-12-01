// ページを返すアプリ（http-pages）の応答の Location の扱い（runtimes/browser/pages/location.ts）
import { describe, expect, it } from 'vitest';
import { classifyLocation, externalNotice, failureNotice } from '../../runtimes/browser/pages/location';

describe('Location の読み方', () => {
  it('/ で始まるアプリの中のパスは、クエリを含めて「中」とし、.. はサイトの最上位より上へ出さない', () => {
    expect(classifyLocation('/notices/3?from=mail')).toEqual({ kind: 'inside', path: '/notices/3?from=mail' });
    expect(classifyLocation('/../../index.html')).toEqual({ kind: 'inside', path: '/index.html' });
    expect(classifyLocation('notices/3#top')).toEqual({ kind: 'inside', path: '/notices/3' });
  });

  it('ブラウザが別のサイトとして読む値（https://…・//…・/\\…）は「外」にする', () => {
    expect(classifyLocation('https://evil.example/login')).toEqual({ kind: 'outside', url: 'https://evil.example/login' });
    expect(classifyLocation('//evil.example/login')).toEqual({ kind: 'outside', url: 'https://evil.example/login' });
    expect(classifyLocation('/\\evil.example/login')).toEqual({ kind: 'outside', url: 'https://evil.example/login' });
  });

  it('読めない値と、http・https 以外のアドレスは、どちらでもない（ブラウザが従わない）', () => {
    expect(classifyLocation('https://[')).toBeNull();
    expect(classifyLocation('javascript:alert(1)')).toBeNull();
    expect(classifyLocation('data:text/html,x')).toBeNull();
  });
});

describe('外へ移動するところだったときのページ', () => {
  it('行き先とアプリへ戻るリンクを、文字として入れる（タグとして働かない）', () => {
    const html = externalNotice('https://evil.example/?"><b>x</b>', '/assets/pages/t/"onmouseover="x');
    expect(html).toContain('<code>https://evil.example/?&quot;&gt;&lt;b&gt;x&lt;/b&gt;</code>');
    expect(html).toContain('href="/assets/pages/t/&quot;onmouseover=&quot;x"');
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<script');
  });
});

describe('応答をページとして開けなかったときのページ', () => {
  it('理由とアプリへ戻るリンクを、文字として入れる（タグとして働かない）', () => {
    const html = failureNotice('移動先 javascript:alert("<b>x</b>") は、アプリの中のパスでも、外のサイトのアドレスでもありません', '/assets/pages/t/"onmouseover="x');
    expect(html).toContain('<h1>教材アプリの応答を、ページとして開けませんでした</h1>');
    expect(html).toContain('<code>移動先 javascript:alert(&quot;&lt;b&gt;x&lt;/b&gt;&quot;) は、アプリの中のパスでも、外のサイトのアドレスでもありません</code>');
    expect(html).toContain('href="/assets/pages/t/&quot;onmouseover=&quot;x">教材アプリのトップへ戻る</a>');
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<script');
  });
});
