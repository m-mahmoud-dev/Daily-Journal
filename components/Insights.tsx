"use client";
import { countWords, currentStreak, type Entry, onThisDay, parseDay } from "@/lib/journal";
import { MoodChart } from "./MoodChart";
import type { Premium } from "./useLicense";

export function Insights(props: { entries: Entry[]; premium: Premium; onOpen: (id: string) => void; onUpgrade: () => void }) {
  const { entries } = props;
  if (!props.premium.active) {
    return (
      <div className="page">
        <h1>Insights</h1>
        <p>With premium, this page shows your mood over time, your writing streak, and what you wrote on this day in past years. It is all worked out in your browser.</p>
        <button className="primary" onClick={props.onUpgrade}>
          See premium
        </button>
      </div>
    );
  }

  const memories = onThisDay(entries);
  const tags = new Map<string, number>();
  for (const e of entries) for (const t of e.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
  const topTags = [...tags].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const facts: [string, number][] = [
    ["Days in a row", currentStreak(entries)],
    ["Days written", new Set(entries.map((e) => e.date)).size],
    ["Words", entries.reduce((n, e) => n + countWords(e.body), 0)],
  ];

  return (
    <div className="page">
      <h1>Insights</h1>
      <dl className="facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value.toLocaleString("en")}</dd>
          </div>
        ))}
      </dl>
      <MoodChart entries={entries} />
      <section>
        <h2>On this day</h2>
        {memories.length === 0 && <p className="muted">Nothing from this date in earlier years yet.</p>}
        <ul className="entries">
          {memories.map((e) => (
            <li key={e.id}>
              <button onClick={() => props.onOpen(e.id)}>
                <span className="when">{parseDay(e.date).getFullYear()}</span>
                <span className="what">{e.title || e.body.slice(0, 120) || "No text"}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {topTags.length > 0 && (
        <section>
          <h2>Most used tags</h2>
          <p>{topTags.map(([t, n]) => `${t} (${n})`).join(", ")}</p>
        </section>
      )}
    </div>
  );
}
