import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const output = "dist/addon";
rmSync(output, {recursive: true, force: true});
mkdirSync(output, {recursive: true});
cpSync("public", output, {recursive: true});
cpSync("LICENSE", join(output, "LICENSE"));
cpSync("NOTICE", join(output, "NOTICE"));
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve("esbuild/package.json")), "bin/esbuild");
execFileSync(cli, ["src/background.ts", "src/settings.ts", "src/options-page.ts", "src/progress-page.ts", "--bundle", "--platform=browser",
  "--format=iife", "--target=firefox115", "--outdir=" + output, "--metafile=dist/inputs.json"], {stdio: "inherit"});

// Include licenses only for packages contributing code to the extension.
const packages = new Set();
for (const input of Object.keys(JSON.parse(readFileSync("dist/inputs.json")).inputs)) {
  const match = input.match(/^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//);
  if (match) packages.add(match[1]);
}
const notices = [...packages].sort().map(folder => {
  const pkg = JSON.parse(readFileSync(join(folder, "package.json")));
  const license = pkg.name === "tslib" ? "LICENSE.txt" : "LICENSE";
  const notice = pkg.name === "tslib" ? readFileSync(join(folder, "CopyrightNotice.txt"), "utf8") : "";
  return pkg.name + " " + pkg.version + "\n" + readFileSync(join(folder, license), "utf8") + "\n" + notice;
});
writeFileSync(join(output, "THIRD-PARTY.txt"), notices.join("\n\n"));
