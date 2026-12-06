// ステージの表示を差分更新し（見た目は色、読み上げは文字で状態を示す）、新しく到達した項目だけを演出・通知する。
import type { AttemptRecord } from '../contract';
import { fill, h, renderGuard } from './dom';
import { sealStates, stageStates } from '../progress/stages';

const STATE_LABELS = { done: '済', current: 'いま', todo: 'これから' };

export class StageProgress {
  private readonly list = h('ol', { class: 'stages', 'aria-label': 'ステージ' });
  private readonly instruction = h('p', { class: 'stage-instruction' });
  readonly element = h('section', { class: 'stage-progress' }, this.list, this.instruction);
  private guard = renderGuard();
  private previous: ReturnType<typeof stageStates> | null = null;

  constructor(private readonly announce: (message: string) => void) {}

  /** 再開時も初回描画として扱い、保存済みの到達を演出しない。 */
  reset(): void {
    this.guard = renderGuard();
    this.previous = null;
  }

  /** now は、いまのステージでやること。進行の一覧の下に出す */
  update(attempt: AttemptRecord, defenseCurrent: boolean, now: string): void {
    const key = [...Object.values(attempt.milestones), ...Object.values(sealStates(attempt, defenseCurrent)), defenseCurrent, now]
      .map((value) => String(value)).join('|');
    if (!this.guard.changed(key)) return;
    const states = stageStates(attempt, defenseCurrent);
    fill(this.instruction, states.some((stage) => stage.current) ? `今やること：${now}` : '演習は完了しました。');
    const arrived = states.flatMap((stage, index) => stage.state === 'done' && this.previous?.[index]?.state === 'todo' ? [index] : []);
    fill(this.list, ...states.map((stage, index) => {
      const pending = stage.current ? 'current' : 'todo';
      const visualState = stage.state === 'done' ? 'done' : pending;
      const label = stage.id === 'verified' ? 'テストと振り返り' : stage.label;
      const status = h('span', { class: visualState === 'todo' ? 'visually-hidden' : 'stage-status' }, STATE_LABELS[visualState]);
      const arrow = index === 0 ? null : h('span', { class: 'stage-arrow', 'aria-hidden': true }, '→');
      return h('li', {
        'data-state': visualState,
        'aria-current': stage.current ? 'step' : undefined,
        class: arrived.includes(index) ? 'stage-arrived' : undefined,
      }, arrow, h('span', {}, label), status);
    }));
    if (arrived.length) {
      this.announce(states.flatMap((stage, index) => arrived.includes(index) ? [`ステージ ${index + 1}「${stage.label}」に到達しました`] : []).join('。'));
    }
    this.previous = states;
  }
}
