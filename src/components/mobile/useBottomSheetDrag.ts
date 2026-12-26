'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

interface UseBottomSheetDragOptions {
  open: boolean;
  onClose: () => void;
  /** Disable drag-to-dismiss when viewport width is at or above this breakpoint (px). Default: Infinity (always enabled). */
  maxViewportWidth?: number;
}

/**
 * Native-feeling manual drag-to-dismiss physics for mobile bottom sheets.
 * Supports dragging from the top handle/header bar OR pulling down from the scrollable
 * sheet content whenever it is scrolled to the top (`scrollTop <= 1`).
 */
export function useBottomSheetDrag({
  open,
  onClose,
  maxViewportWidth = Infinity,
}: UseBottomSheetDragOptions) {
  const sheetElRef = useRef<HTMLElement | null>(null);
  const sheetRef = useCallback((el: HTMLElement | null) => {
    sheetElRef.current = el;
  }, []);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [offsetY, setOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);

  const dragActiveRef = useRef(false);
  const dragDecidedRef = useRef(false);
  const startedOnHandleRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityYRef = useRef(0);
  const offsetYRef = useRef(0);
  const draggedDistanceRef = useRef(0);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const isEnabled = useCallback(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < maxViewportWidth;
  }, [maxViewportWidth]);

  // Reset state whenever the sheet opens/closes
  useEffect(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    dragActiveRef.current = false;
    dragDecidedRef.current = false;
    startedOnHandleRef.current = false;
    activePointerIdRef.current = null;
    offsetYRef.current = 0;
    velocityYRef.current = 0;
    draggedDistanceRef.current = 0;
    setOffsetY(0);
    setIsDragging(false);
    setIsDismissing(false);
  }, [open]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  const beginDrag = useCallback(
    (clientX: number, clientY: number, fromHandle: boolean) => {
      if (!open || isDismissing || !isEnabled()) return false;
      startedOnHandleRef.current = fromHandle;
      startXRef.current = clientX;
      startYRef.current = clientY;
      lastYRef.current = clientY;
      lastTimeRef.current = performance.now();
      velocityYRef.current = 0;
      draggedDistanceRef.current = 0;
      dragDecidedRef.current = fromHandle;
      dragActiveRef.current = fromHandle;
      if (fromHandle) {
        setIsDragging(true);
      }
      return true;
    },
    [open, isDismissing, isEnabled]
  );

  const moveDrag = useCallback((clientX: number, clientY: number) => {
    if (!dragActiveRef.current && dragDecidedRef.current) return;

    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    if (!dragDecidedRef.current) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      // Horizontal gesture or upward scroll inside body -> let native scrolling win
      const scrollTop = scrollRef.current?.scrollTop ?? 0;
      if (Math.abs(dx) > Math.abs(dy) || dy <= 0 || scrollTop > 1) {
        dragDecidedRef.current = true;
        dragActiveRef.current = false;
        return;
      }
      // Pull down from scrollTop === 0 -> smoothly hand off to sheet drag
      dragDecidedRef.current = true;
      dragActiveRef.current = true;
      startYRef.current = clientY;
      lastYRef.current = clientY;
      lastTimeRef.current = performance.now();
      setIsDragging(true);
      return;
    }

    if (!dragActiveRef.current) return;

    const now = performance.now();
    const dt = Math.max(1, now - lastTimeRef.current);
    const stepDy = clientY - lastYRef.current;
    velocityYRef.current = stepDy / dt;
    lastYRef.current = clientY;
    lastTimeRef.current = now;

    const nextOffset = Math.max(0, clientY - startYRef.current);
    draggedDistanceRef.current = Math.max(draggedDistanceRef.current, nextOffset);
    offsetYRef.current = nextOffset;
    setOffsetY(nextOffset);
  }, []);

  const endDrag = useCallback(() => {
    const wasActive = dragActiveRef.current;
    dragActiveRef.current = false;
    dragDecidedRef.current = false;
    startedOnHandleRef.current = false;
    activePointerIdRef.current = null;

    if (!wasActive) {
      setIsDragging(false);
      return;
    }

    setIsDragging(false);
    const currentOffset = offsetYRef.current;
    const velocity = velocityYRef.current;
    const sheetHeight = sheetElRef.current?.offsetHeight || 420;
    const distanceThreshold = Math.min(115, sheetHeight * 0.26);
    const shouldDismiss =
      currentOffset >= distanceThreshold || (currentOffset >= 36 && velocity >= 0.45);

    if (shouldDismiss) {
      setIsDismissing(true);
      const targetY = Math.max(sheetHeight + 48, 480);
      offsetYRef.current = targetY;
      setOffsetY(targetY);
      dismissTimerRef.current = setTimeout(() => {
        onClose();
      }, 190);
    } else {
      offsetYRef.current = 0;
      setOffsetY(0);
    }
  }, [onClose]);

  // Touch handlers for the dedicated top drag handle / header bar
  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      if ((e.target as HTMLElement | null)?.closest('[data-no-sheet-drag]')) return;
      const t = e.touches[0];
      beginDrag(t.clientX, t.clientY, true);
    },
    [beginDrag]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length !== 1 || !dragActiveRef.current) return;
      const t = e.touches[0];
      moveDrag(t.clientX, t.clientY);
    },
    [moveDrag]
  );

  const handleTouchEnd = useCallback(() => {
    endDrag();
  }, [endDrag]);

  // Mouse/pen pointer drag on the handle (helpful on desktop/touch-emulation without double-firing on touch)
  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest('[data-no-sheet-drag]')) return;
      if (!beginDrag(e.clientX, e.clientY, true)) return;
      activePointerIdRef.current = e.pointerId;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture error
      }
    },
    [beginDrag]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch' || activePointerIdRef.current !== e.pointerId) return;
      moveDrag(e.clientX, e.clientY);
    },
    [moveDrag]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch' || activePointerIdRef.current !== e.pointerId) return;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      endDrag();
    },
    [endDrag]
  );

  // Touch handlers for the scrollable body (pull down to dismiss when at scrollTop === 0)
  const bodyTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (startedOnHandleRef.current) return;
      const t = e.touches[0];
      beginDrag(t.clientX, t.clientY, false);
    },
    [beginDrag]
  );

  const bodyTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      moveDrag(t.clientX, t.clientY);
    },
    [moveDrag]
  );

  const bodyTouchEnd = useCallback(() => {
    endDrag();
  }, [endDrag]);

  const handleTapClose = useCallback(() => {
    // Only treat a tap on the drag handle as a close click if the user did not drag it
    if (draggedDistanceRef.current > 8) {
      draggedDistanceRef.current = 0;
      return;
    }
    onClose();
  }, [onClose]);

  const sheetHeight = sheetElRef.current?.offsetHeight || 420;
  const dragProgress = Math.max(0, Math.min(1, offsetY / Math.max(220, sheetHeight)));

  const sheetStyle: React.CSSProperties =
    offsetY > 0 || isDragging || isDismissing
      ? {
          transform: `translate3d(0, ${offsetY}px, 0)`,
          transition: isDragging
            ? 'none'
            : isDismissing
              ? 'transform 190ms cubic-bezier(0.32, 0.72, 0, 1)'
              : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }
      : {};

  const backdropStyle: React.CSSProperties =
    offsetY > 0 || isDismissing
      ? {
          opacity: isDismissing ? 0 : Math.max(0.15, 1 - dragProgress * 0.85),
          transition: isDragging ? 'none' : 'opacity 190ms ease-out',
        }
      : {};

  return {
    sheetRef,
    scrollRef,
    sheetStyle,
    backdropStyle,
    isDragging,
    handleTapClose,
    handleProps: {
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: handleTouchEnd,
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerUp,
    },
    bodyProps: {
      onTouchStart: bodyTouchStart,
      onTouchMove: bodyTouchMove,
      onTouchEnd: bodyTouchEnd,
      onTouchCancel: bodyTouchEnd,
    },
  };
}
