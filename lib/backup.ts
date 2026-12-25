import type { Sealed, Vault } from "./crypto";
import type { EntryRecord } from "./db";

const FORMAT = "daily-journal-backup";

export const makeBackup = (vault: Vault, entries: EntryRecord[]) =>
  JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), vault, entries });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isSealed = (v: unknown): v is Sealed & Record<string, unknown> =>
  isObject(v) && typeof v.iv === "string" && typeof v.data === "string";

export function readBackup(text: string): { vault: Vault; entries: EntryRecord[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file is not a Daily Journal backup.");
  }
  if (!isObject(raw) || raw.format !== FORMAT) throw new Error("This file is not a Daily Journal backup.");
  if (raw.version !== 1) throw new Error("This backup was made by a newer version of the app.");
  const { vault, entries } = raw;
  if (
    !isObject(vault) ||
    vault.version !== 1 ||
    typeof vault.salt !== "string" ||
    typeof vault.iterations !== "number" ||
    !Number.isInteger(vault.iterations) ||
    vault.iterations < 1 ||
    vault.iterations > 10_000_000 ||
    !isSealed(vault.wrappedKey) ||
    !Array.isArray(entries) ||
    !entries.every((e) => isSealed(e) && typeof e.id === "string")
  ) {
    throw new Error("This backup is damaged.");
  }
  return {
    vault: vault as unknown as Vault,
    entries: entries.map((e) => ({ id: e.id, iv: e.iv, data: e.data })),
  };
}
