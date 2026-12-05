// 学習UIの組み立て。課題一覧・記録・開始前チェック・演習画面を切り替え、進行（Orchestrator）と保存（ProgressStore）をつなぐ
import { catalog } from '@catalog';
import { ANONYMOUS, errorMessage, isInExercise, type ActorKey, type AppRequest, type AttemptRecord, type Exchange } from '../contract';
import { DEFAULT_EVALUATOR_LIMITS, Evaluator } from '../evaluator/evaluator';
import { Orchestrator, type ExerciseSnapshot } from '../orchestrator/orchestrator';
import { profileFromAttempts } from '../progress/profile';
import { profileOptions } from './profile-options';
import { ProgressStore } from '../progress/store';
import { BrowserRuntimeAdapter } from '../../runtimes/browser/adapter';
import { browserEffects } from './browser-effects';
import { onMissionFilterChange } from './effect-settings';
import { openSettings as openSettingsDialog } from './effect-settings-panel';
import { confirmDialog } from './components';
import { AddressBar } from './address';
import { announce, fill, h } from './dom';
import { DebriefPanel, HintsPanel } from './debrief';
import { actorLabel, ExerciseView } from './exercise';
import { describersFor } from './investigation';
import { GuidePanel } from './guide';
import { missionList } from './mission-list';
import { missionEntries, visiblePacks } from './mission-entries';
import { resumeTarget } from './mission-table';
import { recordsPage } from './records';
import { siteNav } from './site-nav';
import { progressActions } from './progress-actions';
import { PreflightView } from './preflight';
import { RepairPanel } from './repair';
import { RequestSender } from './request-sender';
import type { Route } from './route';
import { updateNotifier } from './update-notice';
import { ResultEffects } from './result-effects';
import { verificationEffect } from './result-effect-model';
import { serialLatest } from './serial';
import { nextScreen, type Screen } from './screen';

