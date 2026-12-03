# 不合格の明細で、出来事を読める名前で呼ぶ（#285）

## 起きていること

テストの結果の「実際の結果」に、出来事の種類がそのまま出る（例：「起きてはいけない出来事（dom.marker）が起きた」）。
種類は教材アプリと実行環境が内部で使う名前で、観測ログには別の名前（「届いたメッセージ」など）で出ているので、学習者は 2 つを結び付けられない。

## 原因

不合格の文は `platform/evaluator/scenario.ts` の `checkEvents` が作るが、種類から名前を引く手段を持たない。
教材アプリは観測ログの項目名を `AppModule.eventLabels` で宣言しているが、名前の一覧だけで、どの種類の名前かは分からない形だった。

## 直し方

- `AppModule.eventLabels` を、種類から名前を引ける形（種類 → 名前）にする。各アプリは、観測ログの表示に使っている定数をそのまま渡す。
- 手順の説明（`StepDescriber`）に `eventName` を足し、`checkEvents` は、名前があればその名前で、なければ種類のまま出来事を呼ぶ。
- 実行環境が記録する `dom.marker` は、教材アプリが名前を持たないので、学習UIの側で名前を付ける（`platform/ui/event-names.ts`）。
- 再現の判定（`matchesExchange`）は文を使わないので、変えない。

## 扱わないこと

- 応答の本文の項目名（`exit` など）は、そのままにする。
- 「起きるはず」と「起きてはいけない」が同じ名前で並ぶときに、条件の違いを文にすることはしない。

## 確かめること

- `tests/unit/scenario.test.ts`・`tests/unit/event-names.test.ts`：名前のある種類は名前で、ない種類は種類のまま呼ぶ。オブジェクトが初めから持つ名前（`toString` など）を名前として返さない。
- `tests/unit/pack-log-names.test.ts`：課題パックの文章が名指しする項目名の検査が、形を変えたあとも通る。
- E2E：`stored-xss` と `postmessage-origin` の不合格の明細が、名前で出来事を呼ぶ。
- `pnpm run check`。
