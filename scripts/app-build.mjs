#!/usr/bin/env node
// Applies named edits to an APK, then rebuilds, aligns and signs it.
// Usage: node scripts/app-build.mjs <in.apk> <workdir> [--label "..."] [--version-name x] [--version-code n] [--replace file=search=>replacement]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [input, work, ...rest] = process.argv.slice(2);
if (!input || !work) {
  console.error("usage: app-build.mjs <in.apk> <workdir> [edits]");
  process.exit(2);
}
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, "")] = rest[i + 1];

const decoded = path.join(work, "decoded");
execFileSync("java", ["-jar", `${process.env.HOME}/tools/apktool.jar`, "d", "-f", "-o", decoded, input], { stdio: "ignore" });

if (args.label) {
  const file = path.join(decoded, "res/values/strings.xml");
  writeFileSync(file, readFileSync(file, "utf8").replace(/(<string name="app_name">).*?(<\/string>)/, `$1${args.label}$2`));
}
if (args["version-name"] || args["version-code"]) {
  const yml = path.join(decoded, "apktool.yml");
  let text = readFileSync(yml, "utf8");
  if (args["version-name"]) text = text.replace(/versionName: .*/, `versionName: '${args["version-name"]}'`);
  if (args["version-code"]) text = text.replace(/versionCode: .*/, `versionCode: '${args["version-code"]}'`);
  writeFileSync(yml, text);
  const manifest = path.join(decoded, "AndroidManifest.xml");
  let xml = readFileSync(manifest, "utf8");
  if (args["version-name"]) xml = xml.replace(/android:versionName="[^"]*"/, `android:versionName="${args["version-name"]}"`);
  if (args["version-code"]) xml = xml.replace(/android:versionCode="[^"]*"/, `android:versionCode="${args["version-code"]}"`);
  writeFileSync(manifest, xml);
}
for (const [file, spec] of Object.entries(args)) {
  if (!["replace", "label", "version-name", "version-code"].includes(file)) {
    const [search, replacement] = spec.split("=>");
    const target = path.join(decoded, file);
    writeFileSync(target, readFileSync(target, "utf8").split(search).join(replacement));
  }
}
execFileSync(path.join(import.meta.dirname, "apk-tool.sh"), [input, work], {
  stdio: "inherit",
  env: { ...process.env, APK_TOOL_REUSE: decoded },
});
console.log(`built ${path.join(work, "signed.apk")}`);
