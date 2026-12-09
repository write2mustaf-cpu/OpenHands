#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  access,
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import process from "node:process";

import {
  bumpVersion,
  readVersionState,
  validateVersionState,
} from "./lib/app-version.mjs";
import {
  ANDROID_PACKAGE_NAME,
  androidBuildTask,
  findApk,
  normalizeCertificateFingerprint,
  parseAaptBadging,
  parseApkSignerSha256,
  parseReleaseArgs,
  validateReleaseSigning,
} from "./lib/android-release.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const androidDir = join(root, "android");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const gradle = process.platform === "win32" ? "gradlew.bat" : "./gradlew";

function run(command, args, cwd) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} exited with ${result.status}`,
    );
  }
}

async function verifyApk(apk, state) {
  const tools = await resolveBuildTools();
  const signature = capture(
    tools.apksigner,
    ["verify", "--print-certs", apk],
    root,
  );
  const signerSha256 = parseApkSignerSha256(signature);
  const pinnedFingerprint = process.env.ANDROID_CERT_SHA256;
  if (
    pinnedFingerprint &&
    normalizeCertificateFingerprint(pinnedFingerprint) !== signerSha256
  ) {
    throw new Error(
      `APK signer ${signerSha256} does not match ANDROID_CERT_SHA256 ${pinnedFingerprint}.`,
    );
  }

  const badging = parseAaptBadging(
    capture(tools.aapt, ["dump", "badging", apk], root),
  );

  if (badging.packageName !== ANDROID_PACKAGE_NAME) {
    throw new Error(
      `APK package is ${badging.packageName}, expected ${ANDROID_PACKAGE_NAME}`,
    );
  }
  if (badging.versionCode !== state.androidVersionCode) {
    throw new Error(
      `APK versionCode is ${badging.versionCode}, expected ${state.androidVersionCode}`,
    );
  }
  if (badging.versionName !== state.packageVersion) {
    throw new Error(
      `APK versionName is ${badging.versionName}, expected ${state.packageVersion}`,
    );
  }

  console.log(
    `Verified ${badging.packageName} ${badging.versionName} (${badging.versionCode}) and its signature.`,
  );
  console.log(`Signer SHA-256: ${signerSha256}`);

  return { ...badging, signerSha256, buildToolsVersion: tools.version };
}

async function resolveBuildTools() {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  if (!sdk) {
    throw new Error("ANDROID_HOME or ANDROID_SDK_ROOT must be set.");
  }

  const buildToolsRoot = join(sdk, "build-tools");
  const versions = (await readdir(buildToolsRoot))
    .filter((version) => /^\d+\.\d+\.\d+$/.test(version))
    .sort(compareBuildToolVersions)
    .reverse();

  for (const version of versions) {
    const directory = join(buildToolsRoot, version);
    try {
      await Promise.all([
        access(join(directory, "apksigner")),
        access(join(directory, "aapt")),
      ]);
      return {
        version,
        apksigner: join(directory, "apksigner"),
        aapt: join(directory, "aapt"),
      };
    } catch {
      // Try the next installed build-tools version.
    }
  }

  throw new Error(`No apksigner/aapt found under ${buildToolsRoot}.`);
}

function compareBuildToolVersions(left, right) {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] - rightParts[index];
    }
  }
  return 0;
}

function capture(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed:
${result.stderr || result.stdout}`,
    );
  }
  return result.stdout.trim();
}

