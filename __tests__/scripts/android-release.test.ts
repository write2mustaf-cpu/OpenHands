// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  aabCandidates,
  androidBuildTask,
  apkCandidates,
  findAab,
  findApk,
  normalizeCertificateFingerprint,
  parseAaptBadging,
  parseApkSignerSha256,
  parseKeytoolSha256,
  parseProperties,
  parseReleaseArgs,
  validateReleaseSigning,
} from "../../scripts/lib/android-release.mjs";

const temporaryRoots: string[] = [];

async function createRoot() {
  const root = await mkdtemp(join(tmpdir(), "agent-canvas-release-"));
  temporaryRoots.push(root);
  await mkdir(join(root, "android", "app"), { recursive: true });
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("release argument parsing", () => {
  it("defaults to a debug build", () => {
    expect(parseReleaseArgs([])).toMatchObject({
      buildType: "debug",
      artifact: "apk",
      bump: true,
      dryRun: false,
      publishDir: null,
    });
  });

  it("accepts a signed AAB release", () => {
    expect(parseReleaseArgs(["--aab", "--release"])).toMatchObject({
      artifact: "aab",
      buildType: "release",
    });
    expect(() => parseReleaseArgs(["--aab"])).toThrow(
      /--aab requires --release/,
    );
  });

  it("accepts release, publish, and no-bump options", () => {
    expect(
      parseReleaseArgs([
        "--no-bump",
        "--release",
        "--publish",
        "dist/android",
        "--version-code",
        "14900",
      ]),
    ).toMatchObject({
      buildType: "release",
      bump: false,
      publishDir: "dist/android",
      versionCode: 14900,
    });
  });

  it("accepts the clean-worktree guard", () => {
    expect(parseReleaseArgs(["--require-clean"])).toMatchObject({
      requireClean: true,
    });
  });

  it("rejects missing values and invalid version codes", () => {
    expect(() => parseReleaseArgs(["--publish"])).toThrow(/requires a value/);
    expect(() => parseReleaseArgs(["--version-code", "0"])).toThrow(
      /positive integer/,
    );
    expect(() => parseReleaseArgs(["--unknown"])).toThrow(/Unknown argument/);
  });
});

describe("Android release artifacts", () => {
  it("maps build types to Gradle tasks and artifact paths", () => {
    expect(androidBuildTask("debug")).toBe("assembleDebug");
    expect(androidBuildTask("release")).toBe("assembleRelease");
    expect(androidBuildTask("release", "aab")).toBe("bundleRelease");
    expect(apkCandidates("/repo/android", "debug")).toEqual([
      "/repo/android/app/build/outputs/apk/debug/app-debug.apk",
    ]);
    expect(apkCandidates("/repo/android", "release")).toEqual([
      "/repo/android/app/build/outputs/apk/release/app-release.apk",
      "/repo/android/app/build/outputs/apk/release/app-release-unsigned.apk",
    ]);
    expect(aabCandidates("/repo/android")).toEqual([
      "/repo/android/app/build/outputs/bundle/release/app-release.aab",
    ]);
  });

  it("finds the signed release APK before the unsigned fallback", async () => {
    const root = await createRoot();
    const releaseDir = join(root, "android/app/build/outputs/apk/release");
    await mkdir(releaseDir, { recursive: true });
    await writeFile(join(releaseDir, "app-release.apk"), "signed");

    await expect(findApk(join(root, "android"), "release")).resolves.toBe(
      join(releaseDir, "app-release.apk"),
    );
  });

  it("finds the release AAB", async () => {
    const root = await createRoot();
    const bundleDir = join(root, "android/app/build/outputs/bundle/release");
    await mkdir(bundleDir, { recursive: true });
    await writeFile(join(bundleDir, "app-release.aab"), "bundle");

    await expect(findAab(join(root, "android"))).resolves.toBe(
      join(bundleDir, "app-release.aab"),
    );
  });
});

describe("release signing configuration", () => {
  it("reads comments and colon-separated properties", () => {
    expect(
      parseProperties(
        "# comment\nstoreFile: ../release.jks\nkeyAlias=agent-canvas\n",
      ),
    ).toEqual({ storeFile: "../release.jks", keyAlias: "agent-canvas" });
  });

  it("validates a complete keystore configuration", async () => {
    const root = await createRoot();
    const keystore = join(root, "android", "release.jks");
    await writeFile(keystore, "test keystore");
    await writeFile(
      join(root, "android/keystore.properties"),
      [
        "storeFile=../release.jks",
        "storePassword=secret",
        "keyAlias=agent-canvas",
        "keyPassword=secret",
      ].join("\n"),
    );

    const result = await validateReleaseSigning(root, {});

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.errors.join("\n"));
    expect(result.storeFilePath).toBe(keystore);
    expect(result.properties.keyAlias).toBe("agent-canvas");
  });

  it("rejects a relative ANDROID_KEYSTORE_PROPERTIES path", async () => {
    const root = await createRoot();

    const result = await validateReleaseSigning(root, {
      ANDROID_KEYSTORE_PROPERTIES: "keystore.properties",
    });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(/must be an absolute path/);
  });

  it("reports missing properties and missing keystore files", async () => {
    const root = await createRoot();

    const missing = await validateReleaseSigning(root, {});
    expect(missing.ok).toBe(false);
    expect(missing.errors[0]).toMatch(/Keystore properties not found/);

    await writeFile(
      join(root, "android/keystore.properties"),
      "storeFile=missing.jks\nstorePassword=x\nkeyAlias=x\nkeyPassword=x\n",
    );
    const missingFile = await validateReleaseSigning(root, {});
    expect(missingFile.ok).toBe(false);
    expect(missingFile.errors[0]).toMatch(/was not found/);
  });
});

describe("APK signer certificate", () => {
  it("parses and normalizes the signer SHA-256", () => {
    const fingerprint =
      "72:89:AF:33:81:F8:4D:EF:7F:C3:8A:2F:CE:38:83:37:C4:51:7A:2E:36:BA:91:3F:AD:1D:76:E6:CB:1F:9E:16";

    expect(
      parseApkSignerSha256(
        `Signer #1 certificate SHA-256 digest: ${fingerprint}\n`,
      ),
    ).toBe(fingerprint.replaceAll(":", ""));
    expect(normalizeCertificateFingerprint(fingerprint)).toBe(
      fingerprint.replaceAll(":", ""),
    );
    expect(
      parseKeytoolSha256(
        `Certificate fingerprints:\n\t SHA256: ${fingerprint}\n`,
      ),
    ).toBe(fingerprint.replaceAll(":", ""));
  });

  it("rejects malformed fingerprints", () => {
    expect(() => normalizeCertificateFingerprint("abc")).toThrow(/64 hex/);
    expect(() => parseApkSignerSha256("no signer")).toThrow(/Could not parse/);
    expect(() => parseKeytoolSha256("no certificate")).toThrow(
      /Could not parse/,
    );
  });
});

describe("APK metadata", () => {
  it("parses package name, version code, and version name", () => {
    expect(
      parseAaptBadging(
        "package: name='dev.openhands.agentcanvas' versionCode='14801' versionName='1.48.1' platformBuildVersionName='15'\n",
      ),
    ).toEqual({
      packageName: "dev.openhands.agentcanvas",
      versionCode: 14801,
      versionName: "1.48.1",
    });
  });

  it("rejects unparseable badging output", () => {
    expect(() => parseAaptBadging("not an APK")).toThrow(/Could not parse/);
  });
});
