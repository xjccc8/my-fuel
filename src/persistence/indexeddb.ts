import type { LocalData } from "../backup";

const DATABASE_NAME = "my-fuel-db";
const STORE_NAME = "snapshot";
const SNAPSHOT_KEY = "v1";
const REVISION_KEY = "revision";

export interface SnapshotReadResult {
  exists: boolean;
  value: unknown;
  revision: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to open local database."));
  });
}

export async function readSnapshot(): Promise<SnapshotReadResult> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const store = transaction.objectStore(STORE_NAME);
      const valueRequest = store.get(SNAPSHOT_KEY);
      const keyRequest = store.getKey(SNAPSHOT_KEY);
      const revisionRequest = store.get(REVISION_KEY);
      let value: unknown;
      let exists = false;
      let revision: unknown = 0;
      valueRequest.onsuccess = () => { value = valueRequest.result; };
      keyRequest.onsuccess = () => { exists = keyRequest.result !== undefined; };
      revisionRequest.onsuccess = () => { revision = revisionRequest.result ?? 0; };
      valueRequest.onerror = () => reject(valueRequest.error ?? new Error("Unable to read local database."));
      keyRequest.onerror = () => reject(keyRequest.error ?? new Error("Unable to read local database."));
      revisionRequest.onerror = () => reject(revisionRequest.error ?? new Error("Unable to read local database."));
      transaction.oncomplete = () => {
        if (!Number.isSafeInteger(revision) || (revision as number) < 0) {
          reject(new Error("Saved local data has an invalid revision."));
          return;
        }
        resolve({ exists, value, revision: revision as number });
      };
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to read local database."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Unable to read local database."));
    });
  } finally {
    database.close();
  }
}

export async function writeSnapshot(data: LocalData, expectedRevision?: number): Promise<number> {
  const database = await openDatabase();
  try {
    return await new Promise<number>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const latestSnapshotRequest = store.get(SNAPSHOT_KEY);
      const revisionRequest = store.get(REVISION_KEY);
      let requestsRemaining = 2;
      let currentRevision: unknown = 0;
      let nextRevision = 0;
      let conflict = false;
      let writeError: Error | null = null;
      const checkAndWrite = (): void => {
        requestsRemaining -= 1;
        if (requestsRemaining > 0) return;
        if (!Number.isSafeInteger(currentRevision) || (currentRevision as number) < 0) {
          transaction.abort();
          return;
        }
        if (expectedRevision !== undefined && expectedRevision !== currentRevision) {
          conflict = true;
          transaction.abort();
          return;
        }
        nextRevision = (currentRevision as number) + 1;
        try {
          store.put(data, SNAPSHOT_KEY);
          store.put(nextRevision, REVISION_KEY);
        } catch (error) {
          writeError = error instanceof Error ? error : new Error("Unable to save local database.");
          transaction.abort();
        }
      };
      latestSnapshotRequest.onsuccess = checkAndWrite;
      revisionRequest.onsuccess = () => {
        currentRevision = revisionRequest.result ?? 0;
        checkAndWrite();
      };
      latestSnapshotRequest.onerror = () => reject(latestSnapshotRequest.error ?? new Error("Unable to save local database."));
      revisionRequest.onerror = () => reject(revisionRequest.error ?? new Error("Unable to save local database."));
      transaction.oncomplete = () => resolve(nextRevision);
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save local database."));
      transaction.onabort = () => reject(conflict
        ? new Error("Saved data changed in another tab. Reload before saving your changes.")
        : writeError ?? transaction.error ?? new Error("Unable to save local database."));
    });
  } finally {
    database.close();
  }
}

export async function deleteSnapshot(): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      store.delete(SNAPSHOT_KEY);
      store.delete(REVISION_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to clear local database."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Unable to clear local database."));
    });
  } finally {
    database.close();
  }
}
