"use client";
import { useState } from "react";
import { MIN_PASSPHRASE } from "@/lib/crypto";
import { dayKey, type Entry, toMarkdown } from "@/lib/journal";
import type { JournalStore } from "@/lib/store";
import type { Premium } from "./useLicense";

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong. Try again.");

export function Settings(props: {
  store: JournalStore;
  entries: Entry[];
  premium: Premium;
  lockMinutes: number;
  onLockMinutes: (n: number) => void;
}) {
  const { store, entries } = props;
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState("");

  return (
    <div className="page settings">
      <h1>Settings</h1>
      <PremiumSection premium={props.premium} />

      <section>
        <h2>Backup and export</h2>
        <p>
          Your journal lives only in this browser. Clearing site data deletes it, so save a backup now and then. The backup
          stays encrypted and opens with your passphrase.
        </p>
        <div className="row">
          <button
            onClick={() =>
              store
                .backup()
                .then((text) => {
                  download(`daily-journal-${dayKey()}.json`, text, "application/json");
                  setNote("Backup saved to your downloads.");
                })
                .catch((e) => setNote(messageOf(e)))
            }
          >
            Save encrypted backup
          </button>
          <button
            disabled={!entries.length}
            onClick={() => {
              download(`daily-journal-${dayKey()}.md`, toMarkdown(entries), "text/markdown");
              setNote("Text file saved to your downloads. Anyone who can open it can read it.");
            }}
          >
            Export as readable text
          </button>
        </div>
        <p role="status">{note}</p>
      </section>

      <section>
        <h2>Automatic lock</h2>
        <label>
          Lock after
          <select value={props.lockMinutes} onChange={(e) => props.onLockMinutes(Number(e.target.value))}>
            {[1, 5, 15, 60].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 minute" : `${n} minutes`} without activity
              </option>
            ))}
          </select>
        </label>
      </section>

      <PassphraseSection store={store} />

      <section>
        <h2>Delete journal</h2>
        <p>This removes every entry from this browser. Backups you saved are not touched.</p>
        <label>
          Type delete to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
        <button
          className="danger"
          disabled={typed.trim().toLowerCase() !== "delete"}
          onClick={() => store.destroy().catch((e) => setNote(messageOf(e)))}
        >
          Delete all entries
        </button>
      </section>
    </div>
  );
}

function PremiumSection({ premium }: { premium: Premium }) {
  const [key, setKey] = useState("");
  return (
    <section>
      <h2>Premium</h2>
      {premium.active ? (
        <>
          <p>
            Premium is on. Insights and guided pages are open to you.
            {!premium.license?.sub && ` It runs until ${new Date(premium.license!.exp * 1000).toLocaleDateString("en", { dateStyle: "long" })}.`}
          </p>
          {premium.license?.cus && (
            <button disabled={premium.busy} onClick={() => void premium.manage()}>
              Manage or cancel plan
            </button>
          )}
          <label>
            Licence key, for using premium in another browser
            <input readOnly value={premium.token ?? ""} onFocus={(e) => e.target.select()} />
          </label>
        </>
      ) : (
        <>
          <p>Writing, search, moods, tags, encryption and backups are free, with no limit. Premium adds:</p>
          <ul>
            <li>Mood over time, writing streak and most used tags</li>
            <li>What you wrote on this day in past years</li>
            <li>Guided pages for mornings, evenings, worries and weekly reviews</li>
          </ul>
          {premium.onSale ? (
            <button className="primary" disabled={premium.busy} onClick={() => void premium.upgrade()}>
              {premium.price ? `Get premium, ${premium.price}` : "Get premium"}
            </button>
          ) : (
            <p className="muted">Premium is not on sale yet.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void premium.activate(key);
            }}
          >
            <label>
              Already have a licence key?
              <input value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            </label>
            <button disabled={!key.trim() || premium.busy}>Use key</button>
          </form>
        </>
      )}
      <p role="status">{premium.message}</p>
    </section>
  );
}

function PassphraseSection({ store }: { store: JournalStore }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < MIN_PASSPHRASE) return setNote(`Use at least ${MIN_PASSPHRASE} characters.`);
    if (next !== repeat) return setNote("The two new passphrases are different.");
    setBusy(true);
    try {
      await store.changePassphrase(current, next);
      setCurrent("");
      setNext("");
      setRepeat("");
      setNote("Passphrase changed. Older backups still open with the old one.");
    } catch (err) {
      setNote(messageOf(err));
    }
    setBusy(false);
  }

  const field = (label: string, value: string, set: (v: string) => void, auto: string) => (
    <label>
      {label}
      <input type="password" value={value} onChange={(e) => set(e.target.value)} autoComplete={auto} required />
    </label>
  );
  return (
    <section>
      <h2>Change passphrase</h2>
      <form onSubmit={submit}>
        {field("Current passphrase", current, setCurrent, "current-password")}
        {field("New passphrase", next, setNext, "new-password")}
        {field("Repeat new passphrase", repeat, setRepeat, "new-password")}
        <button disabled={busy}>{busy ? "Working..." : "Change passphrase"}</button>
      </form>
      <p role="status">{note}</p>
    </section>
  );
}
