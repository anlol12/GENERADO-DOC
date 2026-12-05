import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

const MIN_FONT = 6;

export function useAutoFit(ref: RefObject<HTMLElement | null>, fontMax: number, deps: ReadonlyArray<unknown>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fits = () => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    let lo = MIN_FONT;
    let hi = Math.max(fontMax, MIN_FONT);
    el.style.fontSize = `${hi}px`;
    if (fits()) return;
    while (hi - lo > 0.5) {
      const mid = (lo + hi) / 2;
      el.style.fontSize = `${mid}px`;
      if (fits()) lo = mid;
      else hi = mid;
    }
    el.style.fontSize = `${lo}px`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontMax, ...deps]);
}

