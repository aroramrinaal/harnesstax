import { Dropdown } from "../components/Dropdown";
import { SegmentedSwitch } from "../components/SegmentedSwitch";
import { dollars } from "../lib/format";
import type { HarnessChoice } from "../types";

interface HarnessPickerProps {
  choices: HarnessChoice[];
  active: HarnessChoice;
  onSelect: (key: string) => void;
}

/** The most choices a switch has room for; more go in a dropdown. */
const SWITCH_LIMIT = 4;

export function HarnessPicker({ choices, active, onSelect }: HarnessPickerProps) {
  const only = choices.length === 1 ? choices[0]! : null;
  if (only) {
    if (only.key === "all") return null; // no sessions at all
    return (
      <div className="single-tag" aria-label={`Harness: ${only.name}`}>
        <span className="dot-brand" style={{ background: only.color }} aria-hidden="true" />
        <span>{only.name}</span>
      </div>
    );
  }

  const dotOf = (c: HarnessChoice) => (c.key === "all" ? undefined : c.color);
  if (choices.length <= SWITCH_LIMIT) {
    return (
      <SegmentedSwitch
        label="Filter by harness"
        value={active.key}
        onChange={onSelect}
        className="hero-switch"
        options={choices.map((c) => ({ value: c.key, label: c.key === "all" ? "All" : c.name, dot: dotOf(c) }))}
      />
    );
  }
  return (
    <Dropdown
      label="Harness"
      value={active.key}
      onChange={onSelect}
      options={choices.map((c) => ({ value: c.key, label: c.name, dot: dotOf(c), meta: dollars(c.sum.total) }))}
    />
  );
}
