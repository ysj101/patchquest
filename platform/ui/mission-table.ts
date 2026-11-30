// 課題の表（spec §9, §10）。練習課題を先頭に、課題を難易度順（同じ難易度ではカタログの順）に並べ、
// 各行に脆弱性名・題名・難易度・進捗（記録どおりの達成印）・目安・開始を置く。開始のボタンは達成印から決める（3 つとも未＝始める、途中＝続きから／最初から、3 つとも済＝もう一度解く）。順番は見せ方だけで、どの課題もロックしない
import { DIFFICULTIES, type AttemptRecord, type MissionPack, type VulnerabilityDef } from '../contract';
import { allBadgesAchieved, progressOf, recordedSeals } from '../progress/stages';
import { seals } from './components';
import { h } from './dom';
import { BETA_LABEL, DIFFICULTY_LABEL } from './labels';
import type { MasterySummary } from '../progress/mastery';
import { masteryLine } from './mastery';
import { infoPopover } from './info-popover';
import { vulnerabilityTerms } from './vulnerability-terms';

export interface MissionEntry {
  pack: MissionPack;
  /** この課題の直近の記録 */
  latest?: AttemptRecord;
  /** 直近の記録の教材の版が、いまの教材と同じか。違う記録からは続きを始められない */
  resumable: boolean;
  /** 再現・防御・理解がそろった記録があるか。完了した行の習熟度に使う */
  completed: boolean;
}

export interface MissionActions {
  start(packId: string): void;
  resume(record: AttemptRecord): void;
}

/** 完了済みの記録があるか。防御の現在性や対策の取り消しでは変わらない */
export const hasCompleted = (records: readonly AttemptRecord[]): boolean => records.some(allBadgesAchieved);

/** 難易度のない課題（練習）は先頭。同じ難易度の中では元の並び（カタログの順）を保つ */
const difficultyRank = (entry: MissionEntry): number => {
  const { difficulty } = entry.pack.manifest;
  return difficulty === undefined ? -1 : DIFFICULTIES.indexOf(difficulty);
};

/** 表の並び：練習 → 入門 → 基本 → 応用。同じ難易度ではカタログの順 */
function tableOrder(entries: MissionEntry[]): MissionEntry[] {
  return [...entries].sort((first, second) => difficultyRank(first) - difficultyRank(second));
}

/** 次に進むおすすめ。表の順で、まだ完了していない最初の課題 */
export const nextEntry = (entries: MissionEntry[]): MissionEntry | undefined => tableOrder(entries).find((entry) => !entry.completed);

/**
 * 行の見出し。脆弱性の通称と題名を「IDOR - 非公開メモを守る」の 1 行にし、概要・「一言でいうと」・正式名・分類・CWE は ⓘ の説明に畳む。練習課題は題名だけ。
 * ベータ版の課題には、題名の後に「ベータ版」の札を付ける（読み上げでも行の名前に入るよう、見出しの中に置く）
 */
function heading(entry: MissionEntry, titleId: string, mastery: MasterySummary): HTMLElement {
  const { manifest } = entry.pack;
  const { vulnerability } = manifest;
  const name = vulnerability ? [h('strong', { class: 'vulnerability-name' }, vulnerability.name), h('span', { class: 'mission-title-separator' }, ' - ')] : [];
  const title = h('span', { class: 'mission-title' }, manifest.title);
  const beta = manifest.release === 'beta' ? h('span', { class: 'beta-label' }, BETA_LABEL) : null;
  return h('div', { class: 'mission-heading' }, h('h3', { id: titleId }, ...name, title, beta), infoFor(entry, mastery));
}

/** ⓘ の説明のうち、脆弱性の「一言でいうと」 */
const plainOf = (vulnerability: VulnerabilityDef): HTMLElement[] => [h('p', { class: 'eyebrow' }, '一言でいうと'), h('p', {}, vulnerability.plain)];

/** ⓘ の説明のうち、脆弱性の用語 */
const termsOf = (vulnerability: VulnerabilityDef): HTMLElement[] => [h('p', { class: 'eyebrow' }, '用語'), vulnerabilityTerms(vulnerability, 'inline')];

/**
 * ⓘ の説明。初めての人の順に、課題の概要 → 一言でいうと → できるようになること → 用語。行は名前だけで読めるようにし、概要もここに畳む。
 * 練習課題は脆弱性を扱わないので、概要とできるようになることだけ。習熟度は完了した課題にだけ添える
 */
