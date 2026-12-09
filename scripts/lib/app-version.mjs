import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const APP_VERSION_FILES = Object.freeze({
  packageJson: "package.json",
  packageLock: "package-lock.json",
  defaults: "config/defaults.json",
  androidGradle: "android/app/build.gradle",
  readme: "README.md",
  readmeWindows: "README.windows.md",
  releaseManifest: ".release-please-manifest.json",
});

const DOCKER_IMAGE_PATTERN = /ghcr\.io\/openhands\/agent-canvas:[^\s`"']+/g;

const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const STABLE_SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseVersion(version) {
  if (typeof version !== "string" || !SEMVER_PATTERN.test(version)) {
    throw new Error(`Invalid semantic version: ${String(version)}`);
  }
  const [core] = version.split(/[-+]/, 1);
  const [major, minor, patch] = core.split(".").map(Number);
  return { major, minor, patch };
}

export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (const part of ["major", "minor", "patch"]) {
    if (a[part] !== b[part]) return a[part] > b[part] ? 1 : -1;
  }
  return 0;
}

export function incrementVersion(version, part = "patch") {
  const { major, minor, patch } = parseVersion(version);
  if (part === "major") return `${major + 1}.0.0`;
  if (part === "minor") return `${major}.${minor + 1}.0`;
  if (part === "patch") return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unsupported version part: ${part}`);
}

export function androidVersionCode(version) {
  if (!STABLE_SEMVER_PATTERN.test(version)) {
    throw new Error(
      `Android releases require a stable semver (got ${version}); pre-release builds cannot share a versionCode.`,
    );
  }
  const { major, minor, patch } = parseVersion(version);
  const code = major * 10000 + minor * 100 + patch;
  if (!Number.isSafeInteger(code) || code < 1 || code > 2100000000) {
    throw new Error(`Computed Android versionCode is out of range: ${code}`);
  }
  return code;
}

function readText(root, file) {
  return readFile(join(root, file), "utf8");
}

async function writeTextAtomic(root, file, content) {
  const target = join(root, file);
  const temporary = `${target}.tmp-${process.pid}`;
  await writeFile(temporary, content, "utf8");
  await rename(temporary, target);
}

