import { openZip } from "./zip";
import { parseAxml, summarizeManifest, type ApkManifestSummary } from "./axml";

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

export interface AppAnalysis {
  kind: "apk" | "zip";
  fileName: string;
  sizeBytes: number;
  sha256: string;
  entryCount: number;
  uncompressedBytes: number;
  dexFiles: number;
  nativeAbis: string[];
  hasSignature: boolean;
  hasAssets: boolean;
  manifest?: ApkManifestSummary;
  topLevelEntries: string[];
  fileNames: string[];
  warnings: string[];
}

async function sha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function uniqueAbis(names: string[]): string[] {
  return [
    ...new Set(
      names
        .filter((name) => name.startsWith("lib/"))
        .map((name) => name.split("/")[1])
        .filter(Boolean),
    ),
  ];
}

/**
 * Describes an uploaded APK or zipped project without leaving the browser.
 * The original bytes are never stored; the SHA-256 is the restore point.
 */
export async function analyzeApp(
  file: File,
  onProgress?: (stage: "reading" | "analyzing") => void,
): Promise<AppAnalysis> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `The file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`,
    );
  }
  if (file.size === 0) throw new Error("The file is empty.");

  onProgress?.("reading");
  const buffer = await file.arrayBuffer();
  onProgress?.("analyzing");

  let zip;
  try {
    zip = openZip(buffer);
  } catch {
    throw new Error(
      "This file is not a readable APK or ZIP archive; it may be corrupt.",
    );
  }
  if (zip.entries.length === 0) {
    throw new Error("The archive contains no files.");
  }

  const kind: AppAnalysis["kind"] = zip.entries.some(
    (entry) => entry.name === "AndroidManifest.xml",
  )
    ? "apk"
    : "zip";

  const warnings: string[] = [];
  let manifest: ApkManifestSummary | undefined;
  if (kind === "apk") {
    try {
      manifest = summarizeManifest(
        parseAxml(await zip.read("AndroidManifest.xml")),
      );
      if (!manifest.versionName) {
        warnings.push(
          "The version name is a resource reference and was not resolved.",
        );
      }
    } catch {
      warnings.push("The AndroidManifest.xml could not be parsed.");
    }
  }

  const names = zip.entries.map((entry) => entry.name);
  return {
    kind,
    fileName: file.name,
    sizeBytes: file.size,
    sha256: await sha256(buffer),
    entryCount: zip.entries.length,
    uncompressedBytes: zip.entries.reduce(
      (total, entry) => total + entry.uncompressedSize,
      0,
    ),
    dexFiles: names.filter((name) => /^classes\d*\.dex$/.test(name)).length,
    nativeAbis: uniqueAbis(names),
    hasSignature: names.some((name) =>
      /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(name),
    ),
    hasAssets: names.some((name) => name.startsWith("assets/")),
    manifest,
    fileNames: names,
    topLevelEntries: [
      ...new Set(names.map((name) => name.split("/")[0])),
    ].slice(0, 20),
    warnings,
  };
}
