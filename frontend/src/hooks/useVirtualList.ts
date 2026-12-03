import { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualListOptions {
  count: number;
  rowHeight: number;
  overscan?: number;
}

export function useVirtualList({ count, rowHeight, overscan = 8 }: VirtualListOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 560);
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h) setViewportHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totalHeight = count * rowHeight;
  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const endIndex = Math.min(
    count,
    Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan
  );

  const scrollToIndex = useCallback(
    (idx: number) => {
      const el = containerRef.current;
      if (!el) return;
      const top = idx * rowHeight;
      if (top < el.scrollTop || top + rowHeight > el.scrollTop + el.clientHeight) {
        el.scrollTo({ top: Math.max(0, top - rowHeight * 2), behavior: 'smooth' });
      }
    },
    [rowHeight]
  );

  return {
    containerRef,
    onScroll,
    totalHeight,
    startIndex,
    endIndex,
    offsetTop: startIndex * rowHeight,
    scrollToIndex,
  };
}
