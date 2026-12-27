import { useLayoutEffect, useRef, useState } from "react";

export interface SwitchOption<T extends string> {
  value: T;
  label: string;
  dot?: string;
}

interface SegmentedSwitchProps<T extends string> {
  label: string;
  value: T;
  options: SwitchOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Sliding-thumb segmented control inspired by /tokens viewSwitch.
 * Measures the active button box so variable-width labels (e.g. All / Claude Code / Codex / MCA)
 * always sit squarely over the sliding thumb without jitter.
 */
export function SegmentedSwitch<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: SegmentedSwitchProps<T>) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  const activeIdx = Math.max(0, options.findIndex((o) => o.value === value));

  useLayoutEffect(() => {
    const place = () => {
      const btn = rowRef.current?.querySelectorAll<HTMLButtonElement>("button")[activeIdx];
      if (btn) setBox({ x: btn.offsetLeft, w: btn.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    if (rowRef.current) ro.observe(rowRef.current);
    return () => ro.disconnect();
  }, [activeIdx, options]);

  return (
    <div ref={rowRef} className={`seg-switch ${className}`.trim()} role="group" aria-label={label}>
      <span
        className="seg-thumb"
        data-placed={box !== null ? "true" : undefined}
        style={box ? { width: box.w, transform: `translate3d(${box.x}px, 0, 0)` } : undefined}
        aria-hidden="true"
      />
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className="seg-chip"
          aria-pressed={value === opt.value}
          onClick={() => {
            if (opt.value !== value) onChange(opt.value);
          }}
        >
          {opt.dot && <span className="dot-brand" style={{ background: opt.dot }} aria-hidden="true" />}
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}
