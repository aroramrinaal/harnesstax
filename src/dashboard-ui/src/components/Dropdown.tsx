import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
  dot?: string;
  /** Drawn in place of `label`, which still names the option for type-ahead and screen readers. */
  content?: ReactNode;
  meta?: string;
}

interface DropdownProps<T extends string> {
  label: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  align?: "left" | "right";
}

/**
 * WAI-ARIA listbox dropdown modeled directly on /tokens Dropdown.
 * Supports arrow keys, Home/End, type-ahead, Escape, and outside pointer dismiss.
 */
export function Dropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  align = "right",
}: DropdownProps<T>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selected = Math.max(0, options.findIndex((o) => o.value === value));
  const current = options[selected];

  const show = (index = selected) => {
    setActive(index);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  const pick = (index: number) => {
    const opt = options[index];
    if (opt) onChange(opt.value);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onKey = (event: KeyboardEvent) => {
    const last = options.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => (open ? setActive((i) => Math.min(last, i + 1)) : show()),
      ArrowUp: () => (open ? setActive((i) => Math.max(0, i - 1)) : show()),
      Home: () => { if (open) setActive(0); },
      End: () => { if (open) setActive(last); },
      Enter: () => (open ? pick(active) : show()),
      " ": () => (open ? pick(active) : show()),
      Escape: () => { if (open) close(); },
      Tab: () => { if (open) close(false); },
    };
    const run = keys[event.key];
    if (run) {
      if (event.key !== "Tab") event.preventDefault();
      run();
      return;
    }
    if (event.key.length === 1 && /\S/.test(event.key)) {
      const now = Date.now();
      typed.current = {
        text: (now - typed.current.at < 600 ? typed.current.text : "") + event.key.toLowerCase(),
        at: now,
      };
      const match = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (match >= 0) (open ? setActive : show)(match);
    }
  };

  return (
    <div className="dd" ref={root}>
      <button
        ref={button}
        type="button"
        className="dd-btn"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => (open ? close() : show())}
        onKeyDown={onKey}
      >
        {current?.dot && <span className="dot-brand" style={{ background: current.dot }} aria-hidden="true" />}
        <span className="dd-val">{current?.content ?? current?.label ?? ""}</span>
        <svg className={`dd-chev${open ? " open" : ""}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          className={`dd-list${align === "left" ? " align-left" : ""}`}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-opt-${active}`}
          onKeyDown={onKey}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === selected}
              aria-label={o.content ? `${o.label}${o.meta ? `, ${o.meta}` : ""}` : undefined}
              className={`dd-opt${i === active ? " active" : ""}`}
              onPointerMove={() => setActive(i)}
              onClick={() => pick(i)}
            >
              {o.dot && <span className="dot-brand" style={{ background: o.dot }} aria-hidden="true" />}
              <span className="dd-val">{o.content ?? o.label}</span>
              {o.meta && <span className="dd-meta">{o.meta}</span>}
              <svg className="dd-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                {i === selected && <path d="m2.5 6.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.5" />}
              </svg>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
