// 課題パックの定義（spec §11.1 MissionManifest）
import type { Capability, HookId, ImplementationId, ImplementationRegistry, ReplayEntry } from './runtime';
import type { ExchangeMatcher, ProbeDef, RequestTemplate, TestCase } from './scenario';

export const MANIFEST_SCHEMA_VERSION = 1;

/** 通常の課題か、プラットフォームの使い方を練習するオンボーディングか */
export const PACK_KINDS = ['mission', 'tutorial'] as const;
export type PackKind = (typeof PACK_KINDS)[number];

/**
 * 課題が扱う脆弱性の分類。一覧・マップ・習熟度はこの分類だけで組み立て、課題 ID で分岐しない（spec §11.3）。
 * authorization: 認可（誰のものかの照合） / output-encoding: 出力（文字として表示する） / data-access: データアクセス（値をバインドする）
 * misconfiguration: 設定（権限や公開範囲を必要な分だけに絞る） / authentication: 本人確認（だれからの要求かを確かめる） / input-validation: 入力チェック（細工した入力でも、確かめる処理が終わる）
 */
export const VULNERABILITY_CATEGORIES = ['authorization', 'output-encoding', 'data-access', 'misconfiguration', 'authentication', 'input-validation'] as const;
export type VulnerabilityCategory = (typeof VULNERABILITY_CATEGORIES)[number];

/** 課題が扱う脆弱性の種類。一覧のカードで題名より先に見せる */
export interface VulnerabilityDef {
  /** 短い通称。例: 'IDOR'、'保存型 XSS' */
  name: string;
  /** 用語を使わない「一言でいうと」の 1 文。例: 'メモの番号を変えるだけで、他人の非公開メモが読めてしまう問題' */
  plain: string;
  /** 正式な名前。例: '安全でない直接オブジェクト参照' */
  fullName: string;
  /** CWE の ID。例: 'CWE-639' */
  cwe: string;
  category: VulnerabilityCategory;
}

/** 課題の難易度。一覧はこの順（入門 → 基本 → 応用）に並べる。ロックには使わない（spec §9） */
export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/**
 * 課題の公開の段階。beta（ベータ版）の課題は、設定で「ベータ版の課題を表示する」を有効にした人にだけ一覧に出す。
 * 新しく作る課題は beta で登録し、開発者の指示があってから stable にする（AGENTS.md）
 */
export const RELEASE_STAGES = ['beta', 'stable'] as const;
export type ReleaseStage = (typeof RELEASE_STAGES)[number];

export interface MissionManifest {
  schemaVersion: typeof MANIFEST_SCHEMA_VERSION;
  /** 小文字・数字・ハイフン。例: 'idor' */
  id: string;
  /** 不変のパック版（x.y.z）。内容を変えたら必ず上げる */
  version: string;
  kind: PackKind;
  /** 公開の段階。beta は、設定で表示を有効にするまで一覧に出さない */
  release: ReleaseStage;
  title: string;
  summary: string;
  learningObjectives: string[];
  estimatedMinutes: number;
  /** 扱う脆弱性。kind が mission のパックでは必須。tutorial（操作の練習）では省略し、一覧に脆弱性名を出さない */
  vulnerability?: VulnerabilityDef;
  /** 難易度。kind が mission のパックでは必須。tutorial では省略し、一覧の先頭に置く */
  difficulty?: Difficulty;
  story: StoryDef;
  /** versions は 'x.y.z'（完全一致）か '^x.y.z'（同じメジャー版で x.y.z 以上） */
  appCompatibility: { appId: string; versions: string };
  runtime: { adapter: 'browser'; capabilities: Capability[] };
  /** 必要なアプリの機能。MVP では他の課題のクリアを要求しない */
  prerequisites: { features: string[] };
  /** 交換するフックと、前提とする契約の版 */
  hooks: HookRequirement[];
  /** 同時に有効にできないパック ID */
  conflicts: string[];
  /** 進み先の課題 ID（任意）。解決した人に、振り返りで題名を案内する。課題をロックせず、応用・ベータ版を自動では出さない */
  nextMissionIds?: string[];
  fixtures: { generator: string; variants: VariantDef[] };
  mutationRecipes: MutationRecipeDef[];
  actions: ActionDef[];
  /** 調査タブの先頭に常に出す調べ方（任意）。前提の知識が要る課題で、何から始めるかを示す */
  approach?: ApproachDef;
  /**
   * 対策タブの先頭に常に出す操作のしかた（任意）。直すのに使う道具の使い方（開き方・保存・やり直し方）だけを書き、
   * どこをどう直すかは書かない（ヒント 3 と solution に任せる）
   */
  repairGuide?: ApproachDef;
  defenses: DefenseDef[];
  probes: ProbeDef[];
  tests: {
    /** 脆弱な状態 V で失敗するはずのテスト（攻撃阻止）。アプリ共通のテスト ID も指定できる */
    target: string[];
    /** パック固有のテスト */
    cases: TestCase[];
  };
  hints: HintDef[];
  /** 解法。閲覧したことは記録に残る */
  solution: string;
  transferCheck: TransferQuestion[];
  debrief: DebriefDef;
  /** 操作ガイド。kind が tutorial のパックでは必須 */
  guide?: GuideStep[];
  /** 修正の方式。省略すると対策パネルで直す（既存の課題）。record はターミナルなどの操作で直す */
  repair?: RepairDef;
}