function parseJson(text, file) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Could not parse ${file}: ${error.message}`);
  }
}

function gradleVersion(text) {
  const codeMatch = text.match(/^\s*versionCode\s+(\d+)\s*$/m);
  const nameMatch = text.match(/^\s*versionName\s+"([^"]+)"\s*$/m);
  if (!codeMatch || !nameMatch) {
    throw new Error(
      "Could not find versionCode/versionName in android/app/build.gradle",
    );
  }
  return { versionCode: Number(codeMatch[1]), versionName: nameMatch[1] };
}

function dockerImageTags(text, file) {
  const tags = [...text.matchAll(DOCKER_IMAGE_PATTERN)].map((match) =>
    match[0].slice(match[0].lastIndexOf(":") + 1),
  );
  if (tags.length === 0) {
    throw new Error(
      `Could not find an agent-canvas Docker image tag in ${file}`,
    );
  }
  return tags;
}

export async function readVersionState(root) {
  const [
    packageText,
    lockText,
    defaultsText,
    gradleText,
    readmeText,
    readmeWindowsText,
    releaseManifestText,
  ] = await Promise.all([
    readText(root, APP_VERSION_FILES.packageJson),
    readText(root, APP_VERSION_FILES.packageLock),
    readText(root, APP_VERSION_FILES.defaults),
    readText(root, APP_VERSION_FILES.androidGradle),
    readText(root, APP_VERSION_FILES.readme),
    readText(root, APP_VERSION_FILES.readmeWindows),
    readText(root, APP_VERSION_FILES.releaseManifest),
  ]);

  const packageJson = parseJson(packageText, APP_VERSION_FILES.packageJson);
  const packageLock = parseJson(lockText, APP_VERSION_FILES.packageLock);
  const defaults = parseJson(defaultsText, APP_VERSION_FILES.defaults);
  const releaseManifest = parseJson(
    releaseManifestText,
    APP_VERSION_FILES.releaseManifest,
  );
  const gradle = gradleVersion(gradleText);

  return {
    version: packageJson.version,
    packageVersion: packageJson.version,
    packageLockVersion: packageLock.version,
    packageLockRootVersion: packageLock.packages?.[""]?.version,
    defaultsVersion: defaults.versions?.agentCanvas,
    releasePleaseVersion: releaseManifest["."],
    androidVersionName: gradle.versionName,
    androidVersionCode: gradle.versionCode,
    readmeTags: dockerImageTags(readmeText, APP_VERSION_FILES.readme),
    readmeWindowsTags: dockerImageTags(
      readmeWindowsText,
      APP_VERSION_FILES.readmeWindows,
    ),
  };
}

export function validateVersionState(state) {
  const errors = [];
  const expectedVersion = state.packageVersion;

  if (!SEMVER_PATTERN.test(expectedVersion ?? "")) {
    errors.push(`package.json version is not semver: ${expectedVersion}`);
  }

  for (const [label, value] of [
    ["package-lock.json version", state.packageLockVersion],
    ["package-lock.json packages[''].version", state.packageLockRootVersion],
    ["config/defaults.json versions.agentCanvas", state.defaultsVersion],
    [".release-please-manifest.json '.'", state.releasePleaseVersion],
    ["android versionName", state.androidVersionName],
  ]) {
    if (value !== expectedVersion) {
      errors.push(`${label} is ${value}, expected ${expectedVersion}`);
    }
  }

  for (const [label, tags] of [
    ["README.md Docker image tag", state.readmeTags],
    ["README.windows.md Docker image tag", state.readmeWindowsTags],
  ]) {
    for (const tag of tags ?? []) {
      if (tag !== expectedVersion) {
        errors.push(`${label} is ${tag}, expected ${expectedVersion}`);
      }
    }
  }

  let expectedCode = null;
  try {
    expectedCode = androidVersionCode(expectedVersion);
  } catch (error) {
    errors.push(error.message);
  }

  if (
    !Number.isInteger(state.androidVersionCode) ||
    state.androidVersionCode < 1
  ) {
    errors.push(`android versionCode is invalid: ${state.androidVersionCode}`);
  } else if (
    expectedCode !== null &&
    state.androidVersionCode !== expectedCode
  ) {
    errors.push(
      `android versionCode is ${state.androidVersionCode}, expected ${expectedCode}`,
    );
  }

  return errors;
}

export async function bumpVersion(root, options = {}) {
  const current = await readVersionState(root);
  const currentErrors = validateVersionState(current);
  if (currentErrors.length > 0) {
    throw new Error(
      `Refusing to bump from an inconsistent version state:\n- ${currentErrors.join("\n- ")}`,
    );
  }

  const nextVersion =
    options.version ?? incrementVersion(current.packageVersion, options.part);
  const nextCode = options.versionCode ?? androidVersionCode(nextVersion);

  if (compareVersions(nextVersion, current.packageVersion) <= 0) {
    throw new Error(
      `New version ${nextVersion} must be greater than current ${current.packageVersion}`,
    );
  }
  if (nextCode <= current.androidVersionCode) {
    throw new Error(
      `New versionCode ${nextCode} must be greater than current ${current.androidVersionCode}`,
    );
  }

  if (options.dryRun) {
    return {
      previous: current,
      next: {
        ...current,
        packageVersion: nextVersion,
        packageLockVersion: nextVersion,
        packageLockRootVersion: nextVersion,
        defaultsVersion: nextVersion,
        releasePleaseVersion: nextVersion,
        androidVersionName: nextVersion,
        androidVersionCode: nextCode,
        readmeTags: (current.readmeTags ?? []).map(() => nextVersion),
        readmeWindowsTags: (current.readmeWindowsTags ?? []).map(
          () => nextVersion,
        ),
      },
      changed: false,
    };
  }

  const [
    packageText,
    lockText,
    defaultsText,
    gradleText,
    readmeText,
    readmeWindowsText,
    releaseManifestText,
  ] = await Promise.all([
    readText(root, APP_VERSION_FILES.packageJson),
    readText(root, APP_VERSION_FILES.packageLock),
    readText(root, APP_VERSION_FILES.defaults),
    readText(root, APP_VERSION_FILES.androidGradle),
    readText(root, APP_VERSION_FILES.readme),
    readText(root, APP_VERSION_FILES.readmeWindows),
    readText(root, APP_VERSION_FILES.releaseManifest),
  ]);

  const packageJson = parseJson(packageText, APP_VERSION_FILES.packageJson);
  packageJson.version = nextVersion;

  const nextLockText = lockText.replace(
    /("name": "@openhands\/agent-canvas",\s*\n\s*"version": ")[^"]+"/g,
    `$1${nextVersion}"`,
  );
  if (nextLockText === lockText) {
    throw new Error("Could not update package-lock.json version");
  }

  const defaults = parseJson(defaultsText, APP_VERSION_FILES.defaults);
  defaults.versions.agentCanvas = nextVersion;
  const releaseManifest = parseJson(
    releaseManifestText,
    APP_VERSION_FILES.releaseManifest,
  );
  releaseManifest["."] = nextVersion;

  const nextGradleText = gradleText
    .replace(/^(\s*versionCode\s+)\d+(\s*)$/m, `$1${nextCode}$2`)
    .replace(/^(\s*versionName\s+")[^"]+("\s*)$/m, `$1${nextVersion}$2`);
  const replaceTags = (text) =>
    text.replace(
      DOCKER_IMAGE_PATTERN,
      `ghcr.io/openhands/agent-canvas:${nextVersion}`,
    );
  const nextReadmeText = replaceTags(readmeText);
  const nextReadmeWindowsText = replaceTags(readmeWindowsText);

  await Promise.all([
    writeTextAtomic(
      root,
      APP_VERSION_FILES.packageJson,
      `${JSON.stringify(packageJson, null, 2)}\n`,
    ),
    writeTextAtomic(root, APP_VERSION_FILES.packageLock, nextLockText),
    writeTextAtomic(
      root,
      APP_VERSION_FILES.defaults,
      `${JSON.stringify(defaults, null, 2)}\n`,
    ),
    writeTextAtomic(root, APP_VERSION_FILES.androidGradle, nextGradleText),
    writeTextAtomic(root, APP_VERSION_FILES.readme, nextReadmeText),
    writeTextAtomic(
      root,
      APP_VERSION_FILES.readmeWindows,
      nextReadmeWindowsText,
    ),
    writeTextAtomic(
      root,
      APP_VERSION_FILES.releaseManifest,
      `${JSON.stringify(releaseManifest, null, 2)}\n`,
    ),
  ]);

  const nextState = await readVersionState(root);
  const errors = validateVersionState(nextState);
  if (errors.length > 0) {
    throw new Error(
      `Version update wrote an inconsistent state:\n- ${errors.join("\n- ")}`,
    );
  }

  return { previous: current, next: nextState, changed: true };
}
