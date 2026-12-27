import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface DockSection {
  id: string;
  label: string;
}

const LAND_TOP = 24;
const AHEAD = 0.35;
const HYSTERESIS = 24;

/** Floating glass section switcher on phones (< 640px), adapted from /tokens SectionDock. */
export function SectionDock({ sections, revealAfter }: { sections: DockSection[]; revealAfter: string }) {
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState(0);
  const rowRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const btn = rowRef.current?.querySelectorAll<HTMLButtonElement>("button")[active];
      if (btn) setBox({ x: btn.offsetLeft, w: btn.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    if (rowRef.current) ro.observe(rowRef.current);
    return () => ro.disconnect();
  }, [active, sections]);

  useEffect(() => {
    let lands: number[] = [];
    let revealAt = 160;
    let isShown = false;
    let current = 0;
    let frame = 0;

    const measure = () => {
      const y = window.scrollY;
      lands = sections.map((sec, i) => {
        if (i === 0) return 0;
        const el = document.getElementById(sec.id);
        return el ? el.getBoundingClientRect().top + y - LAND_TOP : Infinity;
      });
      const anchor = document.getElementById(revealAfter);
      if (anchor) revealAt = anchor.getBoundingClientRect().bottom + y;
    };

    const render = () => {
      frame = 0;
      const y = window.scrollY;
      const next = isShown ? y > revealAt - HYSTERESIS : y > revealAt;
      if (next !== isShown) {
        isShown = next;
        setShown(next);
      }
      const ahead = window.innerHeight * AHEAD;
      let reached = 0;
      for (let i = 1; i < lands.length; i++) {
        const threshold = lands[i]! - ahead - (i <= current ? HYSTERESIS : 0);
        if (y >= threshold) reached = i;
      }
      if (reached !== current) {
        current = reached;
        setActive(reached);
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    const remeasure = () => {
      measure();
      schedule();
    };

    measure();
    render();
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", remeasure);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", remeasure);
    };
  }, [sections, revealAfter]);

  const jumpTo = (i: number) => {
    setActive(i);
    if (i === 0) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const el = document.getElementById(sections[i]!.id);
    if (el) {
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - LAND_TOP);
      window.scrollTo({ top, behavior: "smooth" });
    }
  };

  return (
    <nav className="dock" data-shown={shown ? "true" : "false"} aria-label="Sections">
      <div ref={rowRef} className="dock-switch">
        <span
          className="dock-thumb"
          data-placed={box !== null ? "true" : undefined}
          style={box ? { width: box.w, transform: `translate3d(${box.x}px, 0, 0)` } : undefined}
          aria-hidden="true"
        />
        {sections.map((sec, i) => (
          <button
            key={sec.id}
            type="button"
            className="dock-chip"
            aria-current={i === active ? "true" : undefined}
            onClick={() => jumpTo(i)}
          >
            {sec.label}
          </button>
        ))}
      </div>
    </nav>
  );
}
