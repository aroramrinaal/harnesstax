import { dollars, plural, shortNumber, toolLabel } from "../lib/format";
import type { CostliestOutput, SessionTools } from "../types";

/** The tool outputs that cost the most, with how many later calls sent each one again. */
export function CostliestOutputs({ outputs, tools }: { outputs: CostliestOutput[]; tools: SessionTools }) {
  return (
    <section id="outputs" className="section" aria-labelledby="outputs-title">
      <div className="sec-head">
        <h2 id="outputs-title" className="sec-title">
          Costliest outputs
          {tools.outputs > 0 && (
            <span className="sec-sub stat-strip">
              <span>{plural(tools.outputs, "output")}</span>
              <span>{tools.mean_sends.toFixed(1)}× avg re-sends</span>
            </span>
          )}
        </h2>
      </div>

      <div className="tk-table outputs-table">
        <div className="tk-thead">
          <span>Tool &amp; output</span>
          <span className="right">Size</span>
          <span className="right">Re-sent</span>
          <span className="right">Cost</span>
        </div>

        <ol className="tk-rows">
          {outputs.map((o, i) => (
            <li key={i} className="mrow outputs-row">
              <span className="output-label" title={o.label}>
                <b>{toolLabel(o.tool)}</b>
                {o.label}
              </span>
              <span className="mono-dim right">{shortNumber(o.tokens)} tok</span>
              <span className="right">
                <span className="sends-pill">{Math.round(o.sends)}×</span>
              </span>
              <span className="mono-strong right">{dollars(o.cost)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
