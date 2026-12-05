// 課題パックの検証。演習の開始前（事前検証）とテストで実行し、作者の記述ミスを開始前に止める
import {
  APPROACH_CARD_LIMITS,
  HINT_LIMITS,
  DEFENSE_EXPECTATIONS,
  DIFF_LANGUAGES,
  FIELD_INPUTS,
  GUIDE_ANCHORS,
  GUIDE_MILESTONES,
  MANIFEST_SCHEMA_VERSION,
  PACK_KINDS,
  DIFFICULTIES,
  RELEASE_STAGES,
  VULNERABILITY_CATEGORIES,
  type MissionPack,
} from './manifest';
import { ANONYMOUS, CAPABILITIES, HTTP_METHODS, type AppDescriptor, type ImplementationRegistry } from './runtime';
import { STEP_KINDS, TEST_CATEGORIES } from './scenario';
import { Checker, isObj, type Obj } from './checker';
import { isIssuedImplementation } from './hook';
import { isVersion, isVersionRange, satisfies } from './version';
import { splitCommandSlots, splitInlineCode } from './inline-code';

export interface ValidationContext {
  /** 対応する教材アプリ。与えるとフック・機能・利用者・版の整合も確かめる */
  app?: AppDescriptor;
  /** アプリ共通のテスト ID。tests.target が参照できる */
  appTestIds?: readonly string[];
  /** アプリの基準実装など、パック外で登録済みの実装 */
  sharedImplementations?: ImplementationRegistry;
  /** カタログにある課題 ID。与えると、nextMissionIds の ID がカタログにあるかも確かめる */
  missionIds?: readonly string[];
}

