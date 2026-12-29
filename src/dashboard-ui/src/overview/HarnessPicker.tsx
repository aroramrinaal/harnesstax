import { Dropdown } from "../components/Dropdown";
import { HarnessMark } from "../components/HarnessMark";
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
        <HarnessMark name={only.name} />
        <span>{only.name}</span>
      </div>
    );
  }

  const iconOf = (c: HarnessChoice) => (c.key === "all" ? undefined : <HarnessMark name={c.name} />);
  if (choices.length <= SWITCH_LIMIT) {
    return (
      <SegmentedSwitch
        label="Filter by harness"
        value={active.key}
        onChange={onSelect}
        className="hero-switch"
        options={choices.map((c) => ({ value: c.key, label: c.key === "all" ? "All" : c.name, icon: iconOf(c) }))}
      />
    );
  }
  return (
    <Dropdown
      label="Harness"
      value={active.key}
      onChange={onSelect}
      options={choices.map((c) => ({ value: c.key, label: c.name, icon: iconOf(c), meta: dollars(c.sum.total) }))}
    />
  );
}
