/**
 * Pure helpers for the zero-config in-page Option+S (macOS) / Alt+S (Win/Linux) fallback shortcut.
 *
 * Chrome/Edge silently leave `commands.suggested_key` blank if another extension already owns
 * `Alt+S` or in certain update/sideload scenarios. When unbound, this fallback makes Option+S /
 * Alt+S work immediately on web pages without forcing new users into `chrome://extensions/shortcuts`.
 */

export function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function') {
    return Boolean(el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
  }
  return false;
}

export function isTogglePageShortcutEvent(
  event: Pick<
    KeyboardEvent,
    'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'code' | 'key' | 'isComposing' | 'repeat'
  >,
): boolean {
  if (event.isComposing || event.repeat) return false;
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  // Use `event.code` so macOS Option+S (which emits `event.key === 'ß'`) matches reliably.
  return event.code === 'KeyS' || (typeof event.key === 'string' && event.key.toLowerCase() === 's');
}

export function shouldUseFallbackToggleShortcut(
  boundCommandShortcut: string | null | undefined,
): boolean {
  return !boundCommandShortcut || !boundCommandShortcut.trim();
}
