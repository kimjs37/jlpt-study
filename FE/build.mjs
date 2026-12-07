import { cp, rm, unlink } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const outdir = fileURLToPath(new URL("../dist/", import.meta.url));
const apiUrl = process.env.PUBLIC_JLPT_API_URL || process.env.VITE_JLPT_API_URL || "";
const assetName = "./assets/[name]-[hash].[ext]";

await rm(outdir, { recursive: true, force: true });
const result = await Bun.build({
  entrypoints: [fileURLToPath(new URL("./index.html", import.meta.url))],
  outdir,
  target: "browser",
  format: "esm",
  splitting: true,
  minify: true,
  env: "disable",
  define: {
    "process.env.PUBLIC_JLPT_API_URL": JSON.stringify(apiUrl),
    "process.env.NODE_ENV": '"production"',
  },
  naming: { entry: assetName, chunk: assetName, asset: assetName },
  publicPath: "./",
});

// Bun emits HTML alongside its assets. Publish the page one directory above them.
const page = result.outputs.find(output => output.path.endsWith(".html"));
if (!page) throw new Error("Bun did not generate an HTML entry point.");
let html = await page.text();
for (const output of result.outputs) {
  if (output === page) continue;
  const name = relative(outdir, output.path).replaceAll("\\", "/");
  const filename = name.split("/").at(-1);
  html = html.replaceAll(`"./${filename}"`, `"./${name}"`);
}
await Bun.write(new URL("../dist/index.html", import.meta.url), html);
await unlink(page.path);
await cp(new URL("./public/", import.meta.url), outdir, { recursive: true });
