// 演習の進み具合を用意し、表示位置だけを本物の画面部品で確かめる。
import { memoApp } from '../../apps/memo';
import { onboardingPack } from '../../missions/onboarding';
import type { ExerciseSnapshot } from '../../platform/orchestrator/types';
import { h } from '../../platform/ui/dom';
import { EffectSettingsStore } from '../../platform/ui/effect-settings';
import { ExerciseView } from '../../platform/ui/exercise';
import { GuidePanel } from '../../platform/ui/guide';
import { RepairPanel } from '../../platform/ui/repair';
import { makeAttempt } from '../support/attempt';

const noop = () => {};
const disabled = (): Promise<never> => Promise.reject(new Error('ガイドの画面検査では演習を実行できません'));
const section = () => h('section', {});
const guide = new GuidePanel({ announce: noop, finish: noop });
const repair = new RepairPanel({ apply: disabled, verify: disabled, reset: disabled }, section());
const exercise = new ExerciseView(
  { openSettings: noop, briefed: noop, switchUser: noop, send: disabled },
  { repair: repair.element, debrief: section(), investigationFooter: section(), callout: section() },
  noop,
  new EffectSettingsStore(() => ({ getItem: () => null, setItem: noop })),
);

const attempt = makeAttempt('guide-focus', { state: 'Repairing', appliedDefense: 'validate-on-save' });
attempt.badges.reproduction.achieved = true;
const snapshot: ExerciseSnapshot = {
  attempt, pack: onboardingPack, refs: {}, implementations: {}, preflight: [], blocked: null,
  platformError: null, defenseCurrent: false, vulnerableVerification: null,
};

exercise.setup(snapshot, memoApp, memoApp.descriptor.users[0] ?? '', false);
exercise.update(snapshot);
repair.setup(snapshot, memoApp);
repair.update(snapshot);
exercise.previewSlot.append(h('iframe', { title: '表示用の見本' }));
exercise.element.hidden = false;
const main = document.querySelector('main');
if (!main) throw new Error('操作ガイドを置く場所がありません');
main.append(guide.element, exercise.element);
guide.sync(snapshot);
guide.reach('started', 'briefed');
guide.place(true);
document.body.dataset.ready = 'true';
