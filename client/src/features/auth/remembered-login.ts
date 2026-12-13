// "Remember password" on /login: the email and password of the last login made with the box
// ticked, kept on this device only.
//
// The pair is stored AES-GCM encrypted in IndexedDB under a non-extractable key, so it cannot be
// read as text from the browser's storage. This is not protection against someone who can use
// this browser profile (the login form is filled in for them), nor against script running on
// this origin.
//
// Every function fails quietly: without IndexedDB or WebCrypto (some private modes, plain http on
// a LAN address) the login page simply does not remember.

const DB_NAME = "pantau-inspeksi";
const STORE = "remembered-login";
const RECORD_KEY = "current";

export interface RememberedLogin {
  email: string;
  password: string;
}

interface StoredRecord {
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function loadRememberedLogin(): Promise<RememberedLogin | null> {
  try {
    const record = await run<StoredRecord | undefined>("readonly", (store) => store.get(RECORD_KEY));
    if (!record) return null;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, record.key, record.data);
    return JSON.parse(new TextDecoder().decode(plain)) as RememberedLogin;
  } catch {
    return null;
  }
}

export async function saveRememberedLogin(login: RememberedLogin): Promise<void> {
  try {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(login)));
    await run("readwrite", (store) => store.put({ key, iv, data } satisfies StoredRecord, RECORD_KEY));
  } catch {
    // Not remembering is acceptable; failing the login over it is not.
  }
}

export async function clearRememberedLogin(): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete(RECORD_KEY));
  } catch {
    // Nothing stored, or no storage available.
  }
}
