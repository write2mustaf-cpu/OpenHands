#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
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
  findAab,
  findApk,
  normalizeCertificateFingerprint,
  parseAaptBadging,
  parseApkSignerSha256,
  parseKeytoolSha256,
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

function verifyZipAlignment(zipalign, apk) {
  const result = spawnSync(zipalign, ["-c", "-P", "16", "-v", "4", apk], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `APK 16 KB zip alignment check failed:\n${result.stderr || result.stdout}`,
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

  verifyZipAlignment(tools.zipalign, apk);

  console.log(
    `Verified ${badging.packageName} ${badging.versionName} (${badging.versionCode}), its signature, and 16 KB zip alignment.`,
  );
  console.log(`Signer SHA-256: ${signerSha256}`);

  return { ...badging, signerSha256, buildToolsVersion: tools.version };
}

function javaTool(name) {
  return process.env.JAVA_HOME
    ? join(process.env.JAVA_HOME, "bin", name)
    : name;
}

async function resolveBundletoolJar() {
  const configured = process.env.BUNDLETOOL_JAR;
  if (!configured) {
    throw new Error(
      "AAB verification requires BUNDLETOOL_JAR pointing to bundletool-all-<version>.jar.",
    );
  }
  const jar = resolve(configured);
  try {
    await access(jar);
  } catch {
    throw new Error(`BUNDLETOOL_JAR does not exist: ${jar}`);
  }
  return jar;
}

async function verifyAab(aab, state, signing) {
  const tools = await resolveBuildTools();
  const jarsigner = spawnSync(javaTool("jarsigner"), ["-verify", aab], {
    cwd: root,
    encoding: "utf8",
  });
  if (jarsigner.error) throw jarsigner.error;
  if (jarsigner.status !== 0) {
    throw new Error(
      `AAB signature verification failed:\n${jarsigner.stderr || jarsigner.stdout}`,
    );
  }

  const signerSha256 = parseKeytoolSha256(
    capture(javaTool("keytool"), ["-printcert", "-jarfile", aab], root),
  );
  const pinnedFingerprint = process.env.ANDROID_CERT_SHA256;
  if (
    pinnedFingerprint &&
    normalizeCertificateFingerprint(pinnedFingerprint) !== signerSha256
  ) {
    throw new Error(
      `AAB signer ${signerSha256} does not match ANDROID_CERT_SHA256 ${pinnedFingerprint}.`,
    );
  }

  const bundletool = await resolveBundletoolJar();
  const validation = spawnSync(
    javaTool("java"),
    ["-jar", bundletool, "validate", `--bundle=${aab}`],
    { cwd: root, encoding: "utf8" },
  );
  if (validation.error) throw validation.error;
  if (validation.status !== 0) {
    throw new Error(
      `AAB validation failed:\n${validation.stderr || validation.stdout}`,
    );
  }

  const dump = (xpath) =>
    capture(
      javaTool("java"),
      [
        "-jar",
        bundletool,
        "dump",
        "manifest",
        `--bundle=${aab}`,
        `--xpath=${xpath}`,
      ],
      root,
    );
  const packageName = dump("/manifest/@package");
  const versionName = dump("/manifest/@android:versionName");
  const versionCode = Number(dump("/manifest/@android:versionCode"));

  if (packageName !== ANDROID_PACKAGE_NAME) {
    throw new Error(
      `AAB package is ${packageName}, expected ${ANDROID_PACKAGE_NAME}`,
    );
  }
  if (versionCode !== state.androidVersionCode) {
    throw new Error(
      `AAB versionCode is ${versionCode}, expected ${state.androidVersionCode}`,
    );
  }
  if (versionName !== state.packageVersion) {
    throw new Error(
      `AAB versionName is ${versionName}, expected ${state.packageVersion}`,
    );
  }

  console.log(
    `Verified ${packageName} ${versionName} (${versionCode}) and its signature.`,
  );
  console.log(`Signer SHA-256: ${signerSha256}`);

  await verifyUniversalApk(aab, state, signing, tools, bundletool);

  return {
    packageName,
    versionName,
    versionCode,
    signerSha256,
    buildToolsVersion: tools.version,
  };
}

async function verifyUniversalApk(aab, state, signing, tools, bundletool) {
  if (!signing?.ok) {
    throw new Error("AAB universal APK verification requires release signing.");
  }

  const tempDir = await mkdtemp(join(tmpdir(), "agent-canvas-aab-"));
  try {
    const apks = join(tempDir, "bundle.apks");
    const storePass = join(tempDir, "storepass");
    const keyPass = join(tempDir, "keypass");
    await writeFile(storePass, signing.properties.storePassword, {
      mode: 0o600,
    });
    await writeFile(keyPass, signing.properties.keyPassword, { mode: 0o600 });

    run(
      javaTool("java"),
      [
        "-jar",
        bundletool,
        "build-apks",
        `--bundle=${aab}`,
        `--output=${apks}`,
        "--mode=universal",
        `--ks=${signing.storeFilePath}`,
        `--ks-key-alias=${signing.properties.keyAlias}`,
        `--ks-pass=file:${storePass}`,
        `--key-pass=file:${keyPass}`,
      ],
      root,
    );
    run(javaTool("jar"), ["xf", apks, "universal.apk"], tempDir);

    const universalApk = join(tempDir, "universal.apk");
    const badging = parseAaptBadging(
      capture(tools.aapt, ["dump", "badging", universalApk], root),
    );
    const signerSha256 = parseApkSignerSha256(
      capture(tools.apksigner, ["verify", "--print-certs", universalApk], root),
    );

    if (badging.packageName !== ANDROID_PACKAGE_NAME) {
      throw new Error(
        `Universal APK package is ${badging.packageName}, expected ${ANDROID_PACKAGE_NAME}`,
      );
    }
    if (badging.versionCode !== state.androidVersionCode) {
      throw new Error(
        `Universal APK versionCode is ${badging.versionCode}, expected ${state.androidVersionCode}`,
      );
    }
    if (badging.versionName !== state.packageVersion) {
      throw new Error(
        `Universal APK versionName is ${badging.versionName}, expected ${state.packageVersion}`,
      );
    }
    const pinnedFingerprint = process.env.ANDROID_CERT_SHA256;
    if (
      pinnedFingerprint &&
      normalizeCertificateFingerprint(pinnedFingerprint) !== signerSha256
    ) {
      throw new Error(
        `Universal APK signer ${signerSha256} does not match ANDROID_CERT_SHA256 ${pinnedFingerprint}.`,
      );
    }

    verifyZipAlignment(tools.zipalign, universalApk);

    console.log(
      "Generated a universal APK from the AAB and verified its package, version, signature, and 16 KB zip alignment.",
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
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
        access(join(directory, "zipalign")),
      ]);
      return {
        version,
        apksigner: join(directory, "apksigner"),
        aapt: join(directory, "aapt"),
        zipalign: join(directory, "zipalign"),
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

async function publishArtifact(
  artifact,
  state,
  buildType,
  artifactType,
  publishDir,
  verification,
  provenance,
) {
  const outputDir = resolve(publishDir);
  await mkdir(outputDir, { recursive: true });

  const versionedName = `OpenHands-Agent-Canvas-${state.packageVersion}-${buildType}.${artifactType}`;
  const latestName = `latest-${buildType}.${artifactType}`;
  const versionedPath = join(outputDir, versionedName);
  const latestPath = join(outputDir, latestName);
  await copyFile(artifact, versionedPath);
  await copyFile(artifact, latestPath);

  const digest = await sha256(versionedPath);
  const sbomName = "sbom.cdx.json";
  const sbomPath = join(outputDir, sbomName);
  await writeFile(
    sbomPath,
    `${capture(
      npm,
      [
        "sbom",
        "--sbom-format",
        "cyclonedx",
        "--omit",
        "dev",
        "--package-lock-only",
      ],
      root,
    )}\n`,
  );
  const sbomDigest = await sha256(sbomPath);

  await writeFile(
    join(outputDir, "SHA256SUMS.txt"),
    `${digest}  ${versionedName}\n${digest}  ${latestName}\n${sbomDigest}  ${sbomName}\n`,
  );
  await writeFile(
    join(outputDir, "release.json"),
    `${JSON.stringify(
      {
        version: state.packageVersion,
        versionCode: state.androidVersionCode,
        buildType,
        artifactType,
        packageName: ANDROID_PACKAGE_NAME,
        [artifactType]: versionedName,
        sha256: digest,
        sbom: sbomName,
        sbomSha256: sbomDigest,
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
Capacitor, builds an APK or AAB, and verifies its package, version, and
signature.

Options:
  --version <x.y.z>   Set an explicit stable version
  --version-code <n>  Override the computed Android versionCode
  --no-bump           Build the current version without bumping
  --debug             Build a debug APK (default)
  --release           Build a signed release artifact
  --apk               Build an APK (default)
  --aab               Build an Android App Bundle; requires --release
  --publish <dir>     Copy the artifact, SHA256SUMS.txt, and release.json
  --require-clean     Fail before building when the git worktree is dirty
  --dry-run           Print the version change and stop
  -h, --help          Show this help

Release signing reads ANDROID_KEYSTORE_PROPERTIES (absolute) or
android/keystore.properties with storeFile, storePassword, keyAlias, and
keyPassword. Set ANDROID_CERT_SHA256 to pin the signer certificate. AAB
verification additionally requires BUNDLETOOL_JAR.`);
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

  let signing;
  if (options.buildType === "release") {
    signing = await validateReleaseSigning(root);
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
  run(
    gradle,
    [androidBuildTask(options.buildType, options.artifact), "--no-daemon"],
    androidDir,
  );

  const state = await readVersionState(root);
  let artifact;
  let verification;
  if (options.artifact === "aab") {
    artifact = await findAab(androidDir);
    verification = await verifyAab(artifact, state, signing);
  } else {
    artifact = await findApk(androidDir, options.buildType);
    if (artifact.endsWith("-unsigned.apk")) {
      throw new Error("Release APK is unsigned; configure release signing.");
    }
    verification = await verifyApk(artifact, state);
  }

  if (options.publishDir) {
    await publishArtifact(
      artifact,
      state,
      options.buildType,
      options.artifact,
      options.publishDir,
      verification,
      provenance,
    );
  }

  console.log(`\n${options.artifact.toUpperCase()}: ${artifact}`);
  console.log(
    `Version: ${state.packageVersion} (versionCode ${state.androidVersionCode})`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
