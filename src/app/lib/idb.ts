import { openDB, type IDBPDatabase } from "idb";

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB("ecart", 1, {
    upgrade(d) {
      d.createObjectStore("kv");
    },
  });
  return dbPromise;
}

/** Tiny key-value store on IndexedDB. Failures (private mode, quota) resolve quietly. */
export async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    return (await (await db()).get("kv", key)) as T | undefined;
  } catch {
    return undefined;
  }
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  try {
    await (await db()).put("kv", value, key);
  } catch {
    /* storage unavailable: the app still works, it just won't remember */
  }
}

export async function idbDel(key: string): Promise<void> {
  try {
    await (await db()).delete("kv", key);
  } catch {
    /* ignore */
  }
}
