// 手順データ（Step）を実行し、期待との差を判定する。テスト・probe・プレイヤー操作の判定で共通に使う
import type {
  ActorKey,
  AppRequest,
  AppResponse,
  Condition,
  EventExpectation,
  Exchange,
  ExchangeDescription,
  ExchangeMatcher,
  JsonPrimitive,
  JsonValue,
  Matcher,
  ObservedEvent,
  ReplayEntry,
  RequestTemplate,
  ResponseExpectation,
  SessionToken,
  Step,
  Template,
  ViewTarget,
} from '../contract';

/** テンプレートが参照できる値。fixture の refs と、capture で取り出した 'capture.名前' */
export type Scope = Record<string, JsonPrimitive>;

export class ScenarioError extends Error {
  override name = 'ScenarioError';
}

const PLACEHOLDER = /\{\{([^{}]+)\}\}/g;
const WHOLE_PLACEHOLDER = /^\{\{([^{}]+)\}\}$/;

function lookup(scope: Scope, key: string): JsonPrimitive {
  const k = key.trim();
  if (!(k in scope)) throw new ScenarioError(`未定義の値 {{${k}}} を参照しています`);
  return scope[k]!;
}

/** 文字列全体が 1 つの {{キー}} でも、文字列の位置には文字列を置く */
function expandText(template: Template, scope: Scope): string {
  const value = expand(template, scope);
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function expandCondition(condition: Condition, scope: Scope): Condition {
  if ('equals' in condition) return { equals: expand(condition.equals, scope) };
  if ('notEquals' in condition) return { notEquals: expand(condition.notEquals, scope) };
  if ('oneOf' in condition) return { oneOf: condition.oneOf.map((candidate) => expand(candidate, scope)) };
  if ('contains' in condition) return { contains: expandText(condition.contains, scope) };
  if ('notContains' in condition) return { notContains: expandText(condition.notContains, scope) };
  return condition;
}

const expandMatcher = (matcher: Matcher, scope: Scope): Matcher => ({ path: expandText(matcher.path, scope), is: expandCondition(matcher.is, scope) });

function expandExpectation(expectation: ResponseExpectation, scope: Scope): ResponseExpectation {
  const { body, headers } = expectation;
  return {
    ...expectation,
    ...(body && { body: body.map((matcher) => expandMatcher(matcher, scope)) }),
    ...(headers && { headers: headers.map((matcher) => expandMatcher(matcher, scope)) }),
  };
}

/** リクエストのテンプレート（パス・本文の {{キー}}）を展開する */
export function expandRequest(template: RequestTemplate, scope: Scope): AppRequest {
  const { method, path, body } = template;
  return { method, path: expandText(path, scope), ...(body !== undefined && { body: expand(body, scope) }) };
}

/** 文字列中の {{キー}} を置き換える。文字列全体が 1 つの {{キー}} なら値の型を保つ */
export function expand(value: JsonValue, scope: Scope): JsonValue {
  if (typeof value === 'string') {
    const whole = value.match(WHOLE_PLACEHOLDER);
    if (whole) return lookup(scope, whole[1]!);
    return value.replace(PLACEHOLDER, (_, key: string) => String(lookup(scope, key)));
  }
  if (Array.isArray(value)) return value.map((v) => expand(v, scope));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand(v, scope)]));
  return value;
}

/** path の値を集める。'' は全体、'*' は配列の全要素を指す */
export function select(root: JsonValue | undefined, path: string): { values: (JsonValue | undefined)[]; wildcard: boolean } {
  let values: (JsonValue | undefined)[] = [root];
  let wildcard = false;
  for (const segment of path === '' ? [] : path.split('.')) {
    if (segment === '*') {
      wildcard = true;
      values = values.flatMap((v) => (Array.isArray(v) ? v : []));
    } else {
      values = values.map((v) => {
        if (Array.isArray(v)) return /^\d+$/.test(segment) ? v[Number(segment)] : undefined;
        return v !== null && typeof v === 'object' ? v[segment] : undefined;
      });
    }
  }
  return { values, wildcard };
}

