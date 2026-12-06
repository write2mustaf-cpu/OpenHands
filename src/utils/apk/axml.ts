/** Minimal reader for Android's binary XML (AXML), enough to describe an APK. */

const RES_STRING_POOL_TYPE = 0x0001;
const RES_XML_START_ELEMENT_TYPE = 0x0102;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const UTF8_FLAG = 0x100;

export interface AxmlAttribute {
  name: string;
  value: string | number | boolean | null;
}

export interface AxmlElement {
  name: string;
  attributes: AxmlAttribute[];
  /** Ancestor element names, root first. */
  path: string[];
}

export interface AxmlDocument {
  elements: AxmlElement[];
  strings: string[];
}

function readStringPool(view: DataView, start: number): string[] {
  const count = view.getUint32(start + 8, true);
  const flags = view.getUint32(start + 16, true);
  const stringsStart = view.getUint32(start + 20, true);
  const isUtf8 = (flags & UTF8_FLAG) !== 0;
  const strings: string[] = [];
  const decoder = new TextDecoder();

  for (let i = 0; i < count; i += 1) {
    const offset = view.getUint32(start + 28 + i * 4, true);
    let position = start + stringsStart + offset;
    if (isUtf8) {
      // UTF-16 length then UTF-8 byte length, each 1 or 2 bytes.
      position += view.getUint8(position) & 0x80 ? 2 : 1;
      const byteLength =
        view.getUint8(position) & 0x80
          ? ((view.getUint8(position) & 0x7f) << 8) |
            view.getUint8(position + 1)
          : view.getUint8(position);
      position += view.getUint8(position) & 0x80 ? 2 : 1;
      strings.push(
        decoder.decode(new Uint8Array(view.buffer, position, byteLength)),
      );
    } else {
      const length =
        view.getUint16(position, true) & 0x8000
          ? ((view.getUint16(position, true) & 0x7fff) << 16) |
            view.getUint16(position + 2, true)
          : view.getUint16(position, true);
      position += view.getUint16(position, true) & 0x8000 ? 4 : 2;
      let text = "";
      for (let c = 0; c < length; c += 1) {
        text += String.fromCharCode(view.getUint16(position + c * 2, true));
      }
      strings.push(text);
    }
  }
  return strings;
}

export function parseAxml(bytes: Uint8Array): AxmlDocument {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const strings: string[] = [];
  const resourceIds: number[] = [];
  const elements: AxmlElement[] = [];
  const stack: string[] = [];
  let offset = 8;

  while (offset + 8 <= bytes.byteLength) {
    const type = view.getUint16(offset, true);
    const headerSize = view.getUint16(offset + 2, true);
    const size = view.getUint32(offset + 4, true);
    if (size < 8 || offset + size > bytes.byteLength) break;

    if (type === RES_STRING_POOL_TYPE) {
      strings.push(...readStringPool(view, offset));
    } else if (type === RES_XML_RESOURCE_MAP_TYPE) {
      const count = (size - headerSize) / 4;
      for (let i = 0; i < count; i += 1) {
        resourceIds.push(view.getUint32(offset + headerSize + i * 4, true));
      }
    } else if (type === RES_XML_START_ELEMENT_TYPE) {
      const nameIndex = view.getUint32(offset + 20, true);
      const attributeStart = view.getUint16(offset + 24, true);
      const attributeSize = view.getUint16(offset + 26, true);
      const attributeCount = view.getUint16(offset + 28, true);
      const attributes: AxmlAttribute[] = [];

      for (let i = 0; i < attributeCount; i += 1) {
        const base = offset + headerSize + attributeStart + i * attributeSize;
        const attributeNameIndex = view.getUint32(base + 4, true);
        const rawValue = view.getInt32(base + 8, true);
        const dataType = view.getUint8(base + 15);
        const data = view.getUint32(base + 16, true);
        const name =
          strings[attributeNameIndex] ?? `attr_${attributeNameIndex}`;
        let value: string | number | boolean | null = null;
        if (rawValue >= 0) value = strings[rawValue] ?? null;
        else if (dataType === 0x03) value = strings[data] ?? null;
        else if (dataType === 0x12) value = data !== 0;
        else if (dataType === 0x10 || dataType === 0x11) value = data;
        attributes.push({ name, value });
      }

      const name = strings[nameIndex] ?? `element_${nameIndex}`;
      elements.push({ name, attributes, path: [...stack] });
      stack.push(name);
    } else if (type === 0x0103) {
      stack.pop();
    }

    offset += size;
  }

  return { elements, strings };
}

function attribute(element: AxmlElement, name: string): string | undefined {
  const found = element.attributes.find((entry) => entry.name === name);
  return found && found.value !== null ? String(found.value) : undefined;
}

export interface ApkManifestSummary {
  packageName?: string;
  versionCode?: number;
  versionName?: string;
  minSdk?: number;
  targetSdk?: number;
  permissions: string[];
  activities: number;
  services: number;
  receivers: number;
  providers: number;
  hasApplication: boolean;
}

export function summarizeManifest(document: AxmlDocument): ApkManifestSummary {
  const manifest = document.elements.find(
    (element) => element.name === "manifest",
  );
  const usesSdk = document.elements.find(
    (element) => element.name === "uses-sdk",
  );
  const permissions = document.elements
    .filter((element) => element.name === "uses-permission")
    .map((element) => attribute(element, "name"))
    .filter((name): name is string => Boolean(name));

  const count = (name: string) =>
    document.elements.filter((element) => element.name === name).length;

  const versionCode = manifest && attribute(manifest, "versionCode");

  return {
    packageName: manifest && attribute(manifest, "package"),
    versionCode: versionCode ? Number(versionCode) : undefined,
    versionName: manifest && attribute(manifest, "versionName"),
    minSdk: usesSdk ? Number(attribute(usesSdk, "minSdkVersion")) : undefined,
    targetSdk: usesSdk
      ? Number(attribute(usesSdk, "targetSdkVersion"))
      : undefined,
    permissions: [...new Set(permissions)],
    activities: count("activity"),
    services: count("service"),
    receivers: count("receiver"),
    providers: count("provider"),
    hasApplication: document.elements.some(
      (element) => element.name === "application",
    ),
  };
}
