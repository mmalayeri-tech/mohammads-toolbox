#!/usr/bin/env node
// Builds prayers.ics (calendar with alerts at every prayer time + Shia occasions)
// and data/today.txt (one-line summary for an iPhone Shortcut). Location: Vienna.
// Same Jafari math as app.js. Run daily by .github/workflows/calendar.yml.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLACE = { lat: 48.2082, lon: 16.3738, name: 'Vienna', tz: 'Europe/Vienna' };
const DAYS_AHEAD = 60;

/* ---- solar math (copied from app.js) ---- */
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const sin = (d) => Math.sin(d * D2R), cos = (d) => Math.cos(d * D2R), tan = (d) => Math.tan(d * D2R);
const asin = (x) => R2D * Math.asin(x), acos = (x) => R2D * Math.acos(x), atan2 = (y, x) => R2D * Math.atan2(y, x);
const acot = (x) => R2D * Math.atan(1 / x);
const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}
function sunPos(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360), e = 23.439 - 0.00000036 * D;
  const RA = fix(atan2(cos(e) * sin(L), cos(L)) / 15, 24);
  return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - RA };
}
const METHOD = { fajr: 16, maghrib: 4, isha: 14, imsakMin: 10 };
function prayerTimes(y, m, d, lat, lon) {
  const jd = julian(y, m, d) - lon / (15 * 24);
  const midDay = (t) => fix(12 - sunPos(jd + t).eqt, 24);
  const angleTime = (angle, t, ccw) => {
    const decl = sunPos(jd + t).decl, noon = midDay(t);
    const T = acos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = (f, t) => angleTime(-acot(f + tan(Math.abs(lat - sunPos(jd + t).decl))), t);
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, maghrib: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / 24]));
    t = { fajr: angleTime(METHOD.fajr, p.fajr, true), sunrise: angleTime(0.833, p.sunrise, true), dhuhr: midDay(p.dhuhr),
      asr: asrTime(1, p.asr), sunset: angleTime(0.833, p.sunset), maghrib: angleTime(METHOD.maghrib, p.maghrib), isha: angleTime(METHOD.isha, p.isha) };
  }
  const night = fix(t.sunrise - t.sunset, 24);
  if (isNaN(t.fajr) || fix(t.sunrise - t.fajr, 24) > night * METHOD.fajr / 60) t.fajr = t.sunrise - night * METHOD.fajr / 60;
  if (isNaN(t.isha) || fix(t.isha - t.sunset, 24) > night * METHOD.isha / 60) t.isha = t.sunset + night * METHOD.isha / 60;
  t.imsak = t.fajr - METHOD.imsakMin / 60;
  const base = Date.UTC(y, m - 1, d), out = {};
  for (const [k, v] of Object.entries(t)) out[k] = new Date(Math.round((base + (v - lon / 15) * 3600000) / 60000) * 60000);
  return out;
}

