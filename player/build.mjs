import { build, context } from "esbuild";
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = "../worker/public";
copyFileSync(require.resolve("hls.js/dist/hls.min.js"), `${out}/hls.min.js`);

const options = {
  entryPoints: ["src/player.ts"],
  outfile: `${out}/player.js`,
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020"],
  logLevel: "info",
};

if (process.argv.includes("--watch")) await (await context(options)).watch();
else await build(options);