export async function startApp(root: HTMLElement): Promise<void> {
  const effectWarning = h('p', { class: 'banner banner-warn', role: 'status' });
  const effects = browserEffects(document.documentElement, effectWarning);
  const openSettings = () => openSettingsDialog(effects, progress);
  const missionFilter = () => effects.effectSettings();
  const store = await ProgressStore.open(profileOptions);
  const live = h('div', { class: 'visually-hidden', role: 'status', 'aria-live': 'polite' });
  const say = (message: string) => announce(live, message);
  const resultEffects = new ResultEffects(effects, say);
  const listView = h('section', { class: 'list-view' }), recordsView = h('section', { class: 'records-view' }), main = h('main', { id: 'main' });
  const nav = siteNav((page) => void (page === 'list' ? showList() : showRecords()));

  let orchestrator: Orchestrator;
  /** 練習用パックの操作ガイド。演習が始まるたびにそのパックのガイドで始め直し、課題一覧へ戻っても表示し続ける */
  const guide = new GuidePanel({ announce: say, finish: () => void showList() });
  const preflightView = new PreflightView({ retry: () => void orchestrator.retryPreflight().then(enterIfReady), back: () => void showList() });
  /** プレビューと調査パネルで、いま操作している利用者 */
  let viewer: ActorKey = ANONYMOUS;
  const hints = new HintsPanel({ openHint: (level) => orchestrator.openHint(level), viewSolution: () => orchestrator.viewSolution() });
  const repair = new RepairPanel({ apply: applyDefense, verify, reset: resetToInitial }, hints.place('repair-hints-title', 'repair'));
  const debrief = new DebriefPanel({
    answer: (answers) => {
      const correct = orchestrator.answerTransfer(answers);
      say(correct ? '「理解」達成です' : 'まだ正解していない問題があります');
    },
    nextMissionsContext: () => ({ filter: missionFilter(), records: others }),
  });
  const exerciseView = new ExerciseView(
    {
      back: () => void showList(),
      openSettings,
      briefed: () => {
        orchestrator.markBriefed();
        guide.reach('briefed');
      },
      switchUser: (actor) => {
        guide.reach('user-switched');
        // 描画開始前に閲覧者を確定する。送信後の描き直しは、この時点の閲覧者で行う
        viewer = actor;
        void showViewer(actor);
      },
      reloadView: () => void showViewer(viewer),
      send: (request) => send(request),
    },
    {
      tabs: [
        { id: 'repair', label: '対策', panel: repair.element },
        { id: 'debrief', label: '振り返り', panel: debrief.element },
      ],
      investigationFooter: hints.place('investigation-hints-title'),
      callout: resultEffects.element,
    },
    say,
  );
  const onStaleBuild = updateNotifier(() => location.reload());
  const exercise = new BrowserRuntimeAdapter({
    container: exerciseView.previewSlot,
    onStaleBuild,
    onExchange: (exchange) => void observe(exchange),
  });
  orchestrator = new Orchestrator({
    apps: catalog.apps,
    packs: catalog.packs,
    evaluator: new Evaluator(() => new BrowserRuntimeAdapter({ onStaleBuild }), DEFAULT_EVALUATOR_LIMITS, describersFor(catalog.apps)),
    exercise,
  });

  const address = new AddressBar((route) => void openRoute(route));
  fill(
    root,
    h('a', { href: '#main', class: 'skip-link' }, '本文へ移動'),
    h(
      'header',
      { class: 'site-header' },
      // どの画面からでも課題一覧へ戻す。一覧のときは描き直さない。検証中も「課題一覧へ戻る」と同じ showList を使う
      h('button', {
        type: 'button', class: 'brand', 'aria-label': 'PatchQuest（課題一覧へ戻る）',
        on: { click: () => { if (screen !== 'list') void showList(); } },
      }, h('img', { class: 'brand-mark', src: './assets/brand/mark.svg', alt: '' }), 'PatchQuest'),
      nav.element,
    ),
    effectWarning,
    main,
    live,
  );
  fill(main, guide.element, listView, recordsView, preflightView.element, exerciseView.element);

  let screen: Screen = 'list', others: AttemptRecord[] = [], briefingAttemptId: string | null = null;
  function show(next: Screen): void {
    screen = nextScreen(screen, next);
    const snapshot = orchestrator.snapshot;
    if (snapshot && next === 'preflight') preflightView.update(snapshot);
    if (snapshot && next === 'exercise') updateExercise(snapshot);
    listView.hidden = next !== 'list';
    recordsView.hidden = next !== 'records';
    nav.select(next === 'list' || next === 'records' ? next : null);
    preflightView.element.hidden = next !== 'preflight';
    exerciseView.element.hidden = next !== 'exercise';
    guide.refresh();
    if (next === 'preflight') preflightView.focus();
    if (next === 'exercise') exerciseView.focus();
  }

  // 状態が変わるたびに画面を更新し、まとまった変更ごとに保存する
  let saveScheduled = false, saved = Promise.resolve();
  orchestrator.subscribe((snapshot: ExerciseSnapshot) => {
    const { attempt } = snapshot;
    if (screen === 'preflight') preflightView.update(snapshot);
    if (screen === 'exercise') updateExercise(snapshot);
    guide.sync(snapshot);
    if (!attempt.fixtureHash || saveScheduled) return;
    saveScheduled = true;
    queueMicrotask(() => {
      saveScheduled = false;
      const record = structuredClone(attempt);
      // 保存先の失敗理由は withBackend が unavailableReason に残す。次の保存と一覧表示は止めない。
      saved = saved.then(() => store.save(record)).catch(() => undefined);
    });
  });

  /** 演習を止め、保存を待ってから、保存済みの記録と演習をまたぐ記録を読む（一覧と記録ページの共通の下準備） */
  async function loadRecords() {
    await exercise.stop();
    await saved;
    const records = await store.list();
    return { records, profile: await store.profile(records) };
  }

  /** notice は、URL を開けなかった理由。一覧の先頭に出す */
  async function showList(message?: string, notice?: string): Promise<void> {
    const { records, profile } = await loadRecords();
    fill(
      listView,
      notice ? h('p', { class: 'banner banner-error', role: 'alert' }, notice) : null,
      missionList(missionEntries(records, missionFilter()), {
        openSettings,
        start: (packId) => void begin(packId),
        resume: (record) => void begin(record.missionId, record),
      }, { mastery: profile.mastery, storageWarning: store.unavailableReason }),
    );
    address.show({ page: 'list' }, !!notice);
    settle(listView, 'list', message);
  }

  /** 描き直した一覧・記録ページへ切り替え、知らせる文があれば読み上げて、見出しへフォーカスを移す */
  function settle(view: HTMLElement, next: Screen, message?: string): void {
    show(next);
    if (message) say(message);
    // 設定を開いたまま描き直すときは、見出しへフォーカスを移さない
    if (!document.querySelector('dialog[open]')) view.querySelector<HTMLElement>('h1')?.focus();
  }

  async function showRecords(message?: string): Promise<void> {
    const { profile } = await loadRecords();
    fill(recordsView, recordsPage(profile, visiblePacks(missionFilter()), store.unavailableReason, openSettings));
    address.show({ page: 'records' });
    settle(recordsView, 'records', message);
  }

  /** URL が指す画面を開く。課題は、途中で続きから始められる記録があれば続きから、なければ最初から始める。開けない URL は、理由を添えて課題一覧を出す */
  async function openRoute(route: Route | null): Promise<void> {
    if (route?.page === 'list') return showList();
    if (route?.page === 'records') return showRecords();
    const records = await saved.then(() => store.list());
    const entry = missionEntries(records, missionFilter()).find(({ pack }) => pack.manifest.id === route?.missionId);
    if (!route || !entry) return showList(undefined, route ? `URL の課題「${route.missionId}」は見つかりませんでした。課題一覧から選んでください。` : 'この URL は開けませんでした。課題一覧から選んでください。');
    return begin(route.missionId, resumeTarget(entry));
  }

  async function begin(packId: string, resume?: AttemptRecord): Promise<void> {
    others = [];
    // start は最初の await より前に新しい演習の状態を公開するので、先に呼んでから画面を切り替える（前の演習の点検結果を残さない）
    const started = orchestrator.start(packId, { resume });
    address.show({ page: 'mission', missionId: packId });
    show('preflight');
    say('準備を始めました');
    const [records, snapshot] = await Promise.all([saved.then(() => store.list()), started]);
    // 点検の間に別の演習が始まっていたら、その演習の begin に任せる（古い演習の記録で上書きしない）
    if (orchestrator.snapshot !== snapshot) return;
    others = records.filter((record) => record.attemptId !== snapshot.attempt.attemptId);
    briefingAttemptId = resume ? null : snapshot.attempt.attemptId;
    await enterIfReady(snapshot);
  }

  /** 開始前チェックに合格していれば、ボタンを待たずに演習画面へ進む。点検の間に一覧へ戻ったり別の演習を始めたりしていたら進まない */
  async function enterIfReady(snapshot: ExerciseSnapshot): Promise<void> {
    if (screen !== 'preflight' || orchestrator.snapshot?.attempt.attemptId !== snapshot.attempt.attemptId) return;
    if (isInExercise(snapshot.attempt.state)) await beginExercise();
    else say('準備で問題が見つかりました');
  }

  function updateExercise(snapshot: ExerciseSnapshot): void {
    exerciseView.update(snapshot);
    const profile = profileFromAttempts([...others, snapshot.attempt], profileOptions);
    exerciseView.achievements.update(profile.achievements);
    resultEffects.update(snapshot);
    repair.update(snapshot);
    hints.update(snapshot);
    debrief.update(snapshot);
  }

  async function applyDefense(defenseId: string | null): Promise<void> {
    // 同じ対策の再適用や、脆弱な状態での取り消しでは演習の状態が変わらないので、ここで消す
    resultEffects.clear();
    await orchestrator.applyDefense(defenseId);
    // 開いている画面は、切り替える前の実装で描いたもの。画面側の対策がすぐ効くよう、今の閲覧者で最初の画面を描き直す
    await renderView({ actor: viewer, fresh: true });
    say(defenseId ? '対策を使いました。テストで確かめましょう' : '対策を外しました');
  }

  async function verify(): Promise<void> {
    say('テストを始めました');
    const report = await orchestrator.verify();
    const effect = verificationEffect(report, orchestrator.snapshot?.attempt.state === 'Passed');
    if (effect) resultEffects.show(effect);
    repair.focusResults();
    if (!report) say('システムのエラーでテストできませんでした（不合格には数えません）');
    else if (!effect) say('システムのエラーで判定できませんでした（不合格には数えません）');
  }

  async function resetToInitial(): Promise<void> {
    const ok = await confirmDialog({
      title: '最初の状態に戻しますか？',
      body: '使った対策を外し、データも最初の状態に戻します。「再現・防御・理解」のスタンプと観測ログは残ります。',
      confirm: '最初の状態に戻す',
      danger: true,
    });
    if (!ok) return;
    resultEffects.clear();
    await orchestrator.resetToInitial();
    guide.reach('reset');
    sessions.clear();
    await showViewer(viewer, { fresh: true });
    say('最初の状態に戻しました');
  }

  // 初期表示の自動要求と、その後の利用者操作は同じ実行 ID を使うので、読み込み中かどうかで区別する。
  const openingViews = new Set<string>();
  const currentApp = () => catalog.apps.find((a) => a.descriptor.id === orchestrator.snapshot?.attempt.appId);

  /** 観測したやり取りを進行（再現の判定・修正の記録）と観測ログへ渡す。画面の表示だけのやり取りは事象があるときだけ記録する */
  async function observe(exchange: Exchange): Promise<void> {
    const reproduced = await orchestrator.onExchange(exchange, { initialView: openingViews.has(exchange.runId) });
    if (exchange.kind === 'request' || exchange.events.length > 0) exerciseView.investigation.record(exchange, actorLabel(exchange.actor));
    if (reproduced) resultEffects.show({ kind: 'reproduced', detail: '「再現」達成です。報告と同じトラブルを、自分の手で起こせました。' });
  }

  // 初期表示と利用者切り替えが同時に走ると描画要求がフレームへ逆順に届き、古い画面が後から上書きしうる。直列化して要求順に描画する。
  // 同じ閲覧者の描き直しが実行中なら合流して 1 回にし、送った直後に「開き直す」を押しても画面が二度戻らないようにする。
  // fresh は状態を変えた直後（開始・初期化）の描き直しで、実行中の古い描画で代用できないので合流しない
  type ViewRequest = { actor: ActorKey; fresh?: boolean };
  const renderView = serialLatest(
    async ({ actor }: ViewRequest): Promise<boolean> => {
      const app = currentApp();
      if (!app) return false;
      viewer = actor;
      exerciseView.setViewer(actor);
      const runId = orchestrator.newRunId();
      openingViews.add(runId);
      try {
        await exercise.showView(actor, app.descriptor.entryRoute, runId);
        return true;
      } catch (e) {
        say(`画面を表示できませんでした：${errorMessage(e)}`);
        return false;
      } finally {
        openingViews.delete(runId);
      }
    },
    ({ actor, fresh }) => (fresh ? null : actor),
  );
  /** 閲覧者を切り替えて最初の画面を描き、描けたら読み上げる。送信後の描き直し（send）は閲覧者が変わらないので読み上げない。
   * 読み上げると、送信で届いた XP や到達の通知を上書きしてしまう */
  async function showViewer(actor: ActorKey, options: { fresh?: boolean } = {}): Promise<void> {
    const shown = await renderView({ actor, ...options });
    if (shown) say(`${actorLabel(actor)} として表示しています`);
  }

  async function beginExercise(): Promise<void> {
    const snapshot = orchestrator.snapshot;
    const app = currentApp();
    if (!snapshot || !app) return;
    viewer = app.descriptor.users[0] ?? ANONYMOUS;
    sessions.clear();
    // 続きから始めると attemptId・configHash・検証結果が前回と同じなので、前回のコールアウトは明示的に消す
    resultEffects.clear();
    const showBriefing = snapshot.attempt.attemptId === briefingAttemptId;
    exerciseView.setup(snapshot, app, viewer, showBriefing);
    repair.setup(snapshot, app);
    if (!showBriefing) orchestrator.markBriefed();
    show('exercise');
    // 既定で飛ばすときは 2 つの出来事をまとめて知らせ、読み上げを 1 回にする
    if (!showBriefing) guide.reach('started', 'briefed');
    else guide.reach('started');
    await showViewer(viewer, { fresh: true });
  }

  /** 利用者ごとのセッション。演習を始めるたびに発行し直す */
  const sessions = new RequestSender(exercise);

  /** 現在の利用者として、ブラウザ内の呼び出しを送る。基盤エラーは理由を返し、不合格には数えない。
   * 送り終わったら、実行環境のエラーで送れなかったときも含めて、今の閲覧者で最初の画面を描き直す。
   * 達成印やコールアウトは描き直しが終わってから出す。印が付いた時点で画面は落ち着いていて、直後の操作が描き直しで消えない */
  async function send(request: AppRequest): Promise<string | null> {
    const runId = orchestrator.newRunId();
    const actor = viewer;
    const outcome = await sessions.invoke(actor, request, runId).finally(() => renderView({ actor: viewer }));
    if ('failure' in outcome) return outcome.failure;
    await observe(outcome.exchange);
    guide.reach('request-sent');
    return null;
  }

  // 進捗を読み込む・削除すると記録が変わるので、演習の途中でも演習を止めて課題一覧へ戻す（消えた記録の演習を続けさせない）
  const refresh = (message?: string) => screen === 'records' ? showRecords(message) : showList(message);
  const progress = progressActions({ store, view: document.body, guide, refresh, announce: say });

  // 設定でベータ版・応用の表示を切り替えたら、開いている一覧・記録ページをすぐ描き直す。演習の途中では止めず、次に一覧へ戻ったときに反映する
  onMissionFilterChange(effects, () => (screen === 'list' || screen === 'records' ? void refresh() : debrief.refresh()));

  await openRoute(address.read());
}
