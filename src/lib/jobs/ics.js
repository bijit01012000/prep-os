// Calendar: RFC 5545 .ics for interview rounds + "Add to Google Calendar" URL.
const pad = (n) => String(n).padStart(2, '0');
export const icsDate = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
export const icsEscape = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Fold lines > 75 octets (UTF-8 safe). */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = ''; let len = 0;
  for (const ch of line) {
    const l = enc.encode(ch).length;
    if (len + l > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += l;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/** @param {Array<{uid:string,start:number,durationMin?:number,title:string,description?:string,location?:string,url?:string,alarmMin?:number}>} events */
export function buildICS(events, now = Date.now()) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Prep OS//Job Hunt OS//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Job Hunt OS'];
  for (const e of events) {
    const end = e.start + (Number(e.durationMin) || 60) * 60000;
    L.push('BEGIN:VEVENT', `UID:${e.uid}@prep-os`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(e.start)}`, `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsEscape(e.title)}`);
    if (e.description) L.push(`DESCRIPTION:${icsEscape(e.description)}`);
    if (e.location) L.push(`LOCATION:${icsEscape(e.location)}`);
    if (e.url && /^https?:\/\//.test(e.url)) L.push(`URL:${e.url}`);
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.title)}`, `TRIGGER:-PT${Number(e.alarmMin ?? 30)}M`, 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(foldLine).join('\r\n') + '\r\n';
}

export function googleCalendarUrl(e) {
  const end = e.start + (Number(e.durationMin) || 60) * 60000;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${icsDate(e.start)}/${icsDate(end)}`, details: e.description || '', location: e.location || '', ctz: 'Asia/Kolkata' });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Calendar event for a round + its application. `base` = site origin for the deep link. */
export function roundEvent(round, app, base = '') {
  const link = `${base}/jobs/app/?id=${encodeURIComponent(app.id)}#rounds`;
  const title = `${round.title || 'Interview'} — ${app.company_name || ''}${app.role ? ` (${app.role})` : ''}`;
  const desc = [round.interviewer && `Interviewer: ${round.interviewer}`, round.link && `Join: ${round.link}`, `Job Hunt OS: ${link}`, round.notes].filter(Boolean).join('\n');
  return { uid: `round-${round.id}`, start: Number(round.scheduled_at), durationMin: round.duration_min || 60, title, description: desc, location: round.link || round.location || '', url: round.link || link };
}
