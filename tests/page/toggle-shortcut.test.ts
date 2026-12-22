// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  isEditableShortcutTarget,
  isTogglePageShortcutEvent,
  shouldUseFallbackToggleShortcut,
} from '@/lib/page/toggle-shortcut';

const baseEvent = {
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  code: '',
  key: '',
  isComposing: false,
  repeat: false,
};

describe('toggle-shortcut', () => {
  it('matches macOS Option+S even when event.key is ß', () => {
    expect(
      isTogglePageShortcutEvent({
        ...baseEvent,
        altKey: true,
        code: 'KeyS',
        key: 'ß',
      }),
    ).toBe(true);
  });

  it('matches Win/Linux Alt+S and rejects extra modifiers, repeat, or IME composition', () => {
    expect(
      isTogglePageShortcutEvent({
        ...baseEvent,
        altKey: true,
        code: 'KeyS',
        key: 's',
      }),
    ).toBe(true);

    // Non-QWERTY layout where key is 's'
    expect(
      isTogglePageShortcutEvent({
        ...baseEvent,
        altKey: true,
        code: 'KeyO',
        key: 'S',
      }),
    ).toBe(true);

    // Extra modifiers
    expect(
      isTogglePageShortcutEvent({ ...baseEvent, altKey: true, ctrlKey: true, code: 'KeyS', key: 's' }),
    ).toBe(false);
    expect(
      isTogglePageShortcutEvent({ ...baseEvent, altKey: true, metaKey: true, code: 'KeyS', key: 's' }),
    ).toBe(false);
    expect(
      isTogglePageShortcutEvent({ ...baseEvent, altKey: true, shiftKey: true, code: 'KeyS', key: 'S' }),
    ).toBe(false);

    // Missing Alt
    expect(isTogglePageShortcutEvent({ ...baseEvent, code: 'KeyS', key: 's' })).toBe(false);

    // Key repeat / IME composing
    expect(
      isTogglePageShortcutEvent({ ...baseEvent, altKey: true, code: 'KeyS', key: 's', repeat: true }),
    ).toBe(false);
    expect(
      isTogglePageShortcutEvent({
        ...baseEvent,
        altKey: true,
        code: 'KeyS',
        key: 's',
        isComposing: true,
      }),
    ).toBe(false);
  });

  it('ignores editable targets including nested elements inside contentEditable', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const nested = document.createElement('span');
    editable.appendChild(nested);
    const paragraph = document.createElement('p');
    document.body.append(input, textarea, select, editable, paragraph);

    expect(isEditableShortcutTarget(input)).toBe(true);
    expect(isEditableShortcutTarget(textarea)).toBe(true);
    expect(isEditableShortcutTarget(select)).toBe(true);
    expect(isEditableShortcutTarget(editable)).toBe(true);
    expect(isEditableShortcutTarget(nested)).toBe(true);
    expect(isEditableShortcutTarget(paragraph)).toBe(false);
    expect(isEditableShortcutTarget(null)).toBe(false);

    input.remove();
    textarea.remove();
    select.remove();
    editable.remove();
    paragraph.remove();
  });

  it('only activates in-page fallback when the browser command is unbound', () => {
    expect(shouldUseFallbackToggleShortcut(undefined)).toBe(true);
    expect(shouldUseFallbackToggleShortcut(null)).toBe(true);
    expect(shouldUseFallbackToggleShortcut('')).toBe(true);
    expect(shouldUseFallbackToggleShortcut('   ')).toBe(true);
    expect(shouldUseFallbackToggleShortcut('Alt+S')).toBe(false);
    expect(shouldUseFallbackToggleShortcut('⌥S')).toBe(false);
    expect(shouldUseFallbackToggleShortcut('Ctrl+Shift+Y')).toBe(false);
  });
});
