import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../harnesstax/dashboard_assets");
mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: [resolve(here, "src/main.tsx")],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020"],
  outfile: resolve(outDir, "bundle.js"),
  loader: { ".css": "css", ".woff2": "dataurl", ".svg": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
});

console.log(`Built dashboard bundle -> ${outDir}/bundle.{js,css}`);
