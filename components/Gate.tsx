"use client";
import { useRef, useState } from "react";
import { MIN_PASSPHRASE } from "@/lib/crypto";
import type { JournalStore } from "@/lib/store";

/** The screen before the journal: create, restore or unlock. */
export function Gate({ store, isNew, notice }: { store: JournalStore; isNew: boolean; notice: string }) {
  const [mode, setMode] = useState<"create" | "restore" | "unlock">(isNew ? "create" : "unlock");
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "create") {
      if (passphrase.length < MIN_PASSPHRASE) return setError(`Use at least ${MIN_PASSPHRASE} characters.`);
      if (passphrase !== repeat) return setError("The two passphrases are different.");
    }
    setBusy(true);
    try {
      if (mode === "create") await store.create(passphrase);
      else if (mode === "unlock") await store.unlock(passphrase);
      else await store.restore(await file.current!.files![0].text(), passphrase);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  const change = (next: "create" | "restore") => {
    setMode(next);
    setError("");
    setPassphrase("");
    setRepeat("");
  };

  return (
    <main className="gate">
      <h1>{{ create: "A journal only you can read", restore: "Restore from a backup", unlock: "Your journal is locked" }[mode]}</h1>
      {mode === "create" && (
        <p>
          Entries are encrypted in this browser with a passphrase you choose. They are not sent to us, and there is no
          account.
        </p>
      )}
      {mode === "restore" && <p>Choose a backup file and enter the passphrase it was made with.</p>}
      {notice && <p className="notice">{notice}</p>}
      <form onSubmit={submit}>
        {mode === "restore" && (
          <label>
            Backup file
            <input ref={file} type="file" accept=".json,application/json" required />
          </label>
        )}
        <label>
          Passphrase
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            autoComplete={mode === "create" ? "new-password" : "current-password"}
            autoFocus
            required
          />
        </label>
        {mode === "create" && (
          <>
            <label>
              Repeat passphrase
              <input
                type="password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                autoComplete="new-password"
                required
              />
            </label>
            <label className="check">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} required />
              <span>I understand that nobody can reset this passphrase. If I lose it, my entries are gone.</span>
            </label>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Working..." : { create: "Create journal", restore: "Restore journal", unlock: "Unlock" }[mode]}
        </button>
      </form>
      {isNew && (
        <button className="link" onClick={() => change(mode === "create" ? "restore" : "create")}>
          {mode === "create" ? "I have a backup file" : "Start a new journal instead"}
        </button>
      )}
    </main>
  );
}