function deepEqual(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

const asText = (v: JsonValue | undefined) => (typeof v === 'string' ? v : JSON.stringify(v ?? null));
const lengthOf = (v: JsonValue | undefined) => (typeof v === 'string' ? [...v].length : Array.isArray(v) ? v.length : null);

export function satisfiesCondition(condition: Condition, value: JsonValue | undefined): boolean {
  if ('equals' in condition) return deepEqual(value, condition.equals);
  if ('notEquals' in condition) return !deepEqual(value, condition.notEquals);
  if ('oneOf' in condition) return condition.oneOf.some((c) => deepEqual(value, c));
  if ('contains' in condition) return asText(value).includes(condition.contains);
  if ('notContains' in condition) return !asText(value).includes(condition.notContains);
  if ('minLength' in condition) return (lengthOf(value) ?? -1) >= condition.minLength;
  if ('maxLength' in condition) return (lengthOf(value) ?? Infinity) <= condition.maxLength;
  return (value !== undefined) === condition.exists;
}

/** 条件を満たさなかったことを、調べた値の名前（subject）を主語にした 1 文で言う */
export function describeUnmet(subject: string, condition: Condition): string {
  if ('equals' in condition) return `${subject} が ${JSON.stringify(condition.equals)} ではない`;
  if ('notEquals' in condition) return `${subject} が ${JSON.stringify(condition.notEquals)} になっている`;
  if ('oneOf' in condition) return `${subject} が ${condition.oneOf.map((candidate) => JSON.stringify(candidate)).join(' か ')} のどれでもない`;
  if ('contains' in condition) return `${subject} に ${JSON.stringify(condition.contains)} が含まれていない`;
  if ('notContains' in condition) return `${subject} に ${JSON.stringify(condition.notContains)} が含まれている`;
  if ('minLength' in condition) return `${subject} の長さが ${condition.minLength} より短い`;
  if ('maxLength' in condition) return `${subject} の長さが ${condition.maxLength} より長い`;
  return condition.exists ? `${subject} がない` : `${subject} がある`;
}

const preview = (v: unknown) => {
  const text = JSON.stringify(v ?? null);
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
};

/** 条件を満たさない matcher ごとに、期待と実測を説明する文を返す */
function checkMatchers(root: JsonValue | undefined, matchers: Matcher[], scope: Scope): string[] {
  const failures: string[] = [];
  for (const m of matchers) {
    const condition = expandCondition(m.is, scope);
    const { values, wildcard } = select(root, m.path);
    const ok = wildcard ? values.every((v) => satisfiesCondition(condition, v)) : satisfiesCondition(condition, values[0]);
    if (!ok) failures.push(`${describeUnmet(m.path || '全体', condition)}（実際は ${preview(wildcard ? values : values[0])}）`);
  }
  return failures;
}

export function checkResponse(response: AppResponse, expectation: ResponseExpectation, scope: Scope): string[] {
  const failures: string[] = [];
  if (expectation.status !== undefined) {
    const allowed = Array.isArray(expectation.status) ? expectation.status : [expectation.status];
    if (!allowed.includes(response.status)) failures.push(`status が ${allowed.join(' か ')} ではない（実際は ${response.status}）`);
  }
  const headers = checkMatchers(response.headers ?? {}, expectation.headers ?? [], scope).map((failure) => `応答ヘッダ ${failure}`);
  return [...failures, ...checkMatchers(response.body, expectation.body ?? [], scope), ...headers];
}

/** eventName は、出来事の種類を学習者に見える名前にする。名前がない種類は、種類をそのまま示す */
export function checkEvents(events: ObservedEvent[], expectations: EventExpectation[], scope: Scope, eventName: StepDescriber['eventName'] = () => null): string[] {
  const failures: string[] = [];
  for (const exp of expectations) {
    const name = eventName(exp.type) ?? exp.type;
    const found = events.some((e) => e.type === exp.type && checkMatchers(e.data, exp.where ?? [], scope).length === 0);
    if ((exp.presence ?? 'present') === 'present' && !found) failures.push(`起きるはずの出来事（${name}）が起きていない`);
    if (exp.presence === 'absent' && found) failures.push(`起きてはいけない出来事（${name}）が起きた`);
  }
  return failures;
}

export interface ScenarioInvoker {
  /** 信頼された演習ハーネスとしてセッションを発行する。未ログインは null */
  session(actor: ActorKey): Promise<SessionToken | null>;
  request(session: SessionToken | null, request: AppRequest): Promise<{ response: AppResponse; events: ObservedEvent[] }>;
  render(session: SessionToken | null, view: ViewTarget): Promise<{ events: ObservedEvent[] }>;
}

export interface ScenarioResult {
  passed: boolean;
  /** 判定した手順の期待 */
  expected: string;
  /** 実測。不合格なら期待との差 */
  actual: string;
}

/**
 * 教材アプリによる、手順の表示。HTTP の形ではなく、そのアプリの言葉（例：端末のコマンドと終了コード）で期待と実測を示すときに渡す。
 * 説明しないものは null を返し、メソッド・パス・状態コードで示す
 */
export interface StepDescriber {
  request: (request: AppRequest) => string | null;
  /** 期待する結果の短い表示（例：終了コード 0）。request が説明したリクエストにだけ使う */
  expectation: (expectation: ResponseExpectation) => string | null;
  exchange: (request: AppRequest, response: AppResponse) => ExchangeDescription | null;
  /** 観測イベントの種類（例：authz.decision）の、観測ログでの名前（例：認可） */
  eventName: (type: string) => string | null;
}

export const DESCRIBES_NOTHING: StepDescriber = { request: () => null, expectation: () => null, exchange: () => null, eventName: () => null };

function describeRequest(step: Extract<Step, { kind: 'request' }>, request: AppRequest, scope: Scope, describe: StepDescriber): string {
  const described = describe.request(request);
  if (described !== null) {
    const result = step.expect ? describe.expectation(expandExpectation(step.expect, scope)) : null;
    return [`${step.as} が ${described}`, ...(result === null ? [] : [result])].join(' → ');
  }
  const status = step.expect?.status;
  const want = status === undefined ? '' : ` → status ${Array.isArray(status) ? status.join(' か ') : status}`;
  return `${step.as} が ${request.method} ${request.path}${want}`;
}

/** 不合格の実測。アプリが結果を説明できるときは、その言葉（例：終了コード 0）を先に示し、期待との差を続ける */
function differences(result: string | undefined, failures: string[]): string {
  return [...(result === undefined ? [] : [result]), failures.join(' / ')].join('：');
}

/** 利用者ごとのセッションを 1 回だけ発行し、同じ手順の中で使い回す */
function sessionsOf(invoker: ScenarioInvoker): (actor: ActorKey) => Promise<SessionToken | null> {
  const sessions = new Map<ActorKey, SessionToken | null>();
  return async (actor) => {
    if (!sessions.has(actor)) sessions.set(actor, await invoker.session(actor));
    return sessions.get(actor)!;
  };
}

/** 記録したやり取りを順に送る。{{キー}} は展開せず、応答は判定に使わない（記録したときの状態を作り直すだけ） */
export async function replay(entries: readonly ReplayEntry[], invoker: ScenarioInvoker): Promise<void> {
  const sessionFor = sessionsOf(invoker);
  for (const entry of entries) await invoker.request(await sessionFor(entry.as), entry.request);
}

/**
 * 手順を順に実行する。最初に期待と違った手順で止め、その差を返す。
 * 手順や期待値が未定義の {{キー}} を参照していたら、その手順の不合格にする
 */
export async function runSteps(steps: Step[], refs: Scope, invoker: ScenarioInvoker, describe: StepDescriber = DESCRIBES_NOTHING): Promise<ScenarioResult> {
  try {
    return await runExpanded(steps, refs, invoker, describe);
  } catch (error) {
    if (error instanceof ScenarioError) return { passed: false, expected: '手順の展開', actual: error.message };
    throw error;
  }
}

async function runExpanded(steps: Step[], refs: Scope, invoker: ScenarioInvoker, describe: StepDescriber): Promise<ScenarioResult> {
  const scope: Scope = { ...refs };
  const sessionFor = sessionsOf(invoker);
  let last: ScenarioResult = { passed: true, expected: '手順なし', actual: '—' };

  for (const step of steps) {
    if (step.kind === 'render') {
      const view: ViewTarget = { route: expandText(step.view.route, scope) };
      const expected = `${step.as} が画面 ${view.route} を表示`;
      const { events } = await invoker.render(await sessionFor(step.as), view);
      const failures = checkEvents(events, step.events ?? [], scope, describe.eventName);
      if (failures.length) return { passed: false, expected, actual: failures.join(' / ') };
      last = { passed: true, expected, actual: `観測イベント ${events.length} 件` };
      continue;
    }

    const request = expandRequest(step.request, scope);
    const expected = describeRequest(step, request, scope, describe);
    const { response, events } = await invoker.request(await sessionFor(step.as), request);
    const result = describe.exchange(request, response)?.mark.text;
    const failures = [...checkResponse(response, step.expect ?? {}, scope), ...checkEvents(events, step.events ?? [], scope, describe.eventName)];
    if (failures.length) return { passed: false, expected, actual: differences(result, failures) };
    for (const [name, path] of Object.entries(step.capture ?? {})) {
      const value = select(response.body, path).values[0];
      if (value === undefined || (value !== null && typeof value === 'object')) {
        return { passed: false, expected, actual: `capture.${name}（${path}）を取り出せない` };
      }
      scope[`capture.${name}`] = value;
    }
    last = { passed: true, expected, actual: result ?? `status ${response.status}` };
  }
  return last;
}

/** path の '*' は 1 セグメントに一致する */
function pathMatches(pattern: string, path: string): boolean {
  const p = pattern.split('/');
  const a = path.split('?')[0]!.split('/');
  return p.length === a.length && p.every((segment, i) => segment === '*' || segment === a[i]);
}

/** 観測した 1 回のやり取りが条件に合うか（プレイヤー自身の操作による再現の判定） */
export function matchesExchange(exchange: Exchange, matcher: ExchangeMatcher, scope: Scope): boolean {
  try {
    if (matcher.actor?.is !== undefined && exchange.actor !== matcher.actor.is) return false;
    if (matcher.actor?.not !== undefined && exchange.actor === matcher.actor.not) return false;
    if (matcher.kind && exchange.kind !== matcher.kind) return false;
    if (matcher.request) {
      if (!exchange.request) return false;
      if (matcher.request.method && exchange.request.method !== matcher.request.method) return false;
      if (matcher.request.path && !pathMatches(expandText(matcher.request.path, scope), exchange.request.path)) return false;
    }
    if (matcher.response && (!exchange.response || checkResponse(exchange.response, matcher.response, scope).length > 0)) return false;
    return checkEvents(exchange.events, matcher.events ?? [], scope).length === 0;
  } catch (e) {
    if (e instanceof ScenarioError) return false;
    throw e;
  }
}
