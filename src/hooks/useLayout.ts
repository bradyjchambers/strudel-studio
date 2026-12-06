import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PANEL_LIMITS, loadPrefs, updatePrefs, type PanelPrefs } from '../storage/prefs';

export const COMPACT_BREAKPOINT = 1280;

export type ResizablePanel = 'browser' | 'code' | 'rack';
export type ToggleablePanel = ResizablePanel | 'stepEditor';

/**
 * Clamps a numeric panel dimension to the configured min/max limits for that panel,
 * falling back to its default size when given a non-finite number.
 */
export function clampPanelSize(panel: ResizablePanel, value: number): number {
  const limits = PANEL_LIMITS[panel];
  if (!Number.isFinite(value)) return limits.default;
  return Math.min(limits.max, Math.max(limits.min, value));
}

/**
 * Computes the next PanelPrefs state for a panel toggle, enforcing mutually exclusive
 * overlay drawers when in compact (< 1280 px) viewport mode.
 */
export function computeNextPanelToggle(
  panels: PanelPrefs,
  target: ToggleablePanel,
  isCompact: boolean
): PanelPrefs {
  switch (target) {
    case 'browser': {
      const nextOpen = !panels.browserOpen;
      return {
        ...panels,
        browserOpen: nextOpen,
        ...(isCompact && nextOpen ? { codeOpen: false } : {}),
      };
    }
    case 'code': {
      const nextOpen = !panels.codeOpen;
      return {
        ...panels,
        codeOpen: nextOpen,
        ...(isCompact && nextOpen ? { browserOpen: false } : {}),
      };
    }
    case 'rack':
      return {
        ...panels,
        rackOpen: !panels.rackOpen,
      };
    case 'stepEditor':
      return {
        ...panels,
        stepEditorOpen: !panels.stepEditorOpen,
      };
  }
}

function readIsCompactViewport(): boolean {
  return typeof window !== 'undefined' ? window.innerWidth < COMPACT_BREAKPOINT : false;
}

/**
 * Manages the 4-region resizable layout shell, compact-viewport overlay drawer
 * coordination, pointer drag resizing, and localStorage persistence.
 */
export function useLayout() {
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(readIsCompactViewport);
  const [panels, setPanels] = useState<PanelPrefs>(() => {
    const loaded = loadPrefs().panels;
    return readIsCompactViewport()
      ? { ...loaded, browserOpen: false, codeOpen: false }
      : loaded;
  });
  const [resizingPanel, setResizingPanel] = useState<ResizablePanel | null>(null);

  const panelsRef = useRef(panels);
  panelsRef.current = panels;

  const isCompactRef = useRef(isCompactViewport);
  isCompactRef.current = isCompactViewport;

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleResize = () => {
      const nextCompact = window.innerWidth < COMPACT_BREAKPOINT;
      if (nextCompact === isCompactRef.current) return;

      isCompactRef.current = nextCompact;
      setIsCompactViewport(nextCompact);

      if (nextCompact) {
        setPanels((prev) => {
          if (!prev.browserOpen && !prev.codeOpen) return prev;
          const next = { ...prev, browserOpen: false, codeOpen: false };
          panelsRef.current = next;
          return next;
        });
      } else {
        const saved = loadPrefs().panels;
        setPanels((prev) => {
          const next = {
            ...prev,
            browserOpen: saved.browserOpen,
            codeOpen: saved.codeOpen,
          };
          panelsRef.current = next;
          return next;
        });
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const toggleBrowser = useCallback(() => {
    setPanels((prev) => {
      const next = computeNextPanelToggle(prev, 'browser', isCompactRef.current);
      panelsRef.current = next;
      if (!isCompactRef.current) {
        updatePrefs({ panels: next });
      }
      return next;
    });
  }, []);

  const toggleCode = useCallback(() => {
    setPanels((prev) => {
      const next = computeNextPanelToggle(prev, 'code', isCompactRef.current);
      panelsRef.current = next;
      if (!isCompactRef.current) {
        updatePrefs({ panels: next });
      }
      return next;
    });
  }, []);

  const toggleRack = useCallback(() => {
    setPanels((prev) => {
      const next = computeNextPanelToggle(prev, 'rack', isCompactRef.current);
      panelsRef.current = next;
      updatePrefs({ panels: { rackOpen: next.rackOpen } });
      return next;
    });
  }, []);

  const toggleStepEditor = useCallback(() => {
    setPanels((prev) => {
      const next = computeNextPanelToggle(prev, 'stepEditor', isCompactRef.current);
      panelsRef.current = next;
      updatePrefs({ panels: { stepEditorOpen: next.stepEditorOpen } });
      return next;
    });
  }, []);

  const closeOverlayDrawers = useCallback(() => {
    setPanels((prev) => {
      if (!prev.browserOpen && !prev.codeOpen) return prev;
      const next = { ...prev, browserOpen: false, codeOpen: false };
      panelsRef.current = next;
      return next;
    });
  }, []);

  const startResize = useCallback((panel: ResizablePanel, e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const sizeKey =
      panel === 'browser' ? 'browserWidth' : panel === 'code' ? 'codeWidth' : 'rackHeight';
    const startSize = panelsRef.current[sizeKey] ?? PANEL_LIMITS[panel].default;

    dragCleanupRef.current?.();
    setResizingPanel(panel);

    let latestSize = startSize;

    const onPointerMove = (moveEvt: PointerEvent) => {
      const delta =
        panel === 'browser'
          ? moveEvt.clientX - startX
          : panel === 'code'
            ? startX - moveEvt.clientX
            : startY - moveEvt.clientY;
      const clamped = clampPanelSize(panel, startSize + delta);
      latestSize = clamped;
      setPanels((prev) => {
        if (prev[sizeKey] === clamped) return prev;
        const next = { ...prev, [sizeKey]: clamped };
        panelsRef.current = next;
        return next;
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };

    const onPointerEnd = () => {
      cleanup();
      setResizingPanel(null);
      updatePrefs({ panels: { [sizeKey]: latestSize } });
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  }, []);

  const startResizeBrowser = useCallback(
    (e: React.PointerEvent) => startResize('browser', e),
    [startResize]
  );

  const startResizeCode = useCallback(
    (e: React.PointerEvent) => startResize('code', e),
    [startResize]
  );

  const startResizeRack = useCallback(
    (e: React.PointerEvent) => startResize('rack', e),
    [startResize]
  );

  return {
    panels,
    isCompactViewport,
    resizingPanel,
    toggleBrowser,
    toggleCode,
    toggleRack,
    toggleStepEditor,
    closeOverlayDrawers,
    startResizeBrowser,
    startResizeCode,
    startResizeRack,
  };
}
