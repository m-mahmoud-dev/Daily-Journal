"use client";
import { useMemo, useState } from "react";
import { type Entry, formatDay, type Mood, MOOD_VALUES, MOODS, moodSeries } from "@/lib/journal";

const W = 640;
const H = 220;
const LEFT = 76;
const RIGHT = 12;
const TOP = 12;
const BOTTOM = 32;
const RANGES = [30, 90];

const describe = (mood: number) =>
  Number.isInteger(mood) ? MOODS[mood as Mood] : `${mood.toFixed(1)} of 5, near ${MOODS[Math.round(mood) as Mood].toLowerCase()}`;
const short = (day: string) => formatDay(day, { month: "short", day: "numeric" });

export function MoodChart({ entries }: { entries: Entry[] }) {
  const [days, setDays] = useState(RANGES[0]);
  const [active, setActive] = useState<number | null>(null);
  const series = useMemo(() => moodSeries(entries, days), [entries, days]);
  const x = (i: number) => LEFT + (i * (W - LEFT - RIGHT)) / (days - 1);
  const y = (mood: number) => TOP + ((5 - mood) * (H - TOP - BOTTOM)) / 4;

  const points = series.flatMap((p, i) => (p.mood === null ? [] : [{ i, date: p.date, mood: p.mood }]));
  // Joins neighbouring days only. A line across a gap would claim moods nobody recorded.
  const path = points.map((p, n) => `${n && points[n - 1].i === p.i - 1 ? "L" : "M"}${x(p.i)},${y(p.mood)}`).join("");
  const hit = active === null ? undefined : points[active];

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((p, n) => {
      if (Math.abs(x(p.i) - at) < Math.abs(x(points[best].i) - at)) best = n;
    });
    setActive(best);
  };
  const step = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setActive((n) => Math.min(points.length - 1, Math.max(0, (n ?? points.length - 1) + by)));
  };

  return (
    <section>
      <div className="row">
        <h2>Mood by day</h2>
        <div className="ranges" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button
              key={r}
              aria-pressed={r === days}
              onClick={() => {
                setDays(r);
                setActive(null);
              }}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>
      {points.length === 0 ? (
        <p className="muted">No moods recorded in this period. Pick one at the top of an entry.</p>
      ) : (
        <>
          <div className="chart">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`Mood on ${points.length} of the last ${days} days. Use the arrow keys to read each day.`}
              tabIndex={0}
              onPointerMove={move}
              onPointerDown={move}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive((n) => n ?? points.length - 1)}
              onBlur={() => setActive(null)}
              onKeyDown={step}
            >
              {MOOD_VALUES.map((m) => (
                <g key={m}>
                  <line className="grid" x1={LEFT} x2={W - RIGHT} y1={y(m)} y2={y(m)} />
                  <text x={LEFT - 12} y={y(m)} dy="0.32em" textAnchor="end">
                    {MOODS[m]}
                  </text>
                </g>
              ))}
              {[0, Math.floor((days - 1) / 2), days - 1].map((i, n) => (
                <text key={i} x={x(i)} y={H - 8} textAnchor={(["start", "middle", "end"] as const)[n]}>
                  {short(series[i].date)}
                </text>
              ))}
              {hit && <line className="cross" x1={x(hit.i)} x2={x(hit.i)} y1={TOP} y2={H - BOTTOM} />}
              <path d={path} />
              {points.map((p) => (
                <circle key={p.i} cx={x(p.i)} cy={y(p.mood)} r={p === hit ? 6 : 4} />
              ))}
            </svg>
            {hit && (
              <div className="tip" role="status" style={{ left: `${Math.min(86, Math.max(14, (x(hit.i) / W) * 100))}%` }}>
                <strong>{describe(hit.mood)}</strong> {short(hit.date)}
              </div>
            )}
          </div>
          <details>
            <summary>Show as a table</summary>
            <table>
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Mood</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.i}>
                    <td>{formatDay(p.date, { dateStyle: "medium" })}</td>
                    <td>{describe(p.mood)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