async function sha256(path) {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

async function publishApk(
  apk,
  state,
  buildType,
  publishDir,
  verification,
  provenance,
) {
  const outputDir = resolve(publishDir);
  await mkdir(outputDir, { recursive: true });

  const versionedName = `OpenHands-Agent-Canvas-${state.packageVersion}-${buildType}.apk`;
  const latestName = `latest-${buildType}.apk`;
  const versionedPath = join(outputDir, versionedName);
  const latestPath = join(outputDir, latestName);
  await copyFile(apk, versionedPath);
  await copyFile(apk, latestPath);

  const digest = await sha256(versionedPath);
  await writeFile(
    join(outputDir, "SHA256SUMS.txt"),
    `${digest}  ${versionedName}\n${digest}  ${latestName}\n`,
  );
  await writeFile(
    join(outputDir, "release.json"),
    `${JSON.stringify(
      {
        version: state.packageVersion,
        versionCode: state.androidVersionCode,
        buildType,
        packageName: ANDROID_PACKAGE_NAME,
        apk: versionedName,
        sha256: digest,
        signerSha256: verification.signerSha256,
        buildTools: verification.buildToolsVersion,
        gitCommit: provenance.gitCommit,
        gitDirty: provenance.gitDirty,
        nodeVersion: process.version,
        builtAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );

  console.log(`\nPublished ${versionedPath}`);
  console.log(`SHA-256: ${digest}`);
}

function readProvenance() {
  const git = (args) => {
    try {
      return capture("git", args, root);
    } catch {
      return null;
    }
  };
  const gitCommit = git(["rev-parse", "HEAD"]);
  const status = git(["status", "--porcelain"]);
  return {
    gitCommit,
    gitDirty: status === null ? null : status.length > 0,
  };
}

async function main() {
  const options = parseReleaseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(`Usage: node scripts/release-android.mjs [patch|minor|major] [options]

Bumps the app version, verifies every version file, builds the web app, syncs
Capacitor, assembles an APK, and verifies its package, version, and signature.

Options:
  --version <x.y.z>   Set an explicit stable version
  --version-code <n>  Override the computed Android versionCode
  --no-bump           Build the current version without bumping
  --debug             Build a debug APK (default)
  --release           Build a signed release APK
  --publish <dir>     Copy the APK, SHA256SUMS.txt, and release.json to <dir>
  --require-clean     Fail before building when the git worktree is dirty
  --dry-run           Print the version change and stop
  -h, --help          Show this help

Release signing reads ANDROID_KEYSTORE_PROPERTIES (absolute) or
android/keystore.properties with storeFile, storePassword, keyAlias, and
keyPassword. Set ANDROID_CERT_SHA256 to pin the signer certificate.`);
    return;
  }

  if (options.bump) {
    const result = await bumpVersion(root, options);
    console.log(
      `Version: ${result.previous.packageVersion} -> ${result.next.packageVersion} (versionCode ${result.previous.androidVersionCode} -> ${result.next.androidVersionCode})`,
    );
  } else {
    const state = await readVersionState(root);
    const errors = validateVersionState(state);
    if (errors.length > 0) {
      throw new Error(`Version check failed:\n- ${errors.join("\n- ")}`);
    }
    console.log(
      `Building current version ${state.packageVersion} (versionCode ${state.androidVersionCode})`,
    );
  }

  if (options.dryRun) {
    console.log(`\nDry run only; would build ${options.buildType}.`);
    return;
  }

  const provenance = readProvenance();
  if (options.requireClean) {
    if (provenance.gitDirty === null) {
      throw new Error("Could not determine the git worktree state.");
    }
    if (provenance.gitDirty) {
      throw new Error(
        "The git worktree has uncommitted changes; commit them or omit --require-clean.",
      );
    }
  }

  if (options.buildType === "release") {
    const signing = await validateReleaseSigning(root);
    if (!signing.ok) {
      throw new Error(
        `Release signing is not configured:\n- ${signing.errors.join("\n- ")}`,
      );
    }
    console.log(
      `Release signing: ${signing.storeFilePath} (alias ${signing.properties.keyAlias})`,
    );
  }

  run(npm, ["run", "build:app"], root);
  run(npx, ["cap", "sync", "android"], root);
  run(gradle, [androidBuildTask(options.buildType), "--no-daemon"], androidDir);

  const apk = await findApk(androidDir, options.buildType);
  if (apk.endsWith("-unsigned.apk")) {
    throw new Error("Release APK is unsigned; configure release signing.");
  }

  const state = await readVersionState(root);
  const verification = await verifyApk(apk, state);

  if (options.publishDir) {
    await publishApk(
      apk,
      state,
      options.buildType,
      options.publishDir,
      verification,
      provenance,
    );
  }

  console.log(`\nAPK: ${apk}`);
  console.log(
    `Version: ${state.packageVersion} (versionCode ${state.androidVersionCode})`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
