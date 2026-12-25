"use client";
import { useEffect, useMemo, useState } from "react";
import { addDays, dayKey, type Entry, formatDay, isBlank, newEntry, searchEntries } from "@/lib/journal";
import type { JournalStore, State } from "@/lib/store";
import { Calendar } from "./Calendar";
import { Editor } from "./Editor";
import { Insights } from "./Insights";
import { Settings } from "./Settings";
import type { Premium } from "./useLicense";

const LOCK_KEY = "auto-lock-minutes";
const SAVE_TEXT = { saved: "Saved", saving: "Saving...", failed: "Not saved. Your text is still here." };

export function Journal({ store, state, premium }: { store: JournalStore; state: State; premium: Premium }) {
  const { entries } = state;
  const [view, setView] = useState<"write" | "insights" | "settings">("write");
  const [selected, setSelected] = useState(() => entries.find((e) => e.date === dayKey())?.id);
  const [query, setQuery] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [lockMinutes, setLockMinutes] = useState(() => Number(localStorage.getItem(LOCK_KEY)) || 5);

  useAutoLock(store, lockMinutes);

  const written = useMemo(() => entries.filter((e) => !isBlank(e)), [entries]);
  const found = useMemo(() => searchEntries(written, query), [written, query]);
  const current = entries.find((e) => e.id === selected);

  const show = (id: string) => {
    setSelected(id);
    setView("write");
    setListOpen(false);
  };
  const write = (date?: string) => {
    const blank = entries.find((e) => isBlank(e) && e.date === (date ?? dayKey()));
    const entry = blank ?? newEntry(date);
    if (!blank) store.add(entry);
    show(entry.id);
  };
  const openDay = (date: string) => {
    const existing = written.find((e) => e.date === date);
    if (existing) show(existing.id);
    else write(date);
  };

  return (
    <div className="shell">
      <header className="bar">
        <button className="only-small" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
          Entries
        </button>
        <nav aria-label="Main">
          {(["write", "insights", "settings"] as const).map((v) => (
            <button
              key={v}
              aria-current={view === v ? "page" : undefined}
              onClick={() => {
                setView(v);
                setListOpen(false);
              }}
            >
              {{ write: "Journal", insights: "Insights", settings: "Settings" }[v]}
            </button>
          ))}
        </nav>
        <span className={`save ${state.save}`} role="status">
          {SAVE_TEXT[state.save]}
        </span>
        {state.save === "failed" && <button onClick={() => void store.flush()}>Try again</button>}
        <button onClick={() => void store.lock()}>Lock</button>
      </header>

      <aside className={listOpen ? "side open" : "side"} aria-label="Entries">
        <button className="primary" onClick={() => write()}>
          New entry
        </button>
        <Calendar entries={written} selected={current?.date} onPick={openDay} />
        <input
          type="search"
          aria-label="Search entries"
          placeholder="Search words or #tag"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {state.unreadable > 0 && (
          <p className="error">
            {state.unreadable} {state.unreadable === 1 ? "entry" : "entries"} could not be read. They are kept in your
            backups.
          </p>
        )}
        {found.length === 0 ? (
          <p className="muted">{query ? "No entries match." : "What you write will be listed here."}</p>
        ) : (
          <ul className="entries">
            {found.map((e) => (
              <li key={e.id}>
                <button aria-current={e.id === selected && view === "write" ? "true" : undefined} onClick={() => show(e.id)}>
                  <span className="when">{dayName(e)}</span>
                  <span className="what">{e.title || e.body.trim().slice(0, 80) || "No text"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <main className={listOpen ? "stage covered" : "stage"}>
        {view === "write" &&
          (current ? (
            <Editor
              key={current.id}
              entry={current}
              premium={premium}
              onChange={(patch) => store.update(current.id, patch)}
              onDelete={() => store.remove(current.id)}
              onUpgrade={() => setView("settings")}
            />
          ) : (
            <div className="page">
              <h1>No entry open</h1>
              <p>
                <button className="primary" onClick={() => write()}>
                  Write about today
                </button>
              </p>
            </div>
          ))}
        {view === "insights" && (
          <Insights entries={written} premium={premium} onOpen={show} onUpgrade={() => setView("settings")} />
        )}
        {view === "settings" && (
          <Settings
            store={store}
            entries={written}
            premium={premium}
            lockMinutes={lockMinutes}
            onLockMinutes={(n) => {
              localStorage.setItem(LOCK_KEY, String(n));
              setLockMinutes(n);
            }}
          />
        )}
      </main>
    </div>
  );
}

function dayName(e: Entry): string {
  const today = dayKey();
  if (e.date === today) return "Today";
  if (e.date === addDays(today, -1)) return "Yesterday";
  return formatDay(e.date, { dateStyle: "medium" });
}

function useAutoLock(store: JournalStore, minutes: number) {
  useEffect(() => {
    let last = Date.now();
    const active = () => (last = Date.now());
    // Compares clock times, so a laptop that slept locks as soon as it wakes.
    const timer = setInterval(() => {
      if (Date.now() - last > minutes * 60_000) void store.lock();
    }, 2000);
    const hidden = () => {
      if (document.visibilityState === "hidden") void store.flush();
    };
    const leaving = (e: BeforeUnloadEvent) => {
      if (!store.hasUnsaved()) return;
      void store.flush();
      e.preventDefault();
    };
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    events.forEach((name) => addEventListener(name, active, { passive: true }));
    document.addEventListener("visibilitychange", hidden);
    addEventListener("beforeunload", leaving);
    return () => {
      clearInterval(timer);
      events.forEach((name) => removeEventListener(name, active));
      document.removeEventListener("visibilitychange", hidden);
      removeEventListener("beforeunload", leaving);
    };
  }, [store, minutes]);
}
