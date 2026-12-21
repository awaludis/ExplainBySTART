// Membangun index.html tunggal: kode aplikasi + Claude SDK digabung ke dalam satu file.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const result = await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2020",
  minify: true,
  write: false,
  legalComments: "none",
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync("src/template.html", "utf8").replace("/*APP_BUNDLE*/", () => js);
writeFileSync("index.html", html);
console.log(`index.html dibuat (${(html.length / 1024).toFixed(0)} KB)`);
