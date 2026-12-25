"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { countWords, type Entry, formatDay, MOOD_VALUES, MOODS, parseTags } from "@/lib/journal";
import type { Premium } from "./useLicense";

const GUIDES = {
  "Morning start": ["How did I sleep, and how do I feel?", "What matters most today?", "What could get in the way?"],
  "Evening review": ["What happened today?", "What went well, and why?", "What would I do differently?"],
  "Three good things": ["The first good thing", "The second", "The third", "What made them possible?"],
  "Sort out a worry": ["What am I worried about?", "What do I know for certain?", "What is one thing I can do about it?"],
  "Week in review": ["What am I glad I did?", "What drained me?", "What do I want from next week?"],
};

export function Editor(props: {
  entry: Entry;
  premium: Premium;
  onChange: (patch: Partial<Entry>) => void;
  onDelete: () => Promise<void>;
  onUpgrade: () => void;
}) {
  const { entry, onChange } = props;
  const [tags, setTags] = useState(entry.tags.join(", "));
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const body = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = body.current!;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [entry.body]);

  const applyGuide = (name: string) => {
    const text = GUIDES[name as keyof typeof GUIDES].map((q) => `${q}\n\n`).join("\n");
    onChange({ body: entry.body.trim() ? `${entry.body.trimEnd()}\n\n${text}` : text, title: entry.title || name });
    body.current?.focus();
  };

  const words = countWords(entry.body);
  return (
    <article className="page">
      <div className="dateline">
        <h1>{formatDay(entry.date)}</h1>
        <label>
          <span className="hidden">Entry date</span>
          <input type="date" value={entry.date} onChange={(e) => e.target.value && onChange({ date: e.target.value })} />
        </label>
      </div>

      <fieldset className="moods">
        <legend>How was it?</legend>
        {MOOD_VALUES.map((m) => (
          <button key={m} type="button" aria-pressed={entry.mood === m} onClick={() => onChange({ mood: entry.mood === m ? null : m })}>
            {MOODS[m]}
          </button>
        ))}
      </fieldset>

      <input
        className="title"
        aria-label="Title"
        placeholder="Title (optional)"
        value={entry.title}
        onChange={(e) => onChange({ title: e.target.value })}
      />
      <textarea
        ref={body}
        className="body"
        aria-label="Entry"
        placeholder="Start writing"
        value={entry.body}
        onChange={(e) => onChange({ body: e.target.value })}
        autoFocus
      />

      <footer className="tools">
        <label>
          Tags
          <input
            value={tags}
            placeholder="family, work"
            onChange={(e) => {
              setTags(e.target.value);
              onChange({ tags: parseTags(e.target.value) });
            }}
          />
        </label>
        {props.premium.active ? (
          <label>
            Guided page
            <select value="" onChange={(e) => applyGuide(e.target.value)}>
              <option value="" disabled>
                Choose one
              </option>
              {Object.keys(GUIDES).map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
        ) : (
          <button className="link" onClick={props.onUpgrade}>
            Guided pages (premium)
          </button>
        )}
        <span className="muted">
          {words} {words === 1 ? "word" : "words"}
        </span>
        {confirming ? (
          <span className="confirm">
            Delete this entry for good?
            <button className="danger" onClick={() => props.onDelete().catch(() => setError("The entry could not be deleted. Try again."))}>
              Delete
            </button>
            <button onClick={() => setConfirming(false)}>Keep</button>
          </span>
        ) : (
          <button className="link" onClick={() => setConfirming(true)}>
            Delete entry
          </button>
        )}
      </footer>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}
