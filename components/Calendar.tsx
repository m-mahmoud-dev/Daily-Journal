"use client";
import { useMemo, useState } from "react";
import { addDays, dayKey, type Entry, formatDay, parseDay } from "@/lib/journal";

export function Calendar(props: { entries: Entry[]; selected?: string; onPick: (day: string) => void }) {
  const today = dayKey();
  const [month, setMonth] = useState(today.slice(0, 7));
  const days = useMemo(() => new Set(props.entries.map((e) => e.date)), [props.entries]);

  const first = `${month}-01`;
  const next = addDays(first, 31).slice(0, 7);
  const lead = (parseDay(first).getDay() + 6) % 7; // weeks start on Monday
  const cells: string[] = [];
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) cells.push(d);

  return (
    <section className="calendar" aria-label="Calendar">
      <div className="month">
        <button aria-label="Previous month" onClick={() => setMonth(addDays(first, -1).slice(0, 7))}>
          &#8249;
        </button>
        <span aria-live="polite">{formatDay(first, { month: "long", year: "numeric" })}</span>
        <button aria-label="Next month" disabled={next > today.slice(0, 7)} onClick={() => setMonth(next)}>
          &#8250;
        </button>
      </div>
      <div className="days">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} aria-hidden="true">
            {d}
          </span>
        ))}
        {cells.map((d, i) => (
          <button
            key={d}
            style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}
            className={days.has(d) ? "written" : undefined}
            aria-label={`${formatDay(d, { dateStyle: "long" })}${days.has(d) ? ", written" : ""}`}
            aria-current={d === today ? "date" : undefined}
            aria-pressed={d === props.selected}
            disabled={d > today}
            onClick={() => props.onPick(d)}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </section>
  );
}
