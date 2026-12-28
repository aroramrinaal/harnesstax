import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

/**
 * The box of a row's active button, for the thumb that slides under it. Measured rather than computed, so labels of
 * any width line up. `items` is what the row draws: a new array measures again.
 */
export function useThumb(row: RefObject<HTMLElement | null>, active: number, items: unknown) {
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const button = row.current?.querySelectorAll<HTMLButtonElement>("button")[active];
      if (button) setBox({ x: button.offsetLeft, w: button.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    if (row.current) ro.observe(row.current);
    return () => ro.disconnect();
  }, [row, active, items]);

  const style: CSSProperties | undefined = box
    ? { width: box.w, transform: `translate3d(${box.x}px, 0, 0)` }
    : undefined;
  return { "data-placed": box !== null ? ("true" as const) : undefined, style };
}
