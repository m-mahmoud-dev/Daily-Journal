import { describe, expect, it } from "vitest";
import { makeBackup, readBackup } from "@/lib/backup";
import { changePassphrase, createVault, open, seal, unlockVault, WrongPassphraseError } from "@/lib/crypto";
import {
  addDays, currentStreak, type Entry, moodSeries, newEntry, onThisDay, parseTags, searchEntries, toMarkdown,
} from "@/lib/journal";
import { isCurrent, readLicense, signLicense } from "@/lib/license";

const entry = (date: string, patch: Partial<Entry> = {}): Entry => ({ ...newEntry(date), ...patch });

describe("encryption", () => {
  it("opens with the right passphrase only, and hides the text", async () => {
    const { vault, key } = await createVault("correct horse battery");
    const sealed = await seal(key, { body: "secret" }, "a");
    expect(atob(sealed.data.replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("secret");
    expect(await open(await unlockVault(vault, "correct horse battery"), sealed, "a")).toEqual({ body: "secret" });
    await expect(unlockVault(vault, "wrong")).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("rejects a record moved to another id", async () => {
    const { key } = await createVault("correct horse battery");
    await expect(open(key, await seal(key, 1, "a"), "b")).rejects.toThrow();
  });

  it("keeps old entries readable after a passphrase change", async () => {
    const { vault, key } = await createVault("the first one");
    const sealed = await seal(key, "hello", "a");
    const next = await changePassphrase(vault, "the first one", "the second one");
    expect(await open(await unlockVault(next, "the second one"), sealed, "a")).toBe("hello");
    await expect(unlockVault(next, "the first one")).rejects.toThrow();
    await expect(changePassphrase(vault, "wrong", "x")).rejects.toThrow();
  });
});

describe("backup", () => {
  it("survives a round trip and refuses damaged files", async () => {
    const { vault } = await createVault("correct horse battery");
    const rows = [{ id: "a", iv: "x", data: "y" }];
    const text = makeBackup(vault, rows);
    expect(readBackup(text)).toEqual({ vault, entries: rows });
    for (const bad of ["", "null", "{}", text.replace('"salt"', '"s"'), text.replace(/"iterations":\d+/, '"iterations":1e12'), text.replace('"id":"a"', '"id":1')]) {
      expect(() => readBackup(bad)).toThrow();
    }
  });
});

describe("journal", () => {
  it("steps over month ends and clock changes", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
  });

  it("counts a streak that ends today or yesterday", () => {
    const list = ["2026-03-01", "2026-03-02", "2026-03-02", "2026-02-27"].map((d) => entry(d));
    expect(currentStreak(list, "2026-03-02")).toBe(2);
    expect(currentStreak(list, "2026-03-03")).toBe(2);
    expect(currentStreak(list, "2026-03-04")).toBe(0);
  });

  it("averages moods by day and leaves gaps empty", () => {
    const list = [entry("2026-03-03", { mood: 2 }), entry("2026-03-03", { mood: 5 }), entry("2026-03-02")];
    expect(moodSeries(list, 2, "2026-03-03")).toEqual([
      { date: "2026-03-02", mood: null },
      { date: "2026-03-03", mood: 3.5 },
    ]);
  });

  it("searches words and whole tags", () => {
    const list = [entry("2026-01-01", { body: "Long walk", tags: ["work"] }), entry("2026-01-02", { body: "workshop" })];
    expect(searchEntries(list, "WALK long")).toHaveLength(1);
    expect(searchEntries(list, "work")).toHaveLength(2);
    expect(searchEntries(list, "#work")).toHaveLength(1);
    expect(parseTags(" #Work, work,, new home ")).toEqual(["work", "new home"]);
  });

  it("finds this day in earlier years only", () => {
    const list = ["2024-05-01", "2025-05-01", "2025-05-02", "2026-05-01"].map((d) => entry(d));
    expect(onThisDay(list, "2026-05-01").map((e) => e.date)).toEqual(["2025-05-01", "2024-05-01"]);
  });

  it("exports oldest first", () => {
    const text = toMarkdown([entry("2026-01-02", { body: "b" }), entry("2026-01-01", { title: "T", mood: 4, tags: ["x"] })]);
    expect(text).toBe("## 2026-01-01 - T\n\nMood: Good | Tags: x\n\n## 2026-01-02\n\nb");
  });
});

describe("licence", () => {
  it("accepts our signature and nothing else", async () => {
    const make = async () => {
      const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      return [await crypto.subtle.exportKey("jwk", pair.privateKey), await crypto.subtle.exportKey("jwk", pair.publicKey)];
    };
    const [priv, pub] = await make();
    const [otherPriv] = await make();
    const token = await signLicense(priv, { sub: "sub_1", cus: "cus_1" });
    const read = await readLicense(pub, token);
    expect(read?.sub).toBe("sub_1");
    expect(isCurrent(read)).toBe(true);
    expect(isCurrent(await readLicense(pub, await signLicense(priv, {}, -1)))).toBe(false);
    const forged = `${btoa(JSON.stringify({ iat: 0, exp: 9e9 }))}.${token.split(".")[1]}`;
    for (const bad of [forged, await signLicense(otherPriv, {}), "", "a.b", `${token}.x`]) {
      expect(await readLicense(pub, bad)).toBeNull();
    }
  });
});
