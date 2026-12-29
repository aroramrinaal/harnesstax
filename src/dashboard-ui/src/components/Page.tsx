import type { ReactNode } from "react";
import { CoinMark } from "./CoinMark";
import { SectionDock, type DockSection } from "./SectionDock";

interface PageProps {
  /** What stands opposite the wordmark. */
  bar: ReactNode;
  /** The sections the phone dock lists. Memoize it: a new array measures the page again. */
  sections: DockSection[];
  /** Drawn over the page, such as an open inspector. */
  overlay?: ReactNode;
  children: ReactNode;
}

/** The frame both pages share: top bar, phone dock and the centred column. */
export function Page({ bar, sections, overlay, children }: PageProps) {
  return (
    <div className="page">
      <HatchPattern />
      <header className="topbar">
        <h1>
          <CoinMark />
          HarnessTax
        </h1>
        {bar}
      </header>
      <SectionDock sections={sections} revealAfter="hero-total" />
      <main className="wrap">{children}</main>
      {overlay}
    </div>
  );
}

/** The fill of the "other" group in charts: styles refer to it as `url(#hatch)`. */
function HatchPattern() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className="hatch-bg" width="5" height="5" />
          <rect className="hatch-line" width="1.5" height="5" />
        </pattern>
      </defs>
    </svg>
  );
}
