'use client';

import { useEffect, useRef, useState } from 'react';

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'file',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'hidden',
  'image',
]);

function isTextInputElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') {
    const ta = el as HTMLTextAreaElement;
    return !ta.readOnly && !ta.disabled;
  }
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.readOnly || input.disabled) return false;
    const type = (input.type || 'text').toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * Reliably detects when the mobile virtual keyboard is open across Android Chrome,
 * iOS Safari, and installed PWAs so fixed bottom navigation stays behind/underneath
 * the keypad instead of riding up on top of it.
 */
export function useVirtualKeyboard(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const baselineHeightRef = useRef<number>(0);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const setOpenSafe = (next: boolean) => {
      if (openRef.current !== next) {
        openRef.current = next;
        setKeyboardOpen(next);
      }
    };

    const getViewportHeight = () => window.visualViewport?.height ?? window.innerHeight;
    baselineHeightRef.current = Math.max(window.innerHeight, getViewportHeight());

    const isMobileViewport = () => window.innerWidth < 768;

    const handleFocusIn = (e: FocusEvent) => {
      if (!isMobileViewport()) return;
      const target = e.target as Element | null;
      if (!isTextInputElement(target)) return;
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      setOpenSafe(true);
    };

    const handleFocusOut = () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      blurTimerRef.current = setTimeout(() => {
        blurTimerRef.current = null;
        if (!isTextInputElement(document.activeElement)) {
          setOpenSafe(false);
        }
      }, 120);
    };

    const handleViewportResize = () => {
      if (!isMobileViewport()) {
        setOpenSafe(false);
        return;
      }
      const currentHeight = getViewportHeight();
      const layoutHeight = window.innerHeight;
      const maxObserved = Math.max(currentHeight, layoutHeight);

      if (maxObserved > baselineHeightRef.current) {
        baselineHeightRef.current = maxObserved;
      }

      const shrunkBy = baselineHeightRef.current - currentHeight;

      if (shrunkBy >= 130 && isTextInputElement(document.activeElement)) {
        setOpenSafe(true);
      } else if (shrunkBy < 70 && openRef.current) {
        // Handles Android hardware Back button dismissing the keyboard while the input stays focused
        const active = document.activeElement;
        if (!isTextInputElement(active) || currentHeight >= baselineHeightRef.current - 70) {
          setOpenSafe(false);
        }
      }
    };

    const handleOrientationChange = () => {
      setTimeout(() => {
        baselineHeightRef.current = Math.max(window.innerHeight, getViewportHeight());
        if (!isTextInputElement(document.activeElement)) {
          setOpenSafe(false);
        }
      }, 250);
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.addEventListener('resize', handleViewportResize, { passive: true });
    window.addEventListener('orientationchange', handleOrientationChange);
    window.visualViewport?.addEventListener('resize', handleViewportResize);

    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  return keyboardOpen;
}
