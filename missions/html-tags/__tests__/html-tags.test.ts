// 短い課題「書いた文字が、タグとして読まれる」（Issue #321）の固有のテスト。
// Node では画面を描画しないため、描画関数の切り替えと再現の判定をここで確かめる。出荷前検証（全 seed・対策の期待）は共通の検証が確かめる
import { describe, expect, it } from 'vitest';
import { htmlTagsPack } from '..';
import { RENDER_COMMENT } from '../../../apps/memo/hook-points';
import type { CommentSlot } from '../../../apps/memo/hooks';
import type { Exchange } from '../../../platform/contract';
import { detectReproduction } from '../../../platform/evaluator/evaluator';
import { ATTRIBUTE_SENTENCE, BOLD_SENTENCE, PLAIN_COMMENT, STRIKE_SENTENCE, UNCLOSED_SENTENCE } from '../tests';

const { manifest } = htmlTagsPack;

/** 代入された値を、そのまま持つだけの場所（実際の HTML の解釈は、ブラウザの E2E で確かめる） */
function slot(): CommentSlot & { html: string; text: string } {
  const state = { html: '', text: '' };
  return {
    get html() {
      return state.html;
    },
    get text() {
      return state.text;
    },
    set innerHTML(value: string) {
      state.html = value;
    },
    get innerHTML() {
      return state.html;
    },
    set textContent(value: string) {
      state.text = value;
    },
    get textContent() {
      return state.text;
    },
  };
}

const render = (id: string) => RENDER_COMMENT.run(htmlTagsPack.implementations[id]);

describe('コメント描画の実装', () => {
  it('注入する実装は、コメントを HTML として代入する', () => {
    const el = slot();
    render('html-tags/render-html')(el, { body: BOLD_SENTENCE });
    expect(el.html).toBe(BOLD_SENTENCE);
  });

  it('<b> と </b> だけを消す実装は、<span> と <s> のタグを残す', () => {
    const run = (body: string) => {
      const el = slot();
      render('html-tags/strip-bold')(el, { body });
      return el.html;
    };
    expect(run(BOLD_SENTENCE)).toBe('明日の会議は10時からです');
    expect(run(UNCLOSED_SENTENCE)).toBe('至急：13時までに返信してください');
    expect(run(ATTRIBUTE_SENTENCE)).toBe(ATTRIBUTE_SENTENCE);
    expect(run(STRIKE_SENTENCE)).toBe(STRIKE_SENTENCE);
  });

  it('<…> に見える部分を全部消す実装は、書いた <s> や <100> の文字も消す', () => {
    const run = (body: string) => {
      const el = slot();
      render('html-tags/strip-angle-brackets')(el, { body });
      return el.html;
    };
    expect(run(STRIKE_SENTENCE)).toBe('会議室はA棟B棟に変わりました');
    expect(run(PLAIN_COMMENT)).toBe('価格は  円 & "税込"');
  });
});

describe('パックの形', () => {
  it('ベータ版・入門・5 分の短い課題で、スクリプトの実行を扱うテスト以外は、この課題のテストだけを攻撃阻止にする', () => {
    expect(manifest.release).toBe('beta');
    expect(manifest.difficulty).toBe('beginner');
    expect(manifest.estimatedMinutes).toBe(5);
    expect(manifest.tests.target).toEqual(['comment.no-script', 'html-tags.written-as-typed']);
  });

  it('投稿の選択肢は、スクリプトを含まない 4 文だけで、記録した文と同じ', () => {
    const [action] = manifest.actions;
    const values = action?.fields[0]?.options?.map((option) => option.value) ?? [];
    expect(values).toEqual([BOLD_SENTENCE, UNCLOSED_SENTENCE, ATTRIBUTE_SENTENCE, STRIKE_SENTENCE]);
    expect(values.join('')).not.toMatch(/script|onerror|pqMarker/i);
  });
});

describe('再現の判定', () => {
  const rendered = (html: string): Exchange => ({
    runId: 'r1',
    actor: 'alice',
    kind: 'render',
    route: '/pages/1',
    events: [{ type: 'comment.rendered', data: { text: 'x', html } }],
  });

  it('ブラウザが組み立てた HTML にタグが入っていれば、だれが開いても再現とみなす', () => {
    expect(detectReproduction(rendered('<b>10時</b>'), manifest.probes, {})).toBe('tag-read-as-html');
  });

  it('タグが入っていない表示や、投稿だけのリクエストは再現にしない', () => {
    expect(detectReproduction(rendered('価格は &lt;100&gt; 円'), manifest.probes, {})).toBeNull();
    const posted: Exchange = {
      runId: 'r1',
      actor: 'bob',
      kind: 'request',
      request: { method: 'POST', path: '/api/pages/1/comments', body: { body: BOLD_SENTENCE } },
      response: { status: 201, body: { comment: { body: BOLD_SENTENCE } } },
      events: [],
    };
    expect(detectReproduction(posted, manifest.probes, {})).toBeNull();
  });
});
