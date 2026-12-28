import { useRef } from "react";
import { useThumb } from "../hooks/useThumb";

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
 */
export function SegmentedSwitch<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: SegmentedSwitchProps<T>) {
  const rowRef = useRef<HTMLDivElement>(null);
  const activeIdx = Math.max(0, options.findIndex((o) => o.value === value));
  const thumb = useThumb(rowRef, activeIdx, options);

  return (
    <div ref={rowRef} className={`seg-switch ${className}`.trim()} role="group" aria-label={label}>
      <span className="seg-thumb" {...thumb} aria-hidden="true" />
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
