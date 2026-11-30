import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Positions a sliding underline under the selected tab of a tab list.
 * Returns [ref for the tab list, style for the ink element].
 */
export function useInk(activeKey, ...deps) {
  const ref = useRef(null);
  const [style, setStyle] = useState({ width: 0, opacity: 0 });
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return undefined;
    const place = () => {
      const el = list.querySelector('[aria-selected="true"]');
      if (!el) {
        setStyle({ width: 0, opacity: 0 });
        return;
      }
      setStyle({ width: el.offsetWidth, transform: `translateX(${el.offsetLeft}px)`, opacity: 1 });
    };
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    ro?.observe(list);
    window.addEventListener('resize', place);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, ...deps]);
  return [ref, style];
}
