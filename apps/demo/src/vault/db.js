// A small promise wrapper around IndexedDB, the browser database the pretend world is kept in.
//
// Every store is a plain key → value map. The service worker can be stopped by the browser at
// any time, so nothing may live only in memory: each change is written here at once.

const DB_NAME = 'onefold-demo';
const DB_VERSION = 1;

/**
 * The stores and what they hold:
 *
 * - items:      vault rows by id (the content hash), like the real DynamoDB table
 * - objects:    stored files by key ("u/demo/files/<id>.jpg"), like the real S3 bucket
 * - devices:    paired PCs by deviceId
 * - sessions:   phone session tokens → expiry (seconds)
 * - pcFiles:    files in the PC's watched folder, by file name
 * - phoneFiles: photos in the phone's gallery, by id
 * - trash:      files moved off a device ("pc:<name>" / "phone:<id>"), for the shell's counters
 * - meta:       small flags, such as "seeded"
 */
export const STORES = ['items', 'objects', 'devices', 'sessions', 'pcFiles', 'phoneFiles', 'trash', 'meta'];

/** @type {Promise<IDBDatabase> | null} */
let opening = null;

function openDatabase() {
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!request.result.objectStoreNames.contains(name)) {
          request.result.createObjectStore(name);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
  });
  return opening;
}

/**
 * Runs one request against one store and resolves with its result.
 * @param {string} storeName
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest} makeRequest
 */
async function run(storeName, mode, makeRequest) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = makeRequest(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** @param {string} store @param {string} key */
export function get(store, key) {
  return run(store, 'readonly', (s) => s.get(key));
}

/** @param {string} store @param {string} key @param {any} value */
export function put(store, key, value) {
  return run(store, 'readwrite', (s) => s.put(value, key));
}

/** @param {string} store @param {string} key */
export function remove(store, key) {
  return run(store, 'readwrite', (s) => s.delete(key));
}

/** Every value in a store. @param {string} store @returns {Promise<any[]>} */
export function values(store) {
  return run(store, 'readonly', (s) => s.getAll());
}

/** Every key in a store. @param {string} store @returns {Promise<string[]>} */
export function keys(store) {
  return run(store, 'readonly', (s) => s.getAllKeys());
}

/** Empties every store (used by "Start over"). */
export async function clearAll() {
  for (const store of STORES) {
    await run(store, 'readwrite', (s) => s.clear());
  }
}
