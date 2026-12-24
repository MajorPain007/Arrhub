import { kindLabel, type CalendarItem } from './calendar.ts';

const pad = (n: number) => String(n).padStart(2, '0');

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');

const dateOnly = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;

const escaped = (text: string) => text.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');

const encoder = new TextEncoder();

const bytes = (s: string) => encoder.encode(s).length;

function folded(line: string): string {
  let out = '';
  let used = 0;
  for (const char of line) {
    const size = bytes(char);
    if (used + size > 75) {
      out += '\r\n ';
      used = 1;
    }
    out += char;
    used += size;
  }
  return out;
}

function eventOf(item: CalendarItem, now: Date): string[] {
  const start = new Date(item.date);
  const lines = ['BEGIN:VEVENT', `UID:${item.key}@arrhub`, `DTSTAMP:${stamp(now)}`];
  let summary: string;
  if (item.kind === 'episode') {
    const end = new Date(start.getTime() + (item.runtime || 30) * 60000);
    lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`);
    summary = [item.title, item.episode, item.episodeTitle].filter(Boolean).map((p) => escaped(p!)).join(' - ');
  } else {
    const next = new Date(start.getTime() + 86400000);
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(start)}`, `DTEND;VALUE=DATE:${dateOnly(next)}`);
    summary = `${escaped(item.title)} (${kindLabel(item.kind)})`;
  }
  lines.push(`SUMMARY:${summary}`, 'END:VEVENT');
  return lines;
}

export function icsOf(items: CalendarItem[], now: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//arrhub//Calendar//EN', ...items.flatMap((i) => eventOf(i, now)), 'END:VCALENDAR'];
  return `${lines.map(folded).join('\r\n')}\r\n`;
}
