import { useLayoutEffect, useState, type RefObject } from "react";

/** An element's width in whole pixels, kept current: for a chart drawn at its own size, so its labels keep theirs. */
export function useWidth(element: RefObject<Element | null>, initial: number): number {
  const [width, setWidth] = useState(initial);

  useLayoutEffect(() => {
    const el = element.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [element]);

  return width;
}
