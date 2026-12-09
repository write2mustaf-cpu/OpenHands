#!/usr/bin/env node

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

import {
  bumpVersion,
  readVersionState,
  validateVersionState,
} from "./lib/app-version.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function usage() {
  console.log(`Usage: node scripts/bump-app-version.mjs [patch|minor|major] [options]

Options:
  --version <x.y.z>   Set an explicit stable version
  --version-code <n>  Override the computed Android versionCode
  --dry-run           Print the next version without writing files
  --check             Verify package, lockfile, defaults, and Android agree
  -h, --help          Show this help`);
}

function parseArgs(argv) {
  const options = { part: "patch", dryRun: false, check: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--check") options.check = true;
    else if (arg === "-h" || arg === "--help") options.help = true;
    else if (arg === "--version") options.version = argv[++index];
    else if (arg === "--version-code") {
      options.versionCode = Number(argv[++index]);
      if (!Number.isInteger(options.versionCode) || options.versionCode < 1) {
        throw new Error("--version-code must be a positive integer");
      }
    } else if (["patch", "minor", "major"].includes(arg)) options.part = arg;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function printState(label, state) {
  console.log(`${label}: ${state.packageVersion}`);
  console.log(`  package-lock: ${state.packageLockVersion}`);
  console.log(`  config/defaults: ${state.defaultsVersion}`);
  console.log(`  release-please: ${state.releasePleaseVersion}`);
  console.log(
    `  Android: ${state.androidVersionName} (${state.androidVersionCode})`,
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }

  if (options.check) {
    const state = await readVersionState(root);
    const errors = validateVersionState(state);
    printState("Current version", state);
    if (errors.length > 0) {
      console.error(`\nVersion check failed:\n- ${errors.join("\n- ")}`);
      process.exitCode = 1;
      return;
    }
    console.log("\nVersion check passed.");
    return;
  }

  const result = await bumpVersion(root, options);
  if (options.dryRun) {
    printState("Current version", result.previous);
    printState("Next version", result.next);
    console.log("\nDry run only; no files were written.");
    return;
  }

  printState("Previous version", result.previous);
  printState("Next version", result.next);
  console.log(
    "\nUpdated package.json, package-lock.json, config/defaults.json, .release-please-manifest.json, README tags, and android/app/build.gradle.",
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
