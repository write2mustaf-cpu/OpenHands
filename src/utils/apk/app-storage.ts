import type { AppAnalysis } from "./analyze-app";

const DB_NAME = "openhands-uploaded-apps";
const STORE = "apps";
const VERSION = 1;

export interface AppActivity {
  at: number;
  action: string;
}

export interface StoredApp {
  id: string;
  name: string;
  sha256: string;
  size: number;
  kind: "apk" | "zip";
  importedAt: number;
  analysis: AppAnalysis;
  /** Entry names, so the file tree works without unpacking the archive. */
  files: string[];
  /** The uploaded archive, kept so the app survives a restart. */
  blob: Blob;
  /** Newest first; absent on records written before the log existed. */
  activity?: AppActivity[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function listStoredApps(): Promise<StoredApp[]> {
  const apps = await withStore<StoredApp[]>("readonly", (store) =>
    store.getAll(),
  );
  return apps.sort((a, b) => b.importedAt - a.importedAt);
}

export async function findStoredAppByHash(
  sha256: string,
): Promise<StoredApp | undefined> {
  const apps = await listStoredApps();
  return apps.find((app) => app.sha256 === sha256);
}

export async function saveStoredApp(app: StoredApp): Promise<void> {
  await withStore("readwrite", (store) => store.put(app));
}

export async function deleteStoredApp(id: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id));
}
