import { modelShort } from "../format";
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

export function ProviderName({ id }: { id: string }) {
  const { name, logo } = providerInfo(id);
  return (
    <span className="provider-name">
      {logo && <LogoMark logo={logo} />}
      <span>{name}</span>
    </span>
  );
}

/** A model's lab mark and short name, then its provider when the log names one. */
export function ModelName({ use }: { use: ModelUse }) {
  const short = modelShort(use.model);
  const logo = modelLogo(short);
  return (
    <span className="model-name" title={modelTitle(use)}>
      {logo && <LogoMark logo={logo} />}
      <span className="truncate">{short}</span>
      {use.provider && <ProviderName id={use.provider} />}
    </span>
  );
}

/** A table cell: the most called model, and how many more there are. */
export function ModelCell({ uses }: { uses: ModelUse[] }) {
  const [first, ...rest] = uses;
  if (!first) return <>—</>;
  return (
    <span className="model-cell">
      <ModelName use={first} />
      {rest.length > 0 && (
        <span className="model-more" title={rest.map(modelTitle).join("\n")}>
          +{rest.length}
        </span>
      )}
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