/* ---- helpers ---- */
const partsOf = (fmt, d) => fmt.formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
const viennaYMD = new Intl.DateTimeFormat('en-CA', { timeZone: PLACE.tz, year: 'numeric', month: '2-digit', day: '2-digit' });
const viennaHM = new Intl.DateTimeFormat('en-GB', { timeZone: PLACE.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hijriNum = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const hijriLong = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const persianNum = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const ymd = (y, m, d) => `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const fold = (line) => { // RFC 5545: max 75 octets per line
  const out = []; let cur = '';
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > 74) { out.push(cur); cur = ' ' + ch; } else cur += ch; }
  return [...out, cur].join('\r\n');
};

const OCCASIONS = [
  [1, 1, 'Islamic New Year'], [1, 10, 'Ashura — Imam Husayn (a.s.)'], [2, 20, 'Arbaeen'],
  [2, 28, 'Wafat of the Prophet ﷺ · Imam Hasan (a.s.)'], [3, 17, 'Mawlid — Prophet ﷺ & Imam Sadiq (a.s.)'],
  [6, 3, 'Fatimiyya — Lady Fatima (s.a.)'], [6, 20, 'Birth of Lady Fatima (s.a.)'], [7, 13, 'Birth of Imam Ali (a.s.)'],
  [7, 27, "Mab'ath"], [8, 3, 'Birth of Imam Husayn (a.s.)'], [8, 15, "Nimeh Sha'ban — Imam Mahdi (a.j.)"],
  [9, 1, 'Ramadan begins'], [9, 19, 'Laylat al-Qadr · 19th'], [9, 21, 'Martyrdom of Imam Ali (a.s.) · Qadr'],
  [9, 23, 'Laylat al-Qadr · 23rd'], [10, 1, 'Eid al-Fitr'], [12, 10, 'Eid al-Adha'], [12, 18, 'Eid al-Ghadir'],
];
const PERSIAN_DAYS = [[1, 1, 'Nowruz'], [9, 30, 'Shab-e Yalda']];
const PRAYERS = [['fajr', 'Fajr', 'الفجر'], ['dhuhr', 'Dhuhr', 'الظهر'], ['asr', 'Asr', 'العصر'], ['maghrib', 'Maghrib', 'المغرب'], ['isha', 'Isha', 'العشاء']];

/* ---- build ---- */
const now = new Date();
const today = partsOf(viennaYMD, now); // Vienna's current date
const start = Date.UTC(+today.year, +today.month - 1, +today.day);
const dtstamp = stamp(now);
const ev = [];
let todayLine = '';

for (let i = -1; i <= DAYS_AHEAD; i++) {
  const day = new Date(start + i * 86400000);
  const y = day.getUTCFullYear(), m = day.getUTCMonth() + 1, d = day.getUTCDate();
  const t = prayerTimes(y, m, d, PLACE.lat, PLACE.lon);
  const noon = new Date(Date.UTC(y, m - 1, d, 12));
  const h = partsOf(hijriNum, noon), p = partsOf(persianNum, noon);
  const ramadan = +h.month === 9;
  const list = ramadan ? [['imsak', 'Imsak (end of suhoor)', 'الإمساك'], ...PRAYERS] : PRAYERS;

  for (const [k, en, ar] of list) {
    const at = t[k], end = new Date(at.getTime() + 15 * 60000), hm = viennaHM.format(at);
    ev.push([
      'BEGIN:VEVENT', `UID:${ymd(y, m, d)}-${k}@mohammads-toolbox`, `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp(at)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:${esc(`🕌 ${en} ${hm}`)}`,
      `DESCRIPTION:${esc(`${en} · ${ar} — ${hm} in ${PLACE.name} (Jafari).`)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`${en} ${hm}`)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT',
    ]);
  }

  const occ = [];
  for (const [mo, da, name] of OCCASIONS) if (+h.month === mo && +h.day === da) occ.push(name);
  for (const [mo, da, name] of PERSIAN_DAYS) if (+p.month === mo && +p.day === da) occ.push(name);
  occ.forEach((name, j) => {
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    ev.push([
      'BEGIN:VEVENT', `UID:${ymd(y, m, d)}-occ${j}@mohammads-toolbox`, `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${ymd(y, m, d)}`, `DTEND;VALUE=DATE:${ymd(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())}`,
      `SUMMARY:${esc(`✨ ${name}`)}`, `DESCRIPTION:${esc(hijriLong.format(noon))}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Tomorrow: ${name}`)}`, 'TRIGGER:-PT4H', 'END:VALARM',
      'END:VEVENT',
    ]);
  });

  if (i === 0) {
    const fmtT = (k) => viennaHM.format(t[k]);
    todayLine = `🕌 ${PLACE.name} today — ` +
      (ramadan ? `Imsak ${fmtT('imsak')} · ` : '') +
      `Fajr ${fmtT('fajr')} · Sunrise ${fmtT('sunrise')} · Dhuhr ${fmtT('dhuhr')} · Asr ${fmtT('asr')} · Maghrib ${fmtT('maghrib')} · Isha ${fmtT('isha')}` +
      (occ.length ? ` · ✨ ${occ.join(', ')}` : '');
  }
}

const ics = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mohammads Toolbox//Prayer Times//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
  'X-WR-CALNAME:🕌 Prayer Times · Vienna', `X-WR-TIMEZONE:${PLACE.tz}`,
  'X-WR-CALDESC:Shia (Jafari) prayer times for Vienna with alerts\\, plus Shia occasions. From Mohammad\'s Toolbox.',
  'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H',
  ...ev.flat(), 'END:VCALENDAR',
].map(fold).join('\r\n') + '\r\n';

writeFileSync(join(ROOT, 'prayers.ics'), ics);
mkdirSync(join(ROOT, 'data'), { recursive: true });
writeFileSync(join(ROOT, 'data', 'today.txt'), todayLine + '\n');
console.log(`prayers.ics: ${ev.length} events · today.txt: ${todayLine}`);
