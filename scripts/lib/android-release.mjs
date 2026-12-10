import { access, readFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

export const ANDROID_PACKAGE_NAME = "dev.openhands.agentcanvas";

const KEYSTORE_KEYS = ["storeFile", "storePassword", "keyAlias", "keyPassword"];

export function parseReleaseArgs(argv) {
  const options = {
    bump: true,
    dryRun: false,
    part: "patch",
    buildType: "debug",
    artifact: "apk",
    publishDir: null,
    requireClean: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--no-bump") options.bump = false;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--release") options.buildType = "release";
    else if (arg === "--debug") options.buildType = "debug";
    else if (arg === "--aab") options.artifact = "aab";
    else if (arg === "--apk") options.artifact = "apk";
    else if (arg === "--version") {
      options.version = requireValue(argv, ++index, arg);
    } else if (arg === "--version-code") {
      options.versionCode = Number(requireValue(argv, ++index, arg));
      if (!Number.isInteger(options.versionCode) || options.versionCode < 1) {
        throw new Error("--version-code must be a positive integer");
      }
    } else if (arg === "--publish") {
      options.publishDir = requireValue(argv, ++index, arg);
    } else if (arg === "--require-clean") {
      options.requireClean = true;
    } else if (["patch", "minor", "major"].includes(arg)) {
      options.part = arg;
    } else if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.artifact === "aab" && options.buildType !== "release") {
    throw new Error("--aab requires --release.");
  }

  return options;
}

function requireValue(argv, index, flag) {
  const value = argv[index];
  if (!value || value.startsWith("-")) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

export function androidBuildTask(buildType, artifact = "apk") {
  if (artifact === "aab") return "bundleRelease";
  return buildType === "release" ? "assembleRelease" : "assembleDebug";
}

export function apkCandidates(androidDir, buildType) {
  const outputDir = join(
    androidDir,
    "app",
    "build",
    "outputs",
    "apk",
    buildType,
  );
  return buildType === "release"
    ? [
        join(outputDir, "app-release.apk"),
        join(outputDir, "app-release-unsigned.apk"),
      ]
    : [join(outputDir, "app-debug.apk")];
}

export async function findApk(androidDir, buildType) {
  const candidates = apkCandidates(androidDir, buildType);
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // The next candidate is the unsigned release fallback.
    }
  }
  throw new Error(
    `No ${buildType} APK found. Checked:\n- ${candidates.join("\n- ")}`,
  );
}

export function aabCandidates(androidDir) {
  return [
    join(
      androidDir,
      "app",
      "build",
      "outputs",
      "bundle",
      "release",
      "app-release.aab",
    ),
  ];
}

export async function findAab(androidDir) {
  const candidates = aabCandidates(androidDir);
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // There is only one release bundle path today.
    }
  }
  throw new Error(
    `No release AAB found. Checked:\n- ${candidates.join("\n- ")}`,
  );
}

export function resolveKeystorePropertiesPath(root, env = process.env) {
  return env.ANDROID_KEYSTORE_PROPERTIES
    ? resolve(env.ANDROID_KEYSTORE_PROPERTIES)
    : join(root, "android", "keystore.properties");
}

/**
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseProperties(text) {
  const properties = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("!")) {
      continue;
    }
    const separator = trimmed.search(/[=:]/);
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (key) properties[key] = value;
  }
  return properties;
}

export async function validateReleaseSigning(root, env = process.env) {
  if (
    env.ANDROID_KEYSTORE_PROPERTIES &&
    !isAbsolute(env.ANDROID_KEYSTORE_PROPERTIES)
  ) {
    return {
      ok: false,
      propertiesPath: resolve(env.ANDROID_KEYSTORE_PROPERTIES),
      properties: {},
      errors: ["ANDROID_KEYSTORE_PROPERTIES must be an absolute path."],
    };
  }

  const propertiesPath = resolveKeystorePropertiesPath(root, env);
  let text;
  try {
    text = await readFile(propertiesPath, "utf8");
  } catch {
    return {
      ok: false,
      propertiesPath,
      properties: {},
      errors: [
        `Keystore properties not found at ${propertiesPath}.`,
        "Set ANDROID_KEYSTORE_PROPERTIES or create android/keystore.properties.",
      ],
    };
  }

  const properties = parseProperties(text);
  const errors = KEYSTORE_KEYS.filter((key) => !properties[key]).map(
    (key) => `Missing ${key} in ${propertiesPath}.`,
  );
  if (errors.length > 0) {
    return { ok: false, propertiesPath, properties, errors };
  }

  const candidates = [
    resolve(root, "android", "app", properties.storeFile),
    resolve(properties.storeFile),
  ];
  const uniqueCandidates = [...new Set(candidates)];
  for (const candidate of uniqueCandidates) {
    try {
      await access(candidate);
      return {
        ok: true,
        propertiesPath,
        properties,
        storeFilePath: candidate,
        errors: [],
      };
    } catch {
      // The next base may resolve the same relative storeFile.
    }
  }

  return {
    ok: false,
    propertiesPath,
    properties,
    errors: [
      `Keystore file ${properties.storeFile} was not found.`,
      `Checked:\n- ${uniqueCandidates.join("\n- ")}`,
    ],
  };
}

export function parseApkSignerSha256(output) {
  const match = output.match(
    /Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/,
  );
  if (!match) {
    throw new Error("Could not parse the APK signer certificate.");
  }
  return normalizeCertificateFingerprint(match[1]);
}

export function parseKeytoolSha256(output) {
  const match = output.match(/SHA256:\s*([0-9a-fA-F:]+)/);
  if (!match) {
    throw new Error("Could not parse the AAB signer certificate.");
  }
  return normalizeCertificateFingerprint(match[1]);
}

export function normalizeCertificateFingerprint(value) {
  const normalized = value.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (normalized.length !== 64) {
    throw new Error("Certificate SHA-256 must contain 64 hex characters.");
  }
  return normalized;
}

export function parseAaptBadging(output) {
  const match = output.match(
    /package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/,
  );
  if (!match) {
    throw new Error("Could not parse aapt badging output.");
  }
  return {
    packageName: match[1],
    versionCode: Number(match[2]),
    versionName: match[3],
  };
}
