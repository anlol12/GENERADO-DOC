import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';

export interface PageRect {
  page: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export function usePageRects(hostRef: RefObject<HTMLDivElement | null>, resizeDelay = 0) {
  const [pageRects, setPageRects] = useState<PageRect[]>([]);

  const measurePages = useCallback(() => {
    const host = hostRef.current;
    if (!host) return;
    const hostRect = host.getBoundingClientRect();
    const next: PageRect[] = Array.from(host.querySelectorAll<HTMLElement>('[data-page-index]')).map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        page: Number(el.dataset.pageIndex),
        left: rect.left - hostRect.left,
        top: rect.top - hostRect.top,
        width: rect.width,
        height: rect.height,
      };
    });
    setPageRects((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
  }, [hostRef]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      if (!resizeDelay) return measurePages();
      window.clearTimeout(timer);
      timer = window.setTimeout(measurePages, resizeDelay);
    });
    observer.observe(host);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [hostRef, measurePages, resizeDelay]);

  return { pageRects, setPageRects, measurePages };
}
