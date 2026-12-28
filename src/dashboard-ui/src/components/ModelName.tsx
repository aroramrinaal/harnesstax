import { modelShort, plural } from "../format";
import { modelLogo, providerInfo, type Logo } from "../logos";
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

/** A table cell: the most called model, and a chip that counts the session's other models and lists them all on hover. */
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
            <span className="model-pop">
              <span className="model-pop-head">
                <span>Models used</span>
                <span>Calls</span>
              </span>
              {uses.map((use) => (
                <span key={`${use.provider} ${use.model}`} className="model-pop-row">
                  <ModelName use={use} />
                  <span>{use.calls.toLocaleString("en-US")}</span>
                </span>
              ))}
            </span>
          </span>
        )}
      </span>
    </span>
  );
}

export function ModelTags({ uses }: { uses: ModelUse[] }) {
  return (
    <div className="model-tags">
      {uses.map((use) => (
        <span key={`${use.provider} ${use.model}`} className="tag-mono">
          <ModelName use={use} />
        </span>
      ))}
    </div>
  );
}
