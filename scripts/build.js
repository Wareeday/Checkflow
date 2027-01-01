import { build } from "esbuild";
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
} from "node:fs";
import { page } from "../src/page.js";
const text = (f) => read(f, "utf8");
for (const dir of ["dist", "extension/out"])
  mkdirSync(dir, { recursive: true });
const bundle = await build({
  entryPoints: ["web/app.js"],
  bundle: true,
  write: false,
  minify: true,
  platform: "browser",
  target: "es2022",
  legalComments: "inline",
});
const notices = ["yaml", "picomatch"]
  .map((pkg) => text("node_modules/" + pkg + "/LICENSE"))
  .join("\n");
const template = text("web/index.html")
  .replace(
    "</html>",
    () => "<!--\n" + notices.replaceAll("--", "- -") + "\n-->\n</html>",
  )
  .replace("CF_CSS", () => text("web/style.css"))
  .replace("CF_JS", () =>
    bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"),
  );
write("dist/template.html", template);
write("dist/index.html", page(template, null));
write("extension/out/template.html", template);

await build({
  entryPoints: ["extension/main.js"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["vscode"],
  outfile: "extension/out/main.cjs",
});
