import type { Sealed, Vault } from "./crypto";

/** Everything here is ciphertext, apart from the vault header and the licence. */
export interface EntryRecord extends Sealed {
  id: string;
}

let connection: Promise<IDBDatabase> | null = null;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("daily-journal", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("meta");
      req.result.createObjectStore("entries", { keyPath: "id" });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      db.onclose = () => (connection = null);
      resolve(db);
    };
    req.onerror = () => {
      connection = null;
      reject(req.error);
    };
  });
  return connection;
}

/** Resolves when the transaction has committed, not when the request has been accepted. */
async function run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["meta", "entries"], mode);
    const req = work(tx);
    tx.oncomplete = () => resolve(req?.result as T);
    tx.onabort = () => reject(tx.error ?? new Error("Storage was interrupted."));
  });
}

export const getVault = () => run<Vault | undefined>("readonly", (tx) => tx.objectStore("meta").get("vault"));
export const putVault = (vault: Vault) =>
  run("readwrite", (tx) => {
    tx.objectStore("meta").put(vault, "vault");
  });

export const getLicense = () => run<string | undefined>("readonly", (tx) => tx.objectStore("meta").get("license"));
export const putLicense = (token: string | null) =>
  run("readwrite", (tx) => {
    if (token) tx.objectStore("meta").put(token, "license");
    else tx.objectStore("meta").delete("license");
  });

export const getEntries = () => run<EntryRecord[]>("readonly", (tx) => tx.objectStore("entries").getAll());
export const putEntry = (record: EntryRecord) =>
  run("readwrite", (tx) => {
    tx.objectStore("entries").put(record);
  });
export const deleteEntry = (id: string) =>
  run("readwrite", (tx) => {
    tx.objectStore("entries").delete(id);
  });

/** One transaction. `add` fails if a vault is already there, so a journal is never overwritten. */
export const createJournal = (vault: Vault, entries: EntryRecord[] = []) =>
  run("readwrite", (tx) => {
    tx.objectStore("meta").add(vault, "vault");
    for (const e of entries) tx.objectStore("entries").put(e);
  });

/** The licence stays, so deleting a journal does not lose a paid plan. */
export const deleteJournal = () =>
  run("readwrite", (tx) => {
    tx.objectStore("meta").delete("vault");
    tx.objectStore("entries").clear();
  });
