import { harnessColor } from "../lib/harnesses";
import { harnessLogo } from "../lib/logos";
import { LogoMark } from "./ModelName";

/** A harness's logo, or its colour as a dot when it has none. Both fill the same box, so names line up. */
export function HarnessMark({ name }: { name: string }) {
  const logo = harnessLogo(name);
  return (
    <span className="harness-mark" aria-hidden="true">
      {logo ? <LogoMark logo={logo} /> : <span className="dot-brand" style={{ background: harnessColor(name) }} />}
    </span>
  );
}
