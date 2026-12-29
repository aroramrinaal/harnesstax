/** Harness, lab and provider marks. A one-colour mark is drawn as a CSS mask in the text colour, so it shows on black. */
import amazon from "../logos/amazon-color.svg";
import antigravity from "../logos/antigravity-color.svg";
import claudeCode from "../logos/claude-code-color.svg";
import claude from "../logos/claude-color.svg";
import codex from "../logos/codex-color.svg";
import deepseek from "../logos/deepseek-color.svg";
import fireworks from "../logos/fireworks-color.svg";
import gemini from "../logos/gemini-color.svg";
import gemma from "../logos/gemma-color.svg";
import hunyuan from "../logos/hunyuan-color.svg";
import inclusionai from "../logos/inclusionai.svg";
import kimi from "../logos/kimi.svg";
import longcat from "../logos/longcat-color.svg";
import meta from "../logos/meta-color.svg";
import minimax from "../logos/minimax-color.svg";
import mistral from "../logos/mistral-color.svg";
import nvidia from "../logos/nvidia-color.svg";
import openai from "../logos/openai.svg";
import opencodeGo from "../logos/opencode-go.svg";
import opencode from "../logos/opencode.svg";
import openrouter from "../logos/openrouter-color.svg";
import qwen from "../logos/qwen-color.svg";
import reflection from "../logos/reflection-color.svg";
import sarvam from "../logos/sarvam.svg";
import spacexsi from "../logos/spacexsi.svg";
import stepfun from "../logos/stepfun.svg";
import subquadratic from "../logos/subquadratic-color.svg";
import thinkingmachines from "../logos/thinkingmachines-color.svg";
import tinker from "../logos/tinker-color.svg";
import upstage from "../logos/upstage-color.svg";
import xiaomi from "../logos/xiaomi-color.svg";
import zai from "../logos/zai.svg";

export interface Logo {
  src: string;
  mono: boolean;
}

const color = (src: string): Logo => ({ src, mono: false });
const mono = (src: string): Logo => ({ src, mono: true });

/** The harnesses that have a logo, by the name the reports give them. */
const HARNESS_LOGOS: Record<string, Logo> = {
  "Claude Code": color(claudeCode),
  Codex: color(codex),
  Antigravity: color(antigravity),
};

/** The lab behind a model, by what its short name starts with. */
const MODEL_LOGOS: [RegExp, Logo][] = [
  [/^claude/, color(claude)],
  [/^(gpt|codex|o[134]\b)/, mono(openai)],
  [/^gemini/, color(gemini)],
  [/^gemma/, color(gemma)],
  [/^deepseek/, color(deepseek)],
  [/^kimi/, mono(kimi)],
  [/^minimax/, color(minimax)],
  [/^step/, mono(stepfun)],
  [/^sarvam/, mono(sarvam)],
  [/^glm/, mono(zai)],
  [/^inkling/, color(thinkingmachines)],
  [/^(qwen|qwq)/, color(qwen)],
  [/^(hunyuan|hy\d)/, color(hunyuan)],
  [/^mimo/, color(xiaomi)],
  [/^(ergo|nova)/, color(amazon)],
  [/^(muse|llama)/, color(meta)],
  [/^solar/, color(upstage)],
  [/^(ling|ring|ming)/, mono(inclusionai)],
  [/^beam/, color(reflection)],
  [/^grok/, mono(spacexsi)],
  [/^nemotron/, color(nvidia)],
  [/^longcat/, color(longcat)],
  [/^[a-z]*(s|x|sh)tral\b/, color(mistral)],
  [/^subq/, color(subquadratic)],
];

/** The providers MCA can use, by the id it logs. */
const PROVIDERS: Record<string, { name: string; logo: Logo }> = {
  anthropic: { name: "Anthropic", logo: color(claude) },
  deepseek: { name: "DeepSeek", logo: color(deepseek) },
  fireworks: { name: "Fireworks", logo: color(fireworks) },
  gemini: { name: "Gemini", logo: color(gemini) },
  minimax: { name: "MiniMax", logo: color(minimax) },
  openai: { name: "OpenAI", logo: mono(openai) },
  opencode: { name: "OpenCode", logo: mono(opencode) },
  "opencode-go": { name: "OpenCode Go", logo: mono(opencodeGo) },
  openrouter: { name: "OpenRouter", logo: color(openrouter) },
  sarvam: { name: "Sarvam", logo: mono(sarvam) },
  stepfun: { name: "StepFun", logo: mono(stepfun) },
  tinker: { name: "Tinker", logo: color(tinker) },
};

export function harnessLogo(name: string): Logo | null {
  return Object.hasOwn(HARNESS_LOGOS, name) ? HARNESS_LOGOS[name]! : null;
}

export function modelLogo(shortName: string): Logo | null {
  const name = shortName.toLowerCase();
  return MODEL_LOGOS.find(([starts]) => starts.test(name))?.[1] ?? null;
}

/** A provider this list does not know, such as a self-hosted one, keeps the id it was logged with. */
export function providerInfo(id: string): { name: string; logo: Logo | null } {
  return Object.hasOwn(PROVIDERS, id) ? PROVIDERS[id]! : { name: id, logo: null };
}
