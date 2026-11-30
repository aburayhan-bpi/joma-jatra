"use client";

import { RefObject, useEffect, useRef } from "react";

interface UseSearchShortcutOptions {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onClear: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest('[contenteditable="true"], [role="combobox"], [role="listbox"]'),
  );
}

/**
 * Safely binds `/` and `Ctrl+K` / `⌘+K` to focus & select a search input,
 * plus `Escape` to clear or blur it.
 * Automatically ignores events during IME composition, open modals, or hidden inputs.
 */
export function useSearchShortcut({
  inputRef,
  value,
  onClear,
}: UseSearchShortcutOptions) {
  const latestValueRef = useRef(value);
  const latestOnClearRef = useRef(onClear);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    latestOnClearRef.current = onClear;
  }, [onClear]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Never interfere with Bangla/IME input composition
      if (event.isComposing || event.keyCode === 229) return;

      const input = inputRef.current;
      if (!input || input.disabled || input.offsetParent === null) return;

      // Never steal focus while any modal/dialog is open
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) {
        return;
      }

      // Escape inside this search box: clear non-empty text first, otherwise blur
      if (event.key === "Escape" && document.activeElement === input) {
        event.preventDefault();
        if (latestValueRef.current) {
          latestOnClearRef.current();
        } else {
          input.blur();
        }
        return;
      }

      const isModK =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k";

      const isSlash =
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key === "/" &&
        !isEditableTarget(document.activeElement);

      if (!isModK && !isSlash) return;

      event.preventDefault();
      input.focus();
      input.select();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inputRef]);
}
