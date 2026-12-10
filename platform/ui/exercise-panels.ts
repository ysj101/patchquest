// 演習の調査・対策・振り返り。開いている作業だけを出し、観測ログは調査と対策の末尾で共有する
import type { ExerciseSnapshot } from '../orchestrator/orchestrator';
import { REVEALABLE_ATTR, REVEAL_EVENT, SHOWN_EVENT } from './components';
import { h } from './dom';

type Phase = 'investigate' | 'repair' | 'debrief';
type Panels = Record<Phase, HTMLElement>;

const LABELS = { investigate: '調査', repair: '対策', debrief: '振り返り' } satisfies Record<Phase, string>;

const canReflect = ({ attempt, defenseCurrent }: ExerciseSnapshot): boolean => attempt.badges.defense.achieved && defenseCurrent;

function resumePhase(snapshot: ExerciseSnapshot): Phase {
  const { attempt } = snapshot;
  if (canReflect(snapshot)) return 'debrief';
  if (attempt.appliedDefense || attempt.repairLog.length > 0 || attempt.lastVerification || attempt.badges.reproduction.achieved) return 'repair';
  return 'investigate';
}

export class ExercisePanels {
  readonly element: HTMLElement;
  private readonly regions: Panels;
  private readonly headings: Panels;
  private readonly backToInvestigation = this.control('investigate', 'back-investigate', '調査へ戻る', '←');
  private readonly goToRepair = this.control('repair', 'next-repair', '対策へ進む', '→');
  private readonly goToDebrief = this.control('debrief', 'next-debrief', '振り返りへ進む', '→');
  private readonly backToRepair = this.control('repair', 'back-repair', '対策へ戻る', '←');
  readonly navigation = h('div', { class: 'work-navigation' },
    this.backToInvestigation, this.backToRepair, this.goToRepair, this.goToDebrief,
  );
  private phase: Phase = 'investigate';
  private reflectionReady = false;

  constructor(panels: Panels, private readonly log: HTMLElement) {
    this.headings = {
      investigate: this.heading('investigate'),
      repair: this.heading('repair'),
      debrief: this.heading('debrief'),
    };
    this.regions = {
      investigate: this.region('investigate', panels.investigate),
      repair: this.region('repair', panels.repair),
      debrief: this.region('debrief', panels.debrief),
    };
    this.element = h('div', {}, ...Object.values(this.regions));
    this.select('investigate');
  }

  start(snapshot: ExerciseSnapshot, showBriefing: boolean): void {
    this.reflectionReady = canReflect(snapshot);
    this.select(showBriefing ? 'investigate' : resumePhase(snapshot));
  }

  update(snapshot: ExerciseSnapshot): void {
    const ready = canReflect(snapshot);
    if (ready === this.reflectionReady) return;
    this.reflectionReady = ready;
    this.select(this.phase === 'debrief' && !ready ? 'repair' : this.phase);
  }

  private heading(phase: Phase): HTMLElement {
    return h('h2', { id: `work-${phase}`, class: 'work-heading', tabIndex: -1 }, LABELS[phase]);
  }

  private region(phase: Phase, panel: HTMLElement): HTMLElement {
    const heading = this.headings[phase];
    const region = h('section', { class: 'work-phase', 'aria-labelledby': heading.id },
      heading,
      panel,
    );
    region.addEventListener(REVEAL_EVENT, () => this.select(phase));
    return region;
  }

  private control(phase: Phase, id: string, label: string, arrow: '←' | '→'): HTMLButtonElement {
    return h('button', {
      id: `work-control-${id}`, type: 'button', class: 'button', title: label, on: { click: () => {
        this.select(phase);
        this.headings[phase].focus();
      } },
    }, h('span', { 'aria-hidden': 'true' }, arrow), ' ', label);
  }

  private select(phase: Phase): void {
    if (phase === 'debrief' && !this.reflectionReady) return;
    this.phase = phase;
    this.backToInvestigation.hidden = phase !== 'repair';
    this.backToRepair.hidden = phase !== 'debrief';
    this.goToRepair.hidden = phase !== 'investigate';
    this.goToDebrief.hidden = phase !== 'repair' || !this.reflectionReady;
    this.regions.investigate.setAttribute(REVEALABLE_ATTR, (phase === 'debrief' ? this.backToRepair : this.backToInvestigation).id);
    this.regions.repair.setAttribute(REVEALABLE_ATTR, (phase === 'debrief' ? this.backToRepair : this.goToRepair).id);
    if (this.reflectionReady) {
      this.regions.debrief.setAttribute(REVEALABLE_ATTR, (phase === 'investigate' ? this.goToRepair : this.goToDebrief).id);
    }
    else this.regions.debrief.removeAttribute(REVEALABLE_ATTR);
    for (const [name, region] of Object.entries(this.regions)) region.hidden = name !== phase;
    this.placeLog();
    this.regions[phase].dispatchEvent(new Event(SHOWN_EVENT, { bubbles: true }));
  }

  /** 観測ログは、開いている調査か対策の末尾に1つだけ置く。振り返りには出さない */
  private placeLog(): void {
    if (this.phase === 'debrief') {
      this.log.remove();
      return;
    }
    this.regions[this.phase].append(this.log);
  }
}
