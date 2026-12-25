import { makeBackup, readBackup } from "./backup";
import * as vaults from "./crypto";
import * as db from "./db";
import { dayKey, type Entry, isBlank, newEntry, sortEntries } from "./journal";

export interface State {
  phase: "loading" | "new" | "locked" | "open";
  entries: Entry[];
  save: "saved" | "saving" | "failed";
  /** Records that could not be decrypted. They are kept on disk and in backups. */
  unreadable: number;
}

export const INITIAL: State = { phase: "loading", entries: [], save: "saved", unreadable: 0 };
const SAVE_DELAY = 500;

/** Holds the decrypted journal while it is unlocked, and writes changes back encrypted. */
export class JournalStore {
  private state = INITIAL;
  private listeners = new Set<() => void>();
  private key: CryptoKey | null = null;
  private dirty = new Map<string, Entry>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private channel = new BroadcastChannel("daily-journal");

  constructor() {
    this.channel.onmessage = (e) => {
      if (e.data === "reset") location.reload();
      else if (this.key) void this.reload();
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.state;
  hasUnsaved = () => this.dirty.size > 0 || this.state.save !== "saved";

  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  async init() {
    this.set({ phase: (await db.getVault()) ? "locked" : "new" });
  }

  async create(passphrase: string) {
    const { vault, key } = await vaults.createVault(passphrase);
    await db.createJournal(vault);
    this.key = key;
    this.channel.postMessage("reset");
    // Asks the browser not to clear the journal when disk space runs low.
    void navigator.storage?.persist?.();
    this.set({ phase: "open", entries: [newEntry()], unreadable: 0 });
  }

  async restore(text: string, passphrase: string) {
    const { vault, entries } = readBackup(text);
    // Check the passphrase first, so a backup nobody can open is never installed.
    await vaults.unlockVault(vault, passphrase);
    await db.createJournal(vault, entries);
    this.channel.postMessage("reset");
    void navigator.storage?.persist?.();
    await this.unlock(passphrase);
  }

  async unlock(passphrase: string) {
    const vault = await db.getVault();
    if (!vault) return this.set({ phase: "new" });
    this.key = await vaults.unlockVault(vault, passphrase);
    await this.reload();
    // Open on today's page, ready to write.
    if (!this.state.entries.some((e) => e.date === dayKey())) this.add(newEntry());
    this.set({ phase: "open", save: "saved" });
  }

  private async reload() {
    const key = this.key;
    if (!key) return;
    const records = await db.getEntries();
    const results = await Promise.allSettled(records.map((r) => vaults.open(key, r, r.id)));
    if (this.key !== key) return;
    const merged = new Map<string, Entry>();
    for (const r of results) if (r.status === "fulfilled") merged.set((r.value as Entry).id, r.value as Entry);
    // What is being typed in this tab wins over what another tab saved.
    for (const e of this.state.entries) if (isBlank(e) && !merged.has(e.id)) merged.set(e.id, e);
    for (const [id, e] of this.dirty) merged.set(id, e);
    this.set({
      entries: sortEntries([...merged.values()]),
      unreadable: results.filter((r) => r.status === "rejected").length,
    });
  }

  /** Shows a blank entry. Nothing is written until it is edited. */
  add(entry: Entry) {
    this.set({ entries: sortEntries([...this.state.entries.filter((e) => !isBlank(e) || this.dirty.has(e.id)), entry]) });
  }

  update(id: string, patch: Partial<Entry>) {
    const old = this.state.entries.find((e) => e.id === id);
    if (!old) return;
    const next = { ...old, ...patch, updatedAt: Date.now() };
    this.dirty.set(id, next);
    this.set({ entries: sortEntries(this.state.entries.map((e) => (e.id === id ? next : e))), save: "saving" });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY);
  }

  /** Writes run one at a time, so an older version can never land after a newer one. */
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Returns false if something could not be saved. The text is kept for another try. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    return this.enqueue(async () => {
      const key = this.key;
      if (!key || !this.dirty.size) return true;
      try {
        for (const [id, entry] of [...this.dirty]) {
          await db.putEntry({ id, ...(await vaults.seal(key, entry, id)) });
          if (this.dirty.get(id) === entry) this.dirty.delete(id);
        }
        this.channel.postMessage("changed");
        if (!this.dirty.size) this.set({ save: "saved" });
        return true;
      } catch {
        this.set({ save: "failed" });
        return false;
      }
    });
  }

  remove(id: string) {
    return this.enqueue(async () => {
      await db.deleteEntry(id);
      this.dirty.delete(id);
      this.set({
        entries: this.state.entries.filter((e) => e.id !== id),
        save: this.dirty.size ? this.state.save : "saved",
      });
      this.channel.postMessage("changed");
    });
  }

  /** Stays open if the last words could not be saved, rather than dropping them. */
  async lock() {
    if (!(await this.flush()) || this.dirty.size) return;
    this.key = null;
    this.set({ phase: "locked", entries: [], save: "saved", unreadable: 0 });
  }

  async changePassphrase(current: string, next: string) {
    const vault = await db.getVault();
    if (!vault) throw new Error("There is no journal in this browser.");
    await db.putVault(await vaults.changePassphrase(vault, current, next));
  }

  async backup(): Promise<string> {
    if (!(await this.flush())) throw new Error("Your latest changes could not be saved, so the backup was not made.");
    const vault = await db.getVault();
    if (!vault) throw new Error("There is no journal in this browser.");
    return makeBackup(vault, await db.getEntries());
  }

  async destroy() {
    clearTimeout(this.timer);
    await this.enqueue(async () => {
      this.dirty.clear();
      await db.deleteJournal();
      this.key = null;
    });
    this.channel.postMessage("reset");
    this.set({ ...INITIAL, phase: "new" });
  }
}
