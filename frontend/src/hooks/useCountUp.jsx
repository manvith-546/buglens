import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animates a number from its previous value to `target` (ease-out), for readouts. */
export function useCountUp(target, duration = 900) {
  const [value, setValue] = useState(() => (reduced() ? target ?? 0 : 0));
  const current = useRef(value);
  useEffect(() => {
    if (target === null || target === undefined || Number.isNaN(target)) return undefined;
    if (reduced()) {
      setValue(target);
      return undefined;
    }
    const start = performance.now();
    const begin = current.current;
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      current.current = begin + (target - begin) * eased;
      setValue(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

export function CountUp({ value, decimals = 0, format }) {
  const v = useCountUp(value);
  if (value === null || value === undefined) return '—';
  return format ? format(v) : v.toFixed(decimals);
}
