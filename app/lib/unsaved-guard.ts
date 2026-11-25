// Tracks whether the Admin editor holds edits that have not been saved, so every
// way of leaving it (in-app navigation, Back button, reload, closing the tab) can
// warn first. Module state is enough: only one editor is mounted at a time.
let unsaved = false;

export const UNSAVED_MESSAGE = "Bạn có thay đổi chưa lưu trong trình soạn quiz. Rời đi sẽ mất các thay đổi này. Vẫn rời đi?";

export function setUnsavedChanges(active: boolean) { unsaved = active; }
export function hasUnsavedChanges() { return unsaved; }

/** Returns true when it is safe to leave: nothing unsaved, or the user agreed to discard it. */
export function confirmDiscardUnsaved(message = UNSAVED_MESSAGE) {
  if (!unsaved) return true;
  if (typeof window === "undefined" || window.confirm(message)) { unsaved = false; return true; }
  return false;
}
