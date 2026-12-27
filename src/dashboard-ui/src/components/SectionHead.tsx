import type { HarnessChoice } from "../types";

interface SectionHeadProps {
  id: string;
  title: string;
  choices?: HarnessChoice[];
  selected?: string;
  onSelect?: (key: string) => void;
}

export function SectionHead({ id, title, choices, selected, onSelect }: SectionHeadProps) {
  return (
    <div className="head">
      <h2 id={`${id}-title`}>{title}</h2>
      {choices && choices.length > 1 && onSelect && (
        <span className="pick">
          <select
            id={`${id}-pick`}
            aria-label={`${title}: harness`}
            value={selected}
            onChange={(e) => onSelect(e.target.value)}
          >
            {choices.map((c) => (
              <option key={c.key} value={c.key}>{c.name}</option>
            ))}
          </select>
        </span>
      )}
    </div>
  );
}