/**
 * 操作で直す課題の修正方式（spec §5.3）。プレイヤーの操作のうち record に合うやり取り（状態を変える操作）を
 * 修正の記録として残し、検証の前に初期データへ戻したあと順に再生する。合否は再生後の実測だけで決まる
 */
export interface RepairDef {
  kind: 'record';
  /** 修正の記録として残すやり取りの条件（例：状態を変えた POST /shell の応答） */
  record: ExchangeMatcher;
  /** 画面の「あなたが加えた変更」に出す、記録のまとまりの呼び名（例：'加えた変更'） */
  noun: string;
}

export interface StoryDef {
  /** 依頼人。導入で、問い合わせを名前・役割つきの吹き出しにする（任意。無ければキャラクターなしで表示） */
  requester?: { name: string; role: string };
  /** 脆弱性の仕組みだけを示す短い完成例（任意。無ければ調査タブに出さない） */
  workedExample?: WorkedExample;
  incident: string;
  goal: string;
  protectedAssets: string[];
  normalUse: string[];
}

/**
 * 仕組みを示す完成例（worked example）。初心者が攻撃を試す前に、何が起きるかを読んで理解するためのもの。
 * 対策の正解（コードや方針）は書かない。防御は学習者が対策パネルで考える
 */
export interface WorkedExample {
  title: string;
  /** 入力 → 処理 → 結果の順に、各 1〜2 文 */
  steps: string[];
  /** この例から分かること 1 文。対策には触れない */
  takeaway: string;
}

/**
 * 調べ方・操作のしかたのカード 1 枚。いま行うことを 1 つだけ書く（学習UIは、カードを 1 枚ずつ出す）。
 * observe と note の `…` で囲んだ部分は、等幅のコードとして表示する
 */
export interface ApproachCard {
  /** 何をするか。文にせず、短い見出しで書く */
  title: string;
  /**
   * 端末に打つコマンド。1 行ずつ、等幅のコードで出す。打つものがないカードでは省く。
   * 学習者が自分で調べた値に置き換える部分は、〈…〉で囲む（例：`sudo cat 〈ファイルのパス〉`）。囲みの記号は出さず、置き換える部分として目立たせる。
   * 置き換える部分のあるコマンドには、コピーするボタンを付けない（そのまま貼り付けても動かないため）
   */
  commands?: string[];
  /** 見るところ・考えること */
  observe: string;
  /** そのカードで初めて出てくる記号や道具の意味。要らなければ省く */
  note?: string;
}

/** カード 1 枚に書ける量の上限（title・observe・note は文字数、commands は件数）。超えると検証で止まる */
export const APPROACH_CARD_LIMITS = { title: 30, observe: 120, note: 100, commands: 3 } as const;

/**
 * 調べ方（approach）と操作のしかた（repairGuide）の形。手順と道具の使い方だけを書き、修正方針は書かない
 * （ヒント 3 と solution に任せる）。いつでも見られるので、見てもヒントの利用には数えない
 */
export interface ApproachDef {
  /** 行う順に並べたカード。1 枚以上 */
  cards: ApproachCard[];
}

export interface HookRequirement {
  id: HookId;
  contract: number;
}

/**
 * 演習の開始条件。recipe が脆弱性の種類を決め、データの違いは演習ごとの seed で決まる。
 * データだけが違う再挑戦を新しい脆弱性として表示しない（spec §5.4）
 */
export interface VariantDef {
  id: string;
  label: string;
  recipe: string;
}

export interface ImplementationChange {
  hook: HookId;
  implementation: ImplementationId;
}

/** 検証済みの脆弱な実装を指定フックへ注入する手順（spec §5.1, §11.2） */
export interface MutationRecipeDef {
  id: string;
  version: string;
  appliesTo: { appId: string; versions: string; hooks: HookRequirement[] };
  apply: ImplementationChange[];
  /** 注入後に成立しなければならない攻撃（probe の ID） */
  verify: { probes: string[] };
  /** 元に戻すときは apply したフックを基準実装へ戻す */
  revert: 'baseline';
}