const PACK_ID = /^[a-z][a-z0-9-]*$/;
export function validatePack(pack: MissionPack, ctx: ValidationContext = {}): string[] {
  const c = new Checker();
  const m = c.obj('manifest', pack.manifest);
  const { app } = ctx;

  if (m.schemaVersion !== MANIFEST_SCHEMA_VERSION) c.fail('schemaVersion', `${MANIFEST_SCHEMA_VERSION} が必要です`);
  if (!PACK_ID.test(c.text('id', m.id))) c.fail('id', '小文字・数字・ハイフンで、英字から始めてください');
  if (!isVersion(c.text('version', m.version))) c.fail('version', 'x.y.z 形式が必要です');
  c.oneOf('kind', m.kind, PACK_KINDS);
  c.oneOf('release', m.release, RELEASE_STAGES);
  c.text('title', m.title);
  c.text('summary', m.summary);
  checkInlineCode(c, 'solution', limitedText(c, 'solution', m.solution, HINT_LIMITS.solution));
  c.texts('learningObjectives', m.learningObjectives, true);
  if (typeof m.estimatedMinutes !== 'number' || !(m.estimatedMinutes > 0)) c.fail('estimatedMinutes', '正の数が必要です');
  if (m.kind === 'mission' && m.vulnerability === undefined) c.fail('vulnerability', 'kind が mission のパックでは必須です');
  if (m.vulnerability !== undefined) checkVulnerability(c, m.vulnerability);
  if (m.kind === 'mission' && m.difficulty === undefined) c.fail('difficulty', 'kind が mission のパックでは必須です');
  if (m.difficulty !== undefined) c.oneOf('difficulty', m.difficulty, DIFFICULTIES);

  const story = c.obj('story', m.story);
  c.text('story.incident', story.incident);
  c.text('story.goal', story.goal);
  c.texts('story.protectedAssets', story.protectedAssets, true);
  c.texts('story.normalUse', story.normalUse, true);
  if (story.requester !== undefined) checkRequester(c, story.requester);
  if (story.workedExample !== undefined) checkWorkedExample(c, story.workedExample);

  const compat = c.obj('appCompatibility', m.appCompatibility);
  c.text('appCompatibility.appId', compat.appId);
  if (!isVersionRange(c.text('appCompatibility.versions', compat.versions))) c.fail('appCompatibility.versions', "'x.y.z' か '^x.y.z' が必要です");
  if (app && compat.appId !== app.id) c.fail('appCompatibility.appId', `アプリ「${app.id}」に対応していません`);
  if (app && typeof compat.versions === 'string' && !satisfies(app.version, compat.versions)) {
    c.fail('appCompatibility.versions', `アプリの版 ${app.version} が範囲外です`);
  }

  const runtime = c.obj('runtime', m.runtime);
  c.oneOf('runtime.adapter', runtime.adapter, ['browser']);
  const capabilities = c.list('runtime.capabilities', runtime.capabilities);
  capabilities.forEach((cap, i) => c.oneOf(`runtime.capabilities[${i}]`, cap, CAPABILITIES));

  const features = c.texts('prerequisites.features', c.obj('prerequisites', m.prerequisites).features);
  if (app) features.forEach((f, i) => !app.features.includes(f) && c.fail(`prerequisites.features[${i}]`, `アプリに機能「${f}」がありません`));
  c.texts('conflicts', m.conflicts);
  if (m.nextMissionIds !== undefined) checkNextMissionIds(c, m.id, m.nextMissionIds, ctx.missionIds);

  // 交換するフック
  const hookContracts = new Map<unknown, unknown>();
  const hooks = c.records('hooks', m.hooks, true, (h, at) => {
    if (typeof h.contract !== 'number' || !Number.isInteger(h.contract) || h.contract < 1) c.fail(`${at}.contract`, '1 以上の整数が必要です');
    hookContracts.set(h.id, h.contract);
    const declared = app?.hooks.find((d) => d.id === h.id);
    if (app && !declared) c.fail(`${at}.id`, `アプリにフック「${String(h.id)}」がありません`);
    if (declared && declared.contract !== h.contract) c.fail(`${at}.contract`, `アプリのフック契約は ${declared.contract} です`);
    if (declared?.realm === 'view' && !capabilities.includes('dom-preview')) {
      c.fail(`${at}.id`, '画面（view）のフックを交換するには runtime.capabilities に dom-preview が必要です');
    }
  });

  // 実装の登録簿はカタログ全体で 1 つなので、課題 ID で名前空間を分け、他の課題やアプリの実装と重ならないようにする
  for (const [id, entry] of Object.entries(c.obj('implementations', pack.implementations))) {
    if (!id.startsWith(`${String(m.id)}/`)) c.fail(`implementations.${id}`, `実装 ID は「${String(m.id)}/」で始めてください`);
    if (!isIssuedImplementation(entry)) c.fail(`implementations.${id}`, 'フックの札の implement で作ってください');
  }
  const implementations = { ...ctx.sharedImplementations, ...pack.implementations };
  const checkChanges = (path: string, v: unknown, nonEmpty = true) =>
    c.list(path, v, nonEmpty).forEach((raw, i) => {
      const change = c.obj(`${path}[${i}]`, raw);
      c.ref(`${path}[${i}].hook`, change.hook, hooks, 'フック');
      const impl = implementations[c.text(`${path}[${i}].implementation`, change.implementation)];
      if (!impl) c.fail(`${path}[${i}].implementation`, `実装「${String(change.implementation)}」が登録されていません`);
      else if (impl.hook !== change.hook) c.fail(`${path}[${i}].implementation`, `実装はフック「${impl.hook}」用です`);
    });

  const actors = app ? new Set([...app.users, ANONYMOUS]) : null;
  const checkActor = (path: string, value: unknown) => {
    const actor = c.text(path, value);
    if (actors && !actors.has(actor)) c.fail(path, `未定義の利用者「${actor}」です`);
  };
  const checkRequest = (path: string, value: unknown) => {
    const req = c.obj(path, value);
    c.oneOf(`${path}.method`, req.method, HTTP_METHODS);
    c.text(`${path}.path`, req.path);
  };
  const checkSteps = (path: string, v: unknown) =>
    c.list(path, v, true).forEach((raw, i) => {
      const step = c.obj(`${path}[${i}]`, raw);
      c.oneOf(`${path}[${i}].kind`, step.kind, STEP_KINDS);
      checkActor(`${path}[${i}].as`, step.as);
      if (step.kind === 'request') {
        checkRequest(`${path}[${i}].request`, step.request);
      } else {
        c.text(`${path}[${i}].view.route`, c.obj(`${path}[${i}].view`, step.view).route);
      }
    });

  const probes = c.records('probes', m.probes, true, (p, at) => {
    c.text(`${at}.title`, p.title);
    checkSteps(`${at}.steps`, p.steps);
    c.obj(`${at}.detect`, p.detect);
  });

  const recipes = c.records('mutationRecipes', m.mutationRecipes, true, (r, at) => {
    if (!isVersion(c.text(`${at}.version`, r.version))) c.fail(`${at}.version`, 'x.y.z 形式が必要です');
    const applies = c.obj(`${at}.appliesTo`, r.appliesTo);
    if (applies.appId !== compat.appId) c.fail(`${at}.appliesTo.appId`, 'appCompatibility.appId と一致しません');
    const versions = c.text(`${at}.appliesTo.versions`, applies.versions);
    if (!isVersionRange(versions)) c.fail(`${at}.appliesTo.versions`, "'x.y.z' か '^x.y.z' が必要です");
    else if (app && !satisfies(app.version, versions)) c.fail(`${at}.appliesTo.versions`, `アプリの版 ${app.version} が範囲外です`);
    c.list(`${at}.appliesTo.hooks`, applies.hooks, true).forEach((raw, i) => {
      const h = c.obj(`${at}.appliesTo.hooks[${i}]`, raw);
      if (!hookContracts.has(h.id) || hookContracts.get(h.id) !== h.contract) c.fail(`${at}.appliesTo.hooks[${i}]`, 'hooks の宣言と一致しません');
    });
    checkChanges(`${at}.apply`, r.apply);
    c.list(`${at}.verify.probes`, c.obj(`${at}.verify`, r.verify).probes, true).forEach((id, i) =>
      c.ref(`${at}.verify.probes[${i}]`, id, probes, 'probe'),
    );
    c.oneOf(`${at}.revert`, r.revert, ['baseline']);
  });

  const fixtures = c.obj('fixtures', m.fixtures);
  c.text('fixtures.generator', fixtures.generator);
  c.records('fixtures.variants', fixtures.variants, true, (v, at) => {
    c.text(`${at}.label`, v.label);
    c.ref(`${at}.recipe`, v.recipe, recipes, 'レシピ');
  });

  c.records('actions', m.actions, false, (a, at) => {
    c.text(`${at}.label`, a.label);
    c.text(`${at}.description`, a.description);
    checkRequest(`${at}.request`, a.request);
    c.bool(`${at}.editable`, a.editable);
    c.records(`${at}.fields`, a.fields, false, (f, fat) => {
      c.text(`${fat}.label`, f.label);
      c.oneOf(`${fat}.input`, f.input, FIELD_INPUTS);
      if (f.input === 'select') c.list(`${fat}.options`, f.options, true);
    }, 'name');
  });

  if (m.approach !== undefined) checkApproach(c, 'approach', m.approach);
  if (m.repairGuide !== undefined) checkApproach(c, 'repairGuide', m.repairGuide);

  // 修正の方式。record（操作で直す）の課題は、学習画面に出す対策候補を持たず、解ける対策は出荷前検証で確かめる
  const isRecord = isObj(m.repair) && m.repair.kind === 'record';
  if (m.repair !== undefined) {
    const repair = c.obj('repair', m.repair);
    c.oneOf('repair.kind', repair.kind, ['record']);
    c.obj('repair.record', repair.record);
    c.text('repair.noun', repair.noun);
  }

  const expectations: unknown[] = [];
  c.records('defenses', m.defenses, !isRecord, (d, at) => {
    c.text(`${at}.label`, d.label);
    c.text(`${at}.description`, d.description);
    const replay = d.replay === undefined ? [] : c.list(`${at}.replay`, d.replay, true);
    checkChanges(`${at}.apply`, d.apply, replay.length === 0);
    replay.forEach((raw, i) => {
      const entry = c.obj(`${at}.replay[${i}]`, raw);
      checkActor(`${at}.replay[${i}].as`, entry.as);
      checkRequest(`${at}.replay[${i}].request`, entry.request);
    });
    const diff = c.obj(`${at}.referenceDiff`, d.referenceDiff);
    c.text(`${at}.referenceDiff.file`, diff.file);
    c.oneOf(`${at}.referenceDiff.language`, diff.language, DIFF_LANGUAGES);
    c.text(`${at}.referenceDiff.before`, diff.before);
    c.text(`${at}.referenceDiff.after`, diff.after);
    c.oneOf(`${at}.expected`, d.expected, DEFENSE_EXPECTATIONS);
    checkWhyItFails(c, at, d);
    expectations.push(d.expected);
  });
  if (!isRecord && !expectations.includes('secure')) c.fail('defenses', "expected が 'secure' の対策が1つ以上必要です");

  const tests = c.obj('tests', m.tests);
  const cases = c.records('tests.cases', tests.cases, false, (t, at) => {
    c.oneOf(`${at}.category`, t.category, TEST_CATEGORIES);
    c.text(`${at}.title`, t.title);
    checkSteps(`${at}.steps`, t.steps);
  });
  for (const id of cases) if (ctx.appTestIds?.includes(id)) c.fail('tests.cases', `テスト ID「${id}」はアプリ共通のテストと重複しています`);
  const knownTests = new Set([...cases, ...(ctx.appTestIds ?? [])]);
  c.texts('tests.target', tests.target, true).forEach((id, i) => {
    if (ctx.appTestIds || cases.has(id)) c.ref(`tests.target[${i}]`, id, knownTests, 'テスト');
  });

  const levels = c.list('hints', m.hints).map((raw, i) => {
    const h = c.obj(`hints[${i}]`, raw);
    checkInlineCode(c, `hints[${i}].text`, limitedText(c, `hints[${i}].text`, h.text, HINT_LIMITS.hint));
    return h.level;
  });
  if (levels.length !== 3 || ![1, 2, 3].every((l) => levels.includes(l))) c.fail('hints', 'level 1・2・3 を1件ずつ定義してください');

  c.records('transferCheck', m.transferCheck, true, (q, at) => {
    c.text(`${at}.situation`, q.situation);
    c.text(`${at}.prompt`, q.prompt);
    const choices = c.list(`${at}.choices`, q.choices);
    if (choices.length < 2) c.fail(`${at}.choices`, '2件以上必要です');
    c.records(`${at}.choices`, choices, false, (ch, cat) => {
      c.text(`${cat}.label`, ch.label);
      c.text(`${cat}.explanation`, ch.explanation);
      c.bool(`${cat}.correct`, ch.correct);
    });
    if (!choices.some((ch) => isObj(ch) && ch.correct === true)) c.fail(`${at}.choices`, '正解の選択肢が必要です');
  });

  const debrief = c.obj('debrief', m.debrief);
  c.text('debrief.cause', debrief.cause);
  c.text('debrief.defenseRationale', debrief.defenseRationale);
  c.texts('debrief.takeaways', debrief.takeaways, true);

  if (m.kind === 'tutorial' || m.guide !== undefined) {
    c.records('guide', m.guide, m.kind === 'tutorial', (g, at) => {
      c.text(`${at}.title`, g.title);
      c.text(`${at}.body`, g.body);
      c.oneOf(`${at}.anchor`, g.anchor, GUIDE_ANCHORS);
      c.oneOf(`${at}.until`, g.until, GUIDE_MILESTONES);
      if (g.praise !== undefined) c.text(`${at}.praise`, g.praise);
      if (g.retry !== undefined) {
        const retry = c.obj(`${at}.retry`, g.retry);
        c.oneOf(`${at}.retry.when`, retry.when, GUIDE_MILESTONES);
        c.text(`${at}.retry.text`, retry.text);
      }
    });
  }

  return c.errors;
}

