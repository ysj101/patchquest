// 観測イベントの種類（例：authz.decision）を、学習者に見える名前（例：認可）にする

/** 実行環境が記録する出来事の名前。教材アプリは、この種類に名前を付けない */
const RUNTIME_EVENT_NAMES: Readonly<Record<string, string>> = { 'dom.marker': '画面でのスクリプトの実行' };

const nameIn = (names: Readonly<Record<string, string>>, type: string): string | null => (Object.hasOwn(names, type) ? (names[type] ?? null) : null);

/** 教材アプリが付けた名前（AppModule.eventLabels）を先に引き、なければ実行環境の出来事の名前を引く。どちらにもない種類は null */
export function eventNameOf(appLabels: Readonly<Record<string, string>> | undefined): (type: string) => string | null {
  return (type) => nameIn(appLabels ?? {}, type) ?? nameIn(RUNTIME_EVENT_NAMES, type);
}