export const FIELD_INPUTS = ['text', 'textarea', 'number', 'select'] as const;

export interface FieldDef {
  name: string;
  label: string;
  input: (typeof FIELD_INPUTS)[number];
  options?: { value: string; label: string }[];
  default?: string;
  help?: string;
}

/**
 * 操作パネルの定型操作。標準の入力・選択・リクエスト編集コンポーネントで表示する。
 * request の文字列中の {{field.名前}} は入力値、{{キー}} は fixture の値に置き換わる
 */
export interface ActionDef {
  id: string;
  label: string;
  description: string;
  request: RequestTemplate;
  fields: FieldDef[];
  /** method・path・body をプレイヤーが直接編集できるか */
  editable: boolean;
}

/** 閲覧専用の参考コード差分 */
export const DIFF_LANGUAGES = ['ts', 'sql', 'html'] as const;

export interface ReferenceDiff {
  file: string;
  language: (typeof DIFF_LANGUAGES)[number];
  before: string;
  after: string;
}

/** secure: 攻撃を防ぎ正常系も通る / insufficient: 攻撃が成立したまま / breaks-normal: 正常系が壊れる */
export const DEFENSE_EXPECTATIONS = ['secure', 'insufficient', 'breaks-normal'] as const;
export type DefenseExpectation = (typeof DEFENSE_EXPECTATIONS)[number];

interface DefenseFields {
  id: string;
  label: string;
  description: string;
  /** 切り替える実装。replay だけで直す対策では空にできる */
  apply: ImplementationChange[];
  /** 実装を切り替えたあと、各テストの前に再生するやり取り（操作で直す課題の対策の手順） */
  replay?: ReplayEntry[];
  referenceDiff: ReferenceDiff;
}

interface SecureDefense extends DefenseFields {
  /** パック出荷前検証で確かめる期待結果。演習の採点には使わない（spec §11.2） */
  expected: 'secure';
  whyItFails?: never;
}

interface WrongDefense extends DefenseFields {
  /** パック出荷前検証で確かめる期待結果。演習の採点には使わない（spec §11.2） */
  expected: Exclude<DefenseExpectation, 'secure'>;
  /** この対策の検証が不合格のとき、結論の下に出す一文。正しい対策の名前や手がかりは書かない */
  whyItFails: string;
}

export type DefenseDef = SecureDefense | WrongDefense;

/** 1: 着眼点、2: 調査方法、3: 修正方針（spec §9） */
export interface HintDef {
  level: 1 | 2 | 3;
  /** 開いたときに出す文。打つコマンドやファイルのパスは `…` で囲む（等幅で出る） */
  text: string;
}

/** ヒント 1 件（hint）と解法（solution）に書ける文字数の上限。超えると検証で止まる */
export const HINT_LIMITS = { hint: 120, solution: 160 } as const;

/** 演習と異なる利用者・データ・入力の状況で、原因と有効な対策を判断できるかを問う */
export interface TransferQuestion {
  id: string;
  situation: string;
  prompt: string;
  choices: { id: string; label: string; correct: boolean; explanation: string }[];
}

export interface DebriefDef {
  cause: string;
  defenseRationale: string;
  takeaways: string[];
}

/** 操作ガイドを表示する画面上の位置。コアUIはこのデータだけで表示を切り替える */
export const GUIDE_ANCHORS = [
  'mission-list',
  'preflight',
  'briefing',
  'story',
  'user-switcher',
  'app-preview',
  'actions',
  'request-editor',
  'investigation-log',
  'hints',
  'defense-panel',
  'verify',
  'results',
  'debrief',
  'reset',
  'progress-export',
] as const;
export type GuideAnchor = (typeof GUIDE_ANCHORS)[number];

/** ガイドの各ステップを完了とみなす出来事 */
export const GUIDE_MILESTONES = [
  'started',
  'briefed',
  'user-switched',
  'request-sent',
  'reproduced',
  'hint-opened',
  'defense-applied',
  'verify-failed',
  'verify-passed',
  'understood',
  'reset',
  'exported',
] as const;
export type GuideMilestone = (typeof GUIDE_MILESTONES)[number];

export interface GuideStep {
  id: string;
  title: string;
  /** 次にすることを 1〜2 文で */
  body: string;
  anchor: GuideAnchor;
  until: GuideMilestone;
  /** ステップを終えたときにかける短い言葉 */
  praise?: string;
  /** この出来事が起きたら、うまくいかなかったときの次の手を示す（例：検証で不合格だった） */
  retry?: { when: GuideMilestone; text: string };
}

/** カタログに登録する単位。実装は事前にバンドルした関数だけを持つ */
export interface MissionPack {
  manifest: MissionManifest;
  implementations: ImplementationRegistry;
}
