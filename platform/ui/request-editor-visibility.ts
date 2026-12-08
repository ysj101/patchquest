export function isRequestEditorVisible({ showRequestEditor, hasActions, requestEditor }: {
  showRequestEditor: boolean;
  hasActions: boolean;
  requestEditor: boolean;
}): boolean {
  return requestEditor && (!hasActions || showRequestEditor);
}
