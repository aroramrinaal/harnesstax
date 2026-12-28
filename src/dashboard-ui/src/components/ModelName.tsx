import { Fragment } from "react";
import { modelShort, plural } from "../lib/format";
import { modelLogo, providerInfo, type Logo } from "../lib/logos";
import type { ModelUse } from "../types";

export function LogoMark({ logo }: { logo: Logo }) {
  if (!logo.mono) return <img className="logo-mark" src={logo.src} alt="" />;
  const mask = `url("${logo.src.replace(/"/g, "%22")}")`;
  return <span className="logo-mark mono" style={{ maskImage: mask, WebkitMaskImage: mask }} aria-hidden="true" />;
}

/** The id exactly as the log has it, and who served it: what a hover shows. */
export function modelTitle({ model, provider }: ModelUse): string {
  return provider ? `${model} · ${providerInfo(provider).name}` : model;
}

function ModelLabel({ use }: { use: ModelUse }) {
  const short = modelShort(use.model);
  const logo = modelLogo(short);
  return (
    <span className="model-label">
      {logo && <LogoMark logo={logo} />}
      <span className="truncate">{short}</span>
    </span>
  );
}

function ViaProvider({ id }: { id: string }) {
  const { name, logo } = providerInfo(id);
  return (
    <span className="model-via">
      <span className="via-word">via</span>
      {logo && <LogoMark logo={logo} />}
      <span className="via-name">{name}</span>
    </span>
  );
}

/** "model via provider", each with its mark; the model alone when the log names no provider. */
export function ModelName({ use }: { use: ModelUse }) {
  return (
    <span className="model-name" title={modelTitle(use)}>
      <ModelLabel use={use} />
      {use.provider && <ViaProvider id={use.provider} />}
    </span>
  );
}

const ROLES = [
  { key: "main", heading: "Main agent", tag: "main" },
  { key: "subagent", heading: "Subagents", tag: "subagents" },
  { key: "auxiliary", heading: "Compaction", tag: "compaction" },
] as const;

/** One model from one provider. */
export const modelKey = (use: ModelUse) => `${use.provider} ${use.model}`;

/** A session's models under who ran them. One that the main agent and subagents both ran is under each, with its calls there. */
function ModelsByRole({ uses }: { uses: ModelUse[] }) {
  return (
    <span className="model-pop">
      {ROLES.map(({ key, heading }) => {
        const ran = uses.filter((use) => use.roles[key]).sort((a, b) => b.roles[key]! - a.roles[key]!);
        if (ran.length === 0) return null;
        return (
          <Fragment key={key}>
            <span className="model-pop-head">{heading}</span>
            <span className="model-pop-head right">Calls</span>
            {ran.map((use) => (
              <Fragment key={modelKey(use)}>
                <ModelName use={use} />
                <span className="model-pop-agents">
                  {key === "subagent" &&
                    Object.entries(use.subagents).map(([type, n]) => `${n} ${type}`).join(", ")}
                </span>
                <span className="right">{use.roles[key]!.toLocaleString("en-US")}</span>
              </Fragment>
            ))}
          </Fragment>
        );
      })}
    </span>
  );
}

/** A table cell: the main agent's model, and a chip that counts the session's other models and lists them all on hover. */
export function ModelCell({ uses }: { uses: ModelUse[] }) {
  const first = uses[0];
  if (!first) return <>—</>;
  const others = uses.length - 1;
  return (
    <span className="model-col">
      <span className="model-cell">
        <ModelName use={first} />
        {others > 0 && (
          <span className="model-more">
            +{plural(others, "model")}
            <ModelsByRole uses={uses} />
          </span>
        )}
      </span>
    </span>
  );
}

/** Every model as a tag, which says who ran it when they did not all have the same part in the session. */
export function ModelTags({ uses }: { uses: ModelUse[] }) {
  const part = (use: ModelUse) => ROLES.filter(({ key }) => use.roles[key]).map(({ tag }) => tag).join(" + ");
  const mixed = new Set(uses.map(part)).size > 1;
  return (
    <div className="model-tags">
      {uses.map((use) => (
        <span key={modelKey(use)} className="tag-mono model-tag">
          <ModelName use={use} />
          {mixed && <span className="model-part">{part(use)}</span>}
        </span>
      ))}
    </div>
  );
}
