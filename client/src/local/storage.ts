import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";

/**
 * Where the phone app keeps its database file.
 *
 * Android: the app's private files folder. It survives app updates and is removed
 * only when the app is uninstalled (or its data is cleared). Saves go to a temporary
 * file first, which then replaces the old one, so a crash mid-save can't corrupt the database.
 *
 * Browser (development): IndexedDB.
 */

const FILE = "fitforge.db";
const TMP = `${FILE}.tmp`;
const native = Capacitor.isNativePlatform();

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function loadDatabaseFile(): Promise<Uint8Array | null> {
  if (native) {
    // The temporary file only exists alone if the app stopped between the two steps of a save.
    for (const path of [FILE, TMP]) {
      try {
        const { data } = await Filesystem.readFile({ path, directory: Directory.Data });
        return typeof data === "string" ? fromBase64(data) : new Uint8Array(await data.arrayBuffer());
      } catch {
        // Not there: try the next one.
      }
    }
    return null; // First run.
  }
  return idb<Uint8Array | null>("readonly", (store) => store.get(FILE)).then((v) => v ?? null);
}

export async function saveDatabaseFile(bytes: Uint8Array): Promise<void> {
  if (native) {
    await Filesystem.writeFile({ path: TMP, directory: Directory.Data, data: toBase64(bytes) });
    await Filesystem.deleteFile({ path: FILE, directory: Directory.Data }).catch(() => undefined);
    await Filesystem.rename({ from: TMP, to: FILE, directory: Directory.Data, toDirectory: Directory.Data });
    return;
  }
  await idb("readwrite", (store) => store.put(bytes, FILE));
}

function idb<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("fitforge", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = op(db.transaction("files", mode).objectStore("files"));
      req.onsuccess = () => {
        resolve(req.result as T);
        db.close();
      };
      req.onerror = () => {
        reject(req.error);
        db.close();
      };
    };
  });
}