function infoFor(entry: MissionEntry, mastery: MasterySummary): HTMLElement {
  const { manifest } = entry.pack;
  const { vulnerability } = manifest;
  return infoPopover(
    `${vulnerability?.name ?? manifest.title} の説明`,
    h('p', { class: 'eyebrow' }, '課題の概要'),
    h('p', { class: 'mission-summary' }, manifest.summary),
    ...(vulnerability ? plainOf(vulnerability) : []),
    h('p', { class: 'eyebrow' }, 'この課題でできるようになること'),
    h('ul', { class: 'objectives' }, ...manifest.learningObjectives.map((objective) => h('li', {}, objective))),
    ...(vulnerability ? termsOf(vulnerability) : []),
    entry.completed && vulnerability ? masteryLine(mastery[vulnerability.category]) : null,
  );
}

/** 続きから始める記録。途中（達成印が 1 つか 2 つ）で、教材の版が記録と同じときだけある */
export const resumeTarget = (entry: MissionEntry): AttemptRecord | undefined => (entry.resumable && progressOf(entry.latest) === 'doing' ? entry.latest : undefined);

/** 開始のボタン。3 つとも未なら「この課題を始める」、3 つとも済なら「もう一度解く」、途中なら「続きから始める」（続けられる記録のときだけ）と「最初から始める」 */
function buttons(entry: MissionEntry, actions: MissionActions): HTMLElement[] {
  const start = (label: string, quiet = false) => h('button', { type: 'button', class: quiet ? 'button button-quiet' : 'button', on: { click: () => actions.start(entry.pack.manifest.id) } }, label);
  const progress = progressOf(entry.latest);
  if (progress === 'todo') return [start('この課題を始める')];
  if (progress === 'done') return [start('もう一度解く')];
  const target = resumeTarget(entry);
  if (!target) return [start('最初から始める')];
  return [h('button', { type: 'button', class: 'button', on: { click: () => actions.resume(target) } }, '続きから始める'), start('最初から始める', true)];
}

/** 難易度の札。練習課題は難易度の代わりに「練習」 */
function difficultyLabel(entry: MissionEntry): HTMLElement {
  const { difficulty } = entry.pack.manifest;
  return h('span', { class: 'difficulty-label', 'data-difficulty': difficulty ?? 'tutorial' }, difficulty ? DIFFICULTY_LABEL[difficulty] : '練習');
}

function row(entry: MissionEntry, actions: MissionActions, mastery: MasterySummary): HTMLElement {
  const { manifest } = entry.pack;
  const titleId = `mission-${manifest.id}`;
  return h(
    'li',
    { class: 'mission-row', 'data-mission': manifest.id },
    h(
      'article',
      { class: 'mission-card', 'aria-labelledby': titleId },
      h('div', { class: 'mission-main' }, heading(entry, titleId, mastery)),
      h('p', { class: 'mission-difficulty' }, difficultyLabel(entry)),
      // 進捗は達成印だけで示す。未着手の行にも「未」の印を出し、どの行も同じ形にする
      h('div', { class: 'mission-progress' }, seals(recordedSeals(entry.latest), 'small')),
      h('p', { class: 'meta mission-time' }, `目安 ${manifest.estimatedMinutes} 分`),
      h('div', { class: 'actions mission-actions' }, ...buttons(entry, actions)),
    ),
  );
}

/** 表の見出し行。読み上げでは各行の中の文字で足りるので、見た目だけの行として置く */
const tableHead = () => h('div', { class: 'mission-table-head', 'aria-hidden': true }, ...['課題', '難易度', '進捗', '目安', ''].map((text) => h('span', {}, text)));

/** 課題の表。mastery は分類ごとの習熟度で、完了した課題の ⓘ の説明にその分類の 1 行を添える */
export function missionTable(entries: MissionEntry[], actions: MissionActions, mastery: MasterySummary): HTMLElement | null {
  if (entries.length === 0) return null;
  return h(
    'section',
    { class: 'mission-section', 'aria-labelledby': 'table-title' },
    h('h2', { id: 'table-title' }, '課題の一覧'),
    h('div', { class: 'mission-table' }, tableHead(), h('ol', { class: 'mission-rows', 'aria-label': '課題の一覧' }, ...tableOrder(entries).map((entry) => row(entry, actions, mastery)))),
  );
}