function checkWhyItFails(checker: Checker, at: string, defense: Obj): void {
  const expected = defense.expected;
  if (expected === 'insufficient' || expected === 'breaks-normal') {
    checker.text(`${at}.whyItFails`, defense.whyItFails);
    return;
  }
  if (expected === 'secure' && defense.whyItFails !== undefined) {
    checker.fail(`${at}.whyItFails`, "expected が 'secure' の対策に whyItFails は書けません");
  }
}

function checkNextMissionIds(checker: Checker, ownId: unknown, value: unknown, missionIds: readonly string[] | undefined): void {
  const ids = checker.texts('nextMissionIds', value, true);
  ids.forEach((id, i) => {
    const at = `nextMissionIds[${i}]`;
    if (id === '') return;
    if (id === ownId) checker.fail(at, '自分自身は進み先にできません');
    else if (ids.indexOf(id) !== i) checker.fail(at, `「${id}」が重複しています`);
    else if (missionIds && !missionIds.includes(id)) checker.fail(at, `カタログにない課題「${id}」を参照しています`);
  });
}

function checkWorkedExample(checker: Checker, value: unknown): void {
  const example = checker.obj('story.workedExample', value);
  checker.text('story.workedExample.title', example.title);
  checker.texts('story.workedExample.steps', example.steps, true);
  checker.text('story.workedExample.takeaway', example.takeaway);
}

