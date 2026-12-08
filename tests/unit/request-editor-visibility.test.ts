import { expect, it } from 'vitest';
import { isRequestEditorVisible } from '../../platform/ui/request-editor-visibility';

it.each([
  [false, false, false, false],
  [false, false, true, true],
  [false, true, false, false],
  [false, true, true, false],
  [true, false, false, false],
  [true, false, true, true],
  [true, true, false, false],
  [true, true, true, true],
])('表示設定が %s、定型の操作ありが %s、教材アプリの指定が %s のとき、編集欄の表示は %s', (showRequestEditor, hasActions, requestEditor, visible) => {
  expect(isRequestEditorVisible({ showRequestEditor, hasActions, requestEditor })).toBe(visible);
});
