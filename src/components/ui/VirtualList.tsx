import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export interface VirtualListProps<T> {
  items: readonly T[];
  estimateSize: (item: T, index: number) => number;
  getItemKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  overscan?: number;
  initialHeight?: number;
  className?: string;
  ariaLabel?: string;
  role?: string;
}

export interface VirtualRange {
  startIndex: number;
  endIndex: number;
  visibleStart: number;
  visibleEnd: number;
  offsetTop: number;
  totalHeight: number;
}

/**
 * Builds prefix-sum offsets array of length `items.length + 1` where
 * `offsets[0] === 0` and `offsets[i + 1] === offsets[i] + height(i)`.
 */
export function buildPrefixOffsets<T>(
  items: readonly T[],
  estimateSize: (item: T, index: number) => number,
  getItemKey: (item: T, index: number) => string,
  measuredHeights?: ReadonlyMap<string, number>,
): number[] {
  const offsets = new Array<number>(items.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < items.length; i += 1) {
    const key = getItemKey(items[i], i);
    const measured = measuredHeights?.get(key);
    const rawHeight = measured !== undefined ? measured : estimateSize(items[i], i);
    const height = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 1;
    offsets[i + 1] = offsets[i] + height;
  }
  return offsets;
}

/**
 * Binary-searches prefix-sum `offsets` to locate the item index containing `targetPx`.
 */
export function findOffsetIndex(offsets: readonly number[], targetPx: number): number {
  const count = offsets.length - 1;
  if (count <= 0) return 0;
  if (targetPx <= 0) return 0;
  const total = offsets[count];
  if (targetPx >= total) return count - 1;

  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid] <= targetPx) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

/**
 * Computes the visible index range (with `overscan`) for a virtualised list.
 */
export function computeVirtualRange(
  offsets: readonly number[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 8,
): VirtualRange {
  const count = offsets.length - 1;
  const totalHeight = offsets[count] ?? 0;
  if (count <= 0) {
    return {
      startIndex: 0,
      endIndex: -1,
      visibleStart: 0,
      visibleEnd: -1,
      offsetTop: 0,
      totalHeight: 0,
    };
  }

  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 480;
  const maxScroll = Math.max(0, totalHeight - safeViewport);
  const clampedScroll = Math.max(0, Math.min(scrollTop, maxScroll));

  const startIndex = findOffsetIndex(offsets, clampedScroll);
  const endIndex = findOffsetIndex(offsets, clampedScroll + safeViewport);

  const safeOverscan = Math.max(0, Math.floor(overscan));
  const visibleStart = Math.max(0, startIndex - safeOverscan);
  const visibleEnd = Math.min(count - 1, endIndex + safeOverscan);

  return {
    startIndex,
    endIndex,
    visibleStart,
    visibleEnd,
    offsetTop: offsets[visibleStart] ?? 0,
    totalHeight,
  };
}

/**
 * Zero-dependency variable-height virtualised vertical list using prefix-sum
 * offsets + binary search with `ResizeObserver` and safe jsdom/SSR fallback.
 */
export function VirtualList<T>({
  items,
  estimateSize,
  getItemKey,
  renderItem,
  overscan = 8,
  initialHeight = 480,
  className,
  ariaLabel,
  role,
}: VirtualListProps<T>): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const measuredHeightsRef = useRef<Map<string, number>>(new Map());
  const itemObserverRef = useRef<ResizeObserver | null>(null);
  const nodeKeyMapRef = useRef<WeakMap<Element, string>>(new WeakMap());

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(initialHeight);
  const [measureVersion, setMeasureVersion] = useState(0);

  // Track viewport container height via ResizeObserver (with safe fallback)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const syncHeight = () => {
      const next = el.clientHeight;
      if (next > 0) {
        setViewportHeight((prev) => (Math.abs(prev - next) > 0.5 ? next : prev));
      }
    };

    syncHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const next = entry.contentRect.height || el.clientHeight;
          if (next > 0) {
            setViewportHeight((prev) => (Math.abs(prev - next) > 0.5 ? next : prev));
          }
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', syncHeight);
      return () => window.removeEventListener('resize', syncHeight);
    }

    return undefined;
  }, []);

  // Maintain shared ResizeObserver for dynamically measured row heights
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;

    let rafId: number | null = null;
    const ro = new ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const key = nodeKeyMapRef.current.get(entry.target);
        if (!key) continue;
        const rectHeight =
          entry.borderBoxSize?.[0]?.blockSize ??
          entry.contentRect.height ??
          entry.target.getBoundingClientRect().height;
        if (rectHeight > 0) {
          const prev = measuredHeightsRef.current.get(key);
          if (prev === undefined || Math.abs(prev - rectHeight) > 0.5) {
            measuredHeightsRef.current.set(key, rectHeight);
            changed = true;
          }
        }
      }
      if (changed && rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setMeasureVersion((v) => v + 1);
        });
      }
    });

    itemObserverRef.current = ro;
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      itemObserverRef.current = null;
    };
  }, []);

  const attachRowRef = useCallback((key: string, el: HTMLDivElement | null) => {
    const ro = itemObserverRef.current;
    if (!el) return;
    nodeKeyMapRef.current.set(el, key);
    if (ro) {
      ro.observe(el);
    }
  }, []);

  const offsets = useMemo(
    () => buildPrefixOffsets(items, estimateSize, getItemKey, measuredHeightsRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, estimateSize, getItemKey, measureVersion],
  );

  const range = useMemo(
    () => computeVirtualRange(offsets, scrollTop, viewportHeight, overscan),
    [offsets, scrollTop, viewportHeight, overscan],
  );

  // Clamp DOM scrollTop if items shrink below current scroll position
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, range.totalHeight - viewportHeight);
    if (el.scrollTop > maxScroll) {
      el.scrollTop = maxScroll;
      setScrollTop(maxScroll);
    }
  }, [range.totalHeight, viewportHeight]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const visibleItems: React.ReactNode[] = [];
  for (let i = range.visibleStart; i <= range.visibleEnd; i += 1) {
    const item = items[i];
    if (item === undefined) continue;
    const key = getItemKey(item, i);
    visibleItems.push(
      <div
        key={key}
        className="virtual-list-item"
        data-virtual-index={i}
        data-virtual-key={key}
        ref={(el) => attachRowRef(key, el)}
      >
        {renderItem(item, i)}
      </div>,
    );
  }

  return (
    <div
      ref={containerRef}
      className={className ? `virtual-list ${className}` : 'virtual-list'}
      onScroll={handleScroll}
      role={role}
      aria-label={ariaLabel}
    >
      <div
        className="virtual-list-spacer"
        style={{ height: `${range.totalHeight}px`, position: 'relative' }}
      >
        <div
          className="virtual-list-slice"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            transform: `translateY(${range.offsetTop}px)`,
          }}
        >
          {visibleItems}
        </div>
      </div>
    </div>
  );
}
