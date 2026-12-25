export type Mood = 1 | 2 | 3 | 4 | 5;
export const MOODS: Record<Mood, string> = { 1: "Awful", 2: "Low", 3: "Okay", 4: "Good", 5: "Great" };
export const MOOD_VALUES: Mood[] = [1, 2, 3, 4, 5];

export interface Entry {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  title: string;
  body: string;
  mood: Mood | null;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export function dayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Noon keeps the day right when clocks change. */
export function parseDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(key: string, n: number): string {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export const formatDay = (key: string, options: Intl.DateTimeFormatOptions = { dateStyle: "full" }) =>
  parseDay(key).toLocaleDateString("en", options);

export function newEntry(date = dayKey()): Entry {
  const now = Date.now();
  return { id: crypto.randomUUID(), date, title: "", body: "", mood: null, tags: [], createdAt: now, updatedAt: now };
}

export const isBlank = (e: Entry) => !e.title.trim() && !e.body.trim() && e.mood === null && e.tags.length === 0;

export const sortEntries = (list: Entry[]) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

export const parseTags = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((t) => t.trim().replace(/^#/, "").toLowerCase())
      .filter(Boolean),
  ),
];

/** Every word must appear somewhere in the entry. #word matches a whole tag. */
export function searchEntries(list: Entry[], query: string): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((e) => {
    const text = `${e.title}\n${e.body}\n${e.tags.join("\n")}`.toLowerCase();
    return words.every((w) => (w.length > 1 && w.startsWith("#") ? e.tags.includes(w.slice(1)) : text.includes(w)));
  });
}

export const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Days in a row up to today. Today not being written yet does not break it. */
export function currentStreak(list: Entry[], today = dayKey()): number {
  const days = new Set(list.map((e) => e.date));
  let day = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/** Average mood for each of the last `days` days; null where none was recorded. */
export function moodSeries(list: Entry[], days: number, today = dayKey()): { date: string; mood: number | null }[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    const moods = list.flatMap((e) => (e.date === date && e.mood ? [e.mood] : []));
    return { date, mood: moods.length ? moods.reduce((a: number, b) => a + b, 0) / moods.length : null };
  });
}

export const onThisDay = (list: Entry[], today = dayKey()) =>
  sortEntries(list.filter((e) => e.date.slice(5) === today.slice(5) && e.date < today));

export function toMarkdown(list: Entry[]): string {
  return sortEntries(list)
    .reverse()
    .map((e) => {
      const facts = [e.mood && `Mood: ${MOODS[e.mood]}`, e.tags.length && `Tags: ${e.tags.join(", ")}`].filter(Boolean);
      return [`## ${e.date}${e.title ? ` - ${e.title}` : ""}`, facts.join(" | "), e.body].filter(Boolean).join("\n\n");
    })
    .join("\n\n");
}
