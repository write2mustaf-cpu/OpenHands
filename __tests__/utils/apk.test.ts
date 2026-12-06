import { describe, expect, it } from "vitest";

import { summarizeManifest, type AxmlDocument } from "#/utils/apk/axml";
import { openZip } from "#/utils/apk/zip";
import { analyzeApp } from "#/utils/apk/analyze-app";

/** Builds a store-only ZIP so the reader is exercised without a real APK. */
function buildZip(files: Record<string, string>): ArrayBuffer {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);

    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }

  const centralSize = centrals.reduce(
    (total, entry) => total + entry.length,
    0,
  );
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const parts = [...locals, ...centrals, eocd];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const buffer = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    buffer.set(part, cursor);
    cursor += part.length;
  }
  return buffer.buffer;
}

describe("apk analysis", () => {
  it("lists and reads ZIP entries", async () => {
    const zip = openZip(buildZip({ "assets/app.txt": "hello" }));

    expect(zip.entries.map((entry) => entry.name)).toEqual(["assets/app.txt"]);
    expect(new TextDecoder().decode(await zip.read("assets/app.txt"))).toBe(
      "hello",
    );
  });

  it("describes a zipped project without a manifest", async () => {
    const file = new File(
      [buildZip({ "src/Main.kt": "fun main() {}" })],
      "project.zip",
    );

    const analysis = await analyzeApp(file);

    expect(analysis.kind).toBe("zip");
    expect(analysis.entryCount).toBe(1);
    expect(analysis.hasSignature).toBe(false);
    expect(analysis.manifest).toBeUndefined();
  });

  it("rejects a file that is not an archive", async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], "broken.apk");

    await expect(analyzeApp(file)).rejects.toThrow(/not a readable APK/);
  });

  it("rejects an empty file before reading it", async () => {
    await expect(analyzeApp(new File([], "empty.apk"))).rejects.toThrow(
      /empty/,
    );
  });

  it("summarizes manifest elements, permissions and SDK levels", () => {
    const document: AxmlDocument = {
      strings: [],
      elements: [
        {
          name: "manifest",
          path: [],
          attributes: [
            { name: "package", value: "com.example.app" },
            { name: "versionCode", value: 12 },
            { name: "versionName", value: "1.2" },
          ],
        },
        {
          name: "uses-sdk",
          path: ["manifest"],
          attributes: [
            { name: "minSdkVersion", value: 23 },
            { name: "targetSdkVersion", value: 35 },
          ],
        },
        {
          name: "uses-permission",
          path: ["manifest"],
          attributes: [{ name: "name", value: "android.permission.INTERNET" }],
        },
        {
          name: "uses-permission",
          path: ["manifest"],
          attributes: [{ name: "name", value: "android.permission.INTERNET" }],
        },
        { name: "activity", path: ["manifest", "application"], attributes: [] },
        { name: "service", path: ["manifest", "application"], attributes: [] },
      ],
    };

    const summary = summarizeManifest(document);

    expect(summary).toMatchObject({
      packageName: "com.example.app",
      versionCode: 12,
      versionName: "1.2",
      minSdk: 23,
      targetSdk: 35,
      activities: 1,
      services: 1,
      receivers: 0,
      hasApplication: false,
    });
    expect(summary.permissions).toEqual(["android.permission.INTERNET"]);
  });
});
