import type { LocalData } from "../backup";

const DATABASE_NAME = "my-fuel-db";
const STORE_NAME = "snapshot";
const SNAPSHOT_KEY = "v1";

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

export async function readSnapshot(): Promise<LocalData | undefined> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
      request.onsuccess = () => resolve(request.result as LocalData | undefined);
      request.onerror = () => reject(request.error ?? new Error("Unable to read local database."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to read local database."));
    });
  } finally {
    database.close();
  }
}

export async function writeSnapshot(data: LocalData): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(data, SNAPSHOT_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save local database."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Unable to save local database."));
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
      transaction.objectStore(STORE_NAME).delete(SNAPSHOT_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to clear local database."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Unable to clear local database."));
    });
  } finally {
    database.close();
  }
}
