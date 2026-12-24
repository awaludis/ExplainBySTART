// Membangun index.html tunggal: kode aplikasi + Claude SDK digabung ke dalam satu file.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

// Safari iPhone sebelum iOS 16.4 tidak mendukung regex "lookbehind" (?<=...).
// SDK memakainya di satu tempat; kita ganti dengan regex setara tanpa lookbehind.
const safariRegexFix = {
  name: "safari-regex-fix",
  setup(b) {
    b.onLoad({ filter: /@anthropic-ai[\\/]sdk[\\/]internal[\\/]utils[\\/]path\.mjs$/ }, (args) => {
      let src = readFileSync(args.path, "utf8");
      const before = src;
      src = src
        .replace(
          "/(?<=^|\\/)(?:\\.|%2e){1,2}(?:;[^/]*)?(?=\\/|$)/gi",
          "/(^|\\/)((?:\\.|%2e){1,2}(?:;[^/]*)?)(?=\\/|$)/gi"
        )
        .replace("start: match.index,", "start: match.index + match[1].length,")
        .replace("length: match[0].length,", "length: match[2].length,")
        .replace('error: `Value "${match[0]}"', 'error: `Value "${match[2]}"');
      if (src === before || src.includes("(?<=")) throw new Error("safari-regex-fix: pola regex SDK berubah, periksa path.mjs");
      return { contents: src, loader: "js" };
    });
  },
};

const result = await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020", "safari15", "ios15"],
  minify: true,
  write: false,
  legalComments: "none",
  loader: { ".gs": "text" },
  plugins: [safariRegexFix],
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync("src/template.html", "utf8").replace("/*APP_BUNDLE*/", () => js);
writeFileSync("index.html", html);
console.log(`index.html dibuat (${(html.length / 1024).toFixed(0)} KB)`);