function checkRequester(checker: Checker, value: unknown): void {
  const requester = checker.obj('story.requester', value);
  checker.text('story.requester.name', requester.name);
  checker.text('story.requester.role', requester.role);
}

const CWE_ID = /^CWE-\d+$/;
function checkVulnerability(checker: Checker, value: unknown): void {
  const vulnerability = checker.obj('vulnerability', value);
  checker.text('vulnerability.name', vulnerability.name);
  checker.text('vulnerability.plain', vulnerability.plain);
  checker.text('vulnerability.fullName', vulnerability.fullName);
  if (!CWE_ID.test(checker.text('vulnerability.cwe', vulnerability.cwe))) checker.fail('vulnerability.cwe', "'CWE-数字' の形式が必要です");
  checker.oneOf('vulnerability.category', vulnerability.category, VULNERABILITY_CATEGORIES);
}

/** 調べ方・操作のしかた。カードが 1 枚以上あり、どのカードも上限に収まり、コードの囲みに書き誤りがないこと */
function checkApproach(checker: Checker, path: string, value: unknown): void {
  checker.list(`${path}.cards`, checker.obj(path, value).cards, true).forEach((raw, i) => {
    const at = `${path}.cards[${i}]`;
    const card = checker.obj(at, raw);
    const limited = (key: 'title' | 'observe' | 'note'): string => limitedText(checker, `${at}.${key}`, card[key], APPROACH_CARD_LIMITS[key]);
    limited('title');
    checkInlineCode(checker, `${at}.observe`, limited('observe'));
    if (card.note !== undefined) checkInlineCode(checker, `${at}.note`, limited('note'));
    if (card.commands === undefined) return;
    const commands = checker.texts(`${at}.commands`, card.commands, true);
    if (commands.length > APPROACH_CARD_LIMITS.commands) checker.fail(`${at}.commands`, `${APPROACH_CARD_LIMITS.commands} 件以内にしてください（カードを分ける）`);
    commands.forEach((command, index) => {
      if (splitCommandSlots(command) === null) checker.fail(`${at}.commands[${index}]`, '置き換える部分は〈…〉で囲み、閉じ忘れや空の〈〉がないようにしてください');
    });
  });
}

/** 空でなく、上限の文字数に収まる文 */
function limitedText(checker: Checker, path: string, value: unknown, max: number): string {
  const text = checker.text(path, value);
  if (text.length > max) checker.fail(path, `${max} 文字以内で書いてください（いまは ${text.length} 文字）`);
  return text;
}

/** `…` で囲んだコードの書き誤り（閉じていない・中身が空）を止める */
function checkInlineCode(checker: Checker, path: string, text: string): void {
  if (splitInlineCode(text) === null) checker.fail(path, 'コードは `…` で囲み、閉じ忘れや空の `` がないようにしてください');
}
