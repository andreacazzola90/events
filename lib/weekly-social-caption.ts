export type WeeklyCaptionEvent = {
  title: string;
  date: string; // ISO yyyy-mm-dd (already parsed/sorted by the caller)
  time?: string | null;
  location?: string | null;
  category?: string | null;
  organizer?: string | null;
};

export const INSTAGRAM_CAPTION_LIMIT = 2200;

const WEEKDAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

const CATEGORY_EMOJI: Record<string, string> = {
  musica: "🎤",
  music: "🎤",
  nightlife: "🎧",
  cultura: "📚",
  culture: "📚",
  cibo: "🍽️",
  food: "🍽️",
  sport: "🏃",
  famiglia: "👨‍👩‍👧",
  family: "👨‍👩‍👧",
  teatro: "🎭",
  theater: "🎭",
  theatre: "🎭",
  festa: "🎉",
  party: "🎉",
  passeggiata: "🥾",
  walk: "🥾",
  cinema: "🎬",
  altro: "📢",
  other: "📢",
};

/** Mathematical sans-serif bold, as in the user's caption format. Accents stay plain. */
export function boldUnicode(value: string): string {
  return [...value].map((char) => {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d5d4 + code - 65); // 𝗔-𝗭
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d5ee + code - 97); // 𝗮-𝘇
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ec + code - 48); // 𝟬-𝟵
    return char;
  }).join("");
}

function clean(value: string | null | undefined): string {
  return [...(value || "").replace(/\s+/g, " ").trim()].slice(0, 180).join("");
}

function dayHeading(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map((part) => parseInt(part, 10));
  const date = new Date(year, month - 1, day);
  const weekday = WEEKDAYS[date.getDay()] || "";
  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");
  return boldUnicode(`${weekday} ${dd}/${mm}`);
}

function eventBlock(event: WeeklyCaptionEvent): string {
  const emoji = CATEGORY_EMOJI[clean(event.category).toLowerCase()] || "📢";
  const title = clean(event.title);
  const place = clean(event.location) || clean(event.organizer);
  const lines = [`${emoji}${title}`];
  if (place) lines.push(`🚩${place}`);
  return lines.join("\n");
}

const charCount = (value: string) => [...value].length;

/**
 * Weekly events caption in the user's format:
 *
 * 𝗟𝘂𝗻𝗲𝗱𝗶 𝟮𝟵/𝟬𝟭
 *
 * 🎤Titolo evento
 * 🚩Luogo
 *
 * 𝗠𝗮𝗿𝘁𝗲𝗱𝗶 𝟯𝟬/𝟬𝟭
 * ...
 *
 * Events must already be sorted chronologically. The result never exceeds the
 * Instagram caption limit: whole events are dropped from the end and replaced
 * with a short pointer to the site instead of cutting a block in half.
 */
export function buildWeeklyEventsCaption(
  events: WeeklyCaptionEvent[],
  limit: number = INSTAGRAM_CAPTION_LIMIT,
): string {
  if (!events.length) return "Nessun evento in calendario questa settimana.";

  const byDate = new Map<string, WeeklyCaptionEvent[]>();
  for (const event of events) {
    const list = byDate.get(event.date) || [];
    list.push(event);
    byDate.set(event.date, list);
  }

  const suffix = "\n\n… e altri eventi sul sito";
  const sections: string[] = [];
  let truncated = false;
  let includedEvents = 0;

  for (const [date, dateEvents] of byDate.entries()) {
    const heading = dayHeading(date);
    for (const event of dateEvents) {
      const block = eventBlock(event);
      const candidate = sections.length && sections[sections.length - 1].startsWith(heading)
        ? [...sections.slice(0, -1), `${sections[sections.length - 1]}\n\n${block}`]
        : [...sections, `${heading}\n\n${block}`];
      const text = candidate.join("\n\n");
      if (charCount(text) > limit || (charCount(text) + charCount(suffix) > limit && truncated)) {
        truncated = true;
        break;
      }
      // Reserve room for the suffix only once we know more events follow.
      const isLast = date === [...byDate.keys()].at(-1) && event === dateEvents.at(-1);
      if (!isLast && charCount(text) + charCount(suffix) > limit) {
        truncated = true;
        break;
      }
      sections.splice(0, sections.length, ...candidate);
      includedEvents += 1;
    }
    if (truncated) break;
  }

  let caption = sections.join("\n\n");
  if (truncated || includedEvents < events.length) {
    if (charCount(caption) + charCount(suffix) <= limit) caption += suffix;
  }
  return caption;
}
