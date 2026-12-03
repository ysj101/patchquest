import { describe, expect, it } from 'vitest';
import { eventNameOf } from '../../platform/ui/event-names';

describe('eventNameOf', () => {
  it('教材アプリが付けた名前を返し、付けていない種類は null を返す', () => {
    const eventName = eventNameOf({ 'authz.decision': '認可' });
    expect(eventName('authz.decision')).toBe('認可');
    expect(eventName('sql.query')).toBeNull();
    expect(eventName('')).toBeNull();
  });

  it('実行環境が記録する出来事は、教材アプリが名前を持たなくても名前を返す', () => {
    expect(eventNameOf(undefined)('dom.marker')).toBe('画面でのスクリプトの実行');
    expect(eventNameOf({})('dom.marker')).toBe('画面でのスクリプトの実行');
    expect(eventNameOf({ 'dom.marker': 'アプリの名前' })('dom.marker')).toBe('アプリの名前');
  });

  it('オブジェクトが初めから持つ名前（toString など）を、出来事の名前として返さない', () => {
    const eventName = eventNameOf({ 'authz.decision': '認可' });
    expect(eventName('toString')).toBeNull();
    expect(eventName('constructor')).toBeNull();
    expect(eventName('__proto__')).toBeNull();
  });
});
