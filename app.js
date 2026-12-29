/* Mohammad's Toolbox — all logic, no frameworks. */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const VIENNA = { lat: 48.2082, lon: 16.3738, name: 'Vienna' };
const KAABA = { lat: 21.422487, lon: 39.826206 };
const store = {
  get(k, d) { try { const v = localStorage.getItem('mt:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mt:' + k, JSON.stringify(v)); } catch {} },
};
let place = store.get('place', VIENNA);
const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- icons: drawings live once in index.html as #i-name ---------------- */
const ico = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`; // fixed names only
function label(el, text, icon, first) { // text goes in as plain text, never as markup
  const key = text + '|' + (icon || ''); if (el._label === key) return; el._label = key;
  el.textContent = text;
  if (icon) el.insertAdjacentHTML(first ? 'afterbegin' : 'beforeend', ico(icon));
}

/* ---------------- motion ----------------
   A spring starts from where the thing is on screen and keeps its speed when the target changes,
   so every movement can be interrupted. damping 1 = no bounce; response = how quick, in seconds. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function spring(apply, x = 0) {
  let v = 0, goal = x, k = 0, c = 0, raf = 0, last = 0;
  const step = (now) => {
    let dt = Math.min(0.064, (now - last) / 1000); last = now;
    for (; dt > 0; dt -= 0.004) { const h = Math.min(dt, 0.004); v += (k * (goal - x) - c * v) * h; x += v * h; }
    if (Math.abs(goal - x) < 0.05 && Math.abs(v) < 1) { x = goal; v = 0; raf = 0; } else raf = requestAnimationFrame(step);
    apply(x);
  };
  const me = {
    get x() { return x; }, get goal() { return goal; },
    set(n) { cancelAnimationFrame(raf); raf = 0; x = goal = n; v = 0; apply(x); },
    to(n, { response = 0.35, damping = 1, velocity } = {}) {
      if (calm.matches) return me.set(n);
      const w = 2 * Math.PI / response; k = w * w; c = 2 * damping * w; goal = n;
      if (velocity != null) v = velocity;
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    },
  };
  return me;
}
document.addEventListener('touchstart', () => {}, { passive: true }); // lets iPhone show :active while the finger is down

/* ---------------- tabs ---------------- */
const tabs = $('tabs'), tabBtns = [...tabs.querySelectorAll('button')], pillEl = $('tabPill');
const pill = spring((x) => { pillEl.style.transform = `translateX(${x.toFixed(2)}px)`; });
let current = 'time';
const markTab = (view) => tabBtns.forEach((b) => {
  const on = b.dataset.view === view; b.classList.toggle('active', on);
  if (on) pillEl.style.setProperty('--c', getComputedStyle(b).getPropertyValue('--c'));
});
const tabBtn = (view) => tabBtns.find((b) => b.dataset.view === view);
function show(view, move) {
  const changed = view !== current; current = view;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  markTab(view);
  tabBtns.forEach((b) => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('topbar').textContent = tabBtn(view).textContent.trim();
  pill.to(tabBtn(view).offsetLeft, move);
  store.set('tab', view);
  if (changed || !move) window.scrollTo({ top: 0, behavior: changed || calm.matches ? 'auto' : 'smooth' });
  if (!changed) return;
  if (view === 'more') { loadRates(); const f = $('cardFrame'); if (!f.src) f.src = f.dataset.src; }
  if (view === 'prayer') requestAnimationFrame(placeKaaba);
  if (view === 'wien') startTransit(); else if (trTimer) stopTransit();
}
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if ($('view-' + v)) show(v); });
tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.view); });
$('nextMini').addEventListener('click', () => show('prayer'));
function fitPill() { pillEl.style.width = tabBtns[0].offsetWidth + 'px'; pill.set(tabBtn(current).offsetLeft); }

/* slide a finger along the bar: the pill stays under it, resists at the ends, and a flick carries on to the next tab */
let grab = null;
const nearestTab = (x) => tabBtns.reduce((a, b) => (Math.abs(b.offsetLeft - x) < Math.abs(a.offsetLeft - x) ? b : a));
const soft = (over, size) => (over * size * 0.55) / (size + 0.55 * Math.abs(over));
tabs.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button) return;
  const x = e.clientX - tabs.getBoundingClientRect().left, w = pillEl.offsetWidth, on = x >= pill.x && x <= pill.x + w;
  grab = { id: e.pointerId, from: e.clientX, off: on ? e.clientX - pill.x : e.clientX - x + w / 2, on, trail: [[e.timeStamp, on ? pill.x : x - w / 2]], moving: false };
});
tabs.addEventListener('pointermove', (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  if (!grab.moving) {
    if (Math.abs(e.clientX - grab.from) < 8) return;
    grab.moving = true; tabs.setPointerCapture(e.pointerId);
    if (grab.on) grab.off += 8 * Math.sign(e.clientX - grab.from); // no jump when the drag starts
  }
  const min = tabBtns[0].offsetLeft, max = tabBtns[tabBtns.length - 1].offsetLeft, w = pillEl.offsetWidth;
  let x = e.clientX - grab.off;
  if (x < min) x = min + soft(x - min, w); else if (x > max) x = max + soft(x - max, w);
  grab.trail.push([e.timeStamp, x]); if (grab.trail.length > 6) grab.trail.shift();
  if (grab.on || Math.abs(pill.x - x) < 2) { grab.on = true; pill.set(x); } else pill.to(x, { response: 0.14 });
  markTab(nearestTab(x).dataset.view);
});
tabs.addEventListener('pointerup', (e) => {
  const g = grab; if (!g || e.pointerId !== g.id) return; grab = null;
  if (!g.moving) return; // a plain tap: the click does it
  const t = g.trail.filter((p) => e.timeStamp - p[0] < 100), a = t[0], b = t[t.length - 1];
  const v = a && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0;
  const w = pillEl.offsetWidth, land = pill.x + Math.max(-w, Math.min(w, v / 1000 * 0.99 / 0.01)); // where a flick would come to rest, one tab further at most
  show(nearestTab(land).dataset.view, { response: 0.35, damping: 0.8, velocity: v });
});
tabs.addEventListener('pointercancel', () => { if (grab && grab.moving) { markTab(current); pill.to(tabBtn(current).offsetLeft); } grab = null; });

/* the small title fades in exactly as the large one leaves */
const onScroll = () => { $('topbar').style.opacity = Math.max(0, Math.min(1, (window.scrollY - 84) / 30)); };
window.addEventListener('scroll', onScroll, { passive: true });

/* ---------------- clocks ---------------- */
const ZONES = [
  { city: 'Orlando', note: 'Florida', tz: 'America/New_York' },
  { city: 'London', note: 'UK', tz: 'Europe/London' },
  { city: 'Vienna', note: 'Austria', tz: 'Europe/Vienna' },
  { city: 'Tehran', note: 'Iran', tz: 'Asia/Tehran' },
  { city: 'Los Angeles', note: 'US West', tz: 'America/Los_Angeles' },
  { city: 'Mecca', note: 'Saudi Arabia', tz: 'Asia/Riyadh' },
  { city: 'Dubai', note: 'UAE', tz: 'Asia/Dubai' },
  { city: 'Tokyo', note: 'Japan', tz: 'Asia/Tokyo' },
  { city: 'Sydney', note: 'Australia', tz: 'Australia/Sydney' },
];
const fmtCache = {};
function fmt(tz, opts) {
  const key = tz + JSON.stringify(opts);
  return fmtCache[key] || (fmtCache[key] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...opts }));
}
function offsetMinutes(tz, d) {
  const p = fmt(tz, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(d).reduce((o, x) => (o[x.type] = +x.value, o), {});
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - d.getTime()) / 60000 / 15) * 15;
}
const clocksEl = $('clocks');
clocksEl.innerHTML = ZONES.map((z, i) =>
  `<div class="clock" id="c${i}"><div class="city"><span>${z.city}</span><span class="off"></span></div><div class="t">--:--:--</div><div class="d">${z.note}</div></div>`).join('');

const hijriFmt = (() => { try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return null; } })();
const persianFmt = (() => { try { return new Intl.DateTimeFormat('en-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return null; } })();
const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Vienna';

function tickClocks() {
  const now = new Date();
  const hms = { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
  $('heroDate').textContent = fmt(localTz, { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const homeOff = offsetMinutes(localTz, now);
  heroOffMs = homeOff * 60000;
  ZONES.forEach((z, i) => {
    const el = $('c' + i);
    zoneOffMs[i] = offsetMinutes(z.tz, now) * 60000;
    const h = +fmt(z.tz, { hour: 'numeric', hourCycle: 'h23' }).format(now);
    el.classList.toggle('night', h < 6 || h >= 20);
    const diff = (offsetMinutes(z.tz, now) - homeOff) / 60;
    const day = fmt(z.tz, { weekday: 'short' }).format(now);
    el.querySelector('.off').textContent = diff === 0 ? day : `${day} ${diff > 0 ? '+' : ''}${diff}h`;
  });
  if (now.getSeconds() === 0 || !$('hijri').dataset.done) {
    if (hijriFmt) $('hijri').textContent = hijriFmt.format(now).replace(' AH', '') + ' AH';
    if (persianFmt) $('persian').textContent = persianFmt.format(now).replace(' AP', '') + ' SH';
    $('hijri').dataset.done = 1;
  }
  tickPrayer(now);
}

/* ---------------- prayer times (Jafari, computed locally) ---------------- */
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
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(atan2(cos(e) * sin(L), cos(L)) / 15, 24);
  return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - RA };
}

const METHOD = { fajr: 16, maghrib: 4, isha: 14, imsakMin: 10 };

function prayerTimes(date, lat, lon) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const jd = julian(y, m, d) - lon / (15 * 24);
  const midDay = (t) => fix(12 - sunPos(jd + t).eqt, 24);
  const angleTime = (angle, t, ccw) => {
    const decl = sunPos(jd + t).decl, noon = midDay(t);
    const T = acos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = (factor, t) => {
    const decl = sunPos(jd + t).decl;
    return angleTime(-acot(factor + tan(Math.abs(lat - decl))), t);
  };
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, maghrib: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / 24]));
    t = {
      fajr: angleTime(METHOD.fajr, p.fajr, true),
      sunrise: angleTime(0.833, p.sunrise, true),
      dhuhr: midDay(p.dhuhr),
      asr: asrTime(1, p.asr),
      sunset: angleTime(0.833, p.sunset),
      maghrib: angleTime(METHOD.maghrib, p.maghrib),
      isha: angleTime(METHOD.isha, p.isha),
    };
  }
  // high-latitude safety: angle-based fallback
  const night = fix(t.sunrise - t.sunset, 24);
  if (isNaN(t.fajr) || fix(t.sunrise - t.fajr, 24) > night * METHOD.fajr / 60) t.fajr = t.sunrise - night * METHOD.fajr / 60;
  if (isNaN(t.isha) || fix(t.isha - t.sunset, 24) > night * METHOD.isha / 60) t.isha = t.sunset + night * METHOD.isha / 60;
  t.imsak = t.fajr - METHOD.imsakMin / 60;
  t.midnight = t.sunset + fix(t.fajr - t.sunset, 24) / 2;
  // local solar hours -> real Date objects
  const base = Date.UTC(y, m - 1, d);
  const out = {};
  for (const [k, v] of Object.entries(t)) out[k] = new Date(base + (v - lon / 15) * 3600000);
  return out;
}

const PRAYERS = [
  { k: 'imsak', en: 'Imsak', ar: 'الإمساك', minor: true },
  { k: 'fajr', en: 'Fajr', ar: 'الفجر' },
  { k: 'sunrise', en: 'Sunrise', ar: 'الشروق', minor: true },
  { k: 'dhuhr', en: 'Dhuhr', ar: 'الظهر' },
  { k: 'asr', en: 'Asr', ar: 'العصر' },
  { k: 'sunset', en: 'Sunset', ar: 'الغروب', minor: true },
  { k: 'maghrib', en: 'Maghrib', ar: 'المغرب' },
  { k: 'isha', en: 'Isha', ar: 'العشاء' },
  { k: 'midnight', en: 'Midnight', ar: 'منتصف الليل', minor: true },
];
const NEXT_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const hm = (d) => { d = new Date(d.getTime() + 30000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
let dayOffset = 0, shownKey = '';

function renderPrayers(now) {
  const day = new Date(now); day.setDate(day.getDate() + dayOffset); day.setHours(12, 0, 0, 0);
  const t = prayerTimes(day, place.lat, place.lon);
  const nx = nextPrayer(now);
  $('prayers').innerHTML = PRAYERS.map((p) => {
    const cls = [p.minor ? 'minor' : '', dayOffset === 0 && nx.key === p.k && nx.today ? 'next' : '', dayOffset === 0 && t[p.k] < now ? 'past' : ''].join(' ');
    return `<li class="${cls}"><span class="n"><b>${p.en}</b><span class="ar">${p.ar}</span></span><span class="tm">${hm(t[p.k])}</span></li>`;
  }).join('');
  $('prayerDate').textContent = dayOffset === 0 ? 'Today' : day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  $('prayerPlace').textContent = `Shia Ithna-Ashari (Jafari) · ${place.name}`;
}
function nextPrayer(now) {
  const today = new Date(now); today.setHours(12, 0, 0, 0);
  const t = prayerTimes(today, place.lat, place.lon);
  for (const k of NEXT_KEYS) if (t[k] > now) return { key: k, at: t[k], today: true };
  const tm = new Date(today); tm.setDate(tm.getDate() + 1);
  return { key: 'fajr', at: prayerTimes(tm, place.lat, place.lon).fajr, today: false };
}
function tickPrayer(now) {
  const nx = nextPrayer(now);
  const s = Math.max(0, Math.floor((nx.at - now) / 1000));
  const left = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  const name = PRAYERS.find((p) => p.k === nx.key).en;
  $('nextName').textContent = `${name} at ${hm(nx.at)}`;
  nextAtMs = nx.at.getTime();
  $('nextMiniName').textContent = `${name} ${hm(nx.at)}`;
  $('nextMiniIn').textContent = 'in ' + left;
  const key = nx.key + now.toDateString() + dayOffset + place.lat;
  if (key !== shownKey) { shownKey = key; renderPrayers(now); }
}
$('prevDay').onclick = () => { dayOffset--; shownKey = ''; tickPrayer(new Date()); };
$('nextDay').onclick = () => { dayOffset++; shownKey = ''; tickPrayer(new Date()); };

/* ---------------- Qibla ---------------- */
function qiblaBearing(lat, lon) {
  const dLon = KAABA.lon - lon;
  return fix(atan2(sin(dLon), cos(lat) * tan(KAABA.lat) - sin(lat) * cos(dLon)), 360);
}
function distanceKm(a, b) {
  const dLat = (b.lat - a.lat) * D2R, dLon = (b.lon - a.lon) * D2R;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
let qibla = 0, heading = null, wasAligned = false;
const dialTurn = spring((a) => { $('dial').style.transform = `rotate(${a.toFixed(2)}deg)`; });
function placeKaaba() {
  qibla = qiblaBearing(place.lat, place.lon);
  const r = $('dial').offsetWidth * 0.36 || 100;
  $('kaaba').style.transform = `rotate(${qibla}deg) translateY(${-r}px) rotate(${-qibla}deg)`;
  $('qline').style.transform = `translateX(-50%) rotate(${qibla + 180}deg)`;
  $('qBearing').textContent = Math.round(qibla) + '°';
  $('qDist').textContent = Math.round(distanceKm(place, KAABA)).toLocaleString('en') + ' km';
}
function onHeading(h) {
  heading = fix(h, 360);
  const turn = fix(-heading - dialTurn.goal + 180, 360) - 180; // the short way round, also across north
  dialTurn.to(dialTurn.goal + turn, { response: 0.3 });
  $('qHeading').textContent = Math.round(heading) + '°';
  const diff = ((qibla - heading + 540) % 360) - 180;
  const aligned = Math.abs(diff) < 4;
  $('compass').classList.toggle('aligned', aligned);
  if (aligned) label($('qStatus'), 'You are facing the Qibla', 'check', true);
  else label($('qStatus'), `Turn ${diff > 0 ? 'right' : 'left'} ${Math.round(Math.abs(diff))}°`, diff > 0 ? 'turn-right' : 'turn-left', true);
  if (aligned && !wasAligned && navigator.vibrate) navigator.vibrate(60);
  wasAligned = aligned;
}
function startCompass() {
  const handler = (e) => {
    if (typeof e.webkitCompassHeading === 'number') onHeading(e.webkitCompassHeading); // iPhone
    else if (e.absolute && e.alpha != null) onHeading(360 - e.alpha); // Android
  };
  const go = () => {
    if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', handler);
    else window.addEventListener('deviceorientation', handler);
    $('compassBtn').style.display = 'none';
    label($('qStatus'), 'Hold your phone flat…');
    setTimeout(() => { if (heading == null) label($('qStatus'), 'No compass found on this device. Use the bearing: ' + Math.round(qibla) + '° from North.'); }, 3000);
  };
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((s) => s === 'granted' ? go() : label($('qStatus'), 'Motion access was denied. Allow it in Settings → Safari → Motion & Orientation.'))
      .catch(() => label($('qStatus'), 'Could not start the compass.'));
  } else go();
}
$('compassBtn').onclick = startCompass;

/* ---------------- weather ---------------- */
const WMO = { // code: description, day picture, night picture (graphics/weather)
  0: ['Clear sky', 'sun', 'clear-night'],
  1: ['Mainly clear', 'mainly-clear', 'clear-night'],
  2: ['Partly cloudy', 'partly-cloudy', 'cloudy-night'],
  3: ['Overcast', 'overcast', 'overcast'],
  45: ['Fog', 'fog', 'fog'],
  48: ['Freezing fog', 'fog', 'fog'],
  51: ['Light drizzle', 'showers', 'night-showers'],
  53: ['Drizzle', 'showers', 'night-showers'],
  55: ['Heavy drizzle', 'rain', 'rain'],
  56: ['Freezing drizzle', 'rain', 'rain'],
  57: ['Freezing drizzle', 'rain', 'rain'],
  61: ['Light rain', 'showers', 'night-showers'],
  63: ['Rain', 'rain', 'rain'],
  65: ['Heavy rain', 'rain', 'rain'],
  66: ['Freezing rain', 'rain', 'rain'],
  67: ['Freezing rain', 'rain', 'rain'],
  71: ['Light snow', 'snow', 'snow'],
  73: ['Snow', 'snow', 'snow'],
  75: ['Heavy snow', 'snowflake', 'snowflake'],
  77: ['Snow grains', 'snow', 'snow'],
  80: ['Rain showers', 'showers', 'night-showers'],
  81: ['Rain showers', 'rain', 'rain'],
  82: ['Violent showers', 'storm', 'storm'],
  85: ['Snow showers', 'snow', 'snow'],
  86: ['Snow showers', 'snowflake', 'snowflake'],
  95: ['Thunderstorm', 'storm', 'storm'],
  96: ['Thunderstorm, hail', 'storm', 'storm'],
  99: ['Thunderstorm, hail', 'storm', 'storm'],
};
const wmo = (c, day = 1) => ({ text: WMO[c]?.[0] ?? '–', icon: WMO[c]?.[day ? 1 : 2] ?? 'temperature' });
const wxImg = (icon, alt = '') => `<img class="wxi" src="graphics/weather/${icon}.svg" alt="${esc(alt)}">`;
const compassDir = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
const timeOf = (iso) => iso.slice(11, 16);

async function loadWeather() {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.lat.toFixed(4) + '&longitude=' + place.lon.toFixed(4) +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure,dew_point_2m,is_day' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,relative_humidity_2m,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max' +
    '&timezone=auto&forecast_days=7';
  try {
    const r = await fetch(url); if (!r.ok) throw new Error(r.status);
    const w = await r.json(); store.set('wx', w); renderWeather(w, false);
  } catch (e) {
    const old = store.get('wx', null);
    if (old) renderWeather(old, true); else $('wxDesc').textContent = 'Weather unavailable — check your connection.';
  }
}
function renderWeather(w, stale) {
  const c = w.current, d = w.daily, h = w.hourly;
  const now = wmo(c.weather_code, c.is_day);
  $('wxPlace').textContent = place.name;
  $('wxDesc').textContent = now.text;
  $('wxIcon').innerHTML = wxImg(now.icon); // described by the text next to it
  $('wxTemp').textContent = Math.round(c.temperature_2m);
  $('wxFeels').textContent = `Feels like ${Math.round(c.apparent_temperature)}° · H ${Math.round(d.temperature_2m_max[0])}° L ${Math.round(d.temperature_2m_min[0])}°`;
  $('wxHum').textContent = Math.round(c.relative_humidity_2m) + '%';
  $('wxDew').textContent = Math.round(c.dew_point_2m) + '°';
  $('wxWind').textContent = `${Math.round(c.wind_speed_10m)} km/h ${compassDir(c.wind_direction_10m)}`;
  $('wxPres').textContent = Math.round(c.surface_pressure) + ' hPa';
  $('wxPop').textContent = (d.precipitation_probability_max[0] ?? 0) + '%';
  $('wxUv').textContent = (d.uv_index_max[0] ?? 0).toFixed(1);
  $('wxRise').textContent = timeOf(d.sunrise[0]);
  $('wxSet').textContent = timeOf(d.sunset[0]);
  const start = Math.max(0, h.time.findIndex((t) => t >= c.time.slice(0, 13)));
  let html = '';
  for (let i = start; i < start + 24 && i < h.time.length; i++) {
    const x = wmo(h.weather_code[i], h.is_day[i]);
    html += `<div class="hour"><div>${i === start ? 'Now' : h.time[i].slice(11, 13)}</div><div class="i">${wxImg(x.icon, x.text === '–' ? 'Unknown weather' : x.text)}</div><b>${Math.round(h.temperature_2m[i])}°</b>` +
      `<div class="h">${wxImg('humidity', 'Humidity')}${Math.round(h.relative_humidity_2m[i])}%</div>${h.precipitation_probability[i] > 10 ? `<div class="h">${wxImg('precipitation', 'Chance of rain')}${h.precipitation_probability[i]}%</div>` : ''}</div>`;
  }
  $('wxHours').innerHTML = html;
  $('wxDays').innerHTML = d.time.map((t, i) => {
    const x = wmo(d.weather_code[i]);
    const name = i === 0 ? 'Today' : new Date(t + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
    return `<li><span class="dn">${name}</span><span class="di">${wxImg(x.icon, x.text === '–' ? 'Unknown weather' : x.text)}</span><span class="dp">${d.precipitation_probability_max[i] > 10 ? wxImg('precipitation', 'Chance of rain') + d.precipitation_probability_max[i] + '%' : ''}</span>` +
      `<span class="dr"><span>${Math.round(d.temperature_2m_min[i])}°</span> / ${Math.round(d.temperature_2m_max[i])}°</span></li>`;
  }).join('');
  const isVienna = distanceKm(place, VIENNA) < 25;
  $('wetterLink').href = isVienna ? 'https://www.wetter.at/wetter/oesterreich/wien/wien' : 'https://www.wetter.at/';
  label($('wetterLink'), isVienna ? 'Open wetter.at for Vienna' : 'Open wetter.at', 'external');
  renderAlt(); renderLight();
  $('wxUpdated').textContent = (stale ? 'Offline — showing saved data. ' : '') + 'Updated ' + timeOf(c.time) + ' local · Open-Meteo (ECMWF / DWD ICON models).';
}

/* ---------------- location ---------------- */
function applyPlace(p) {
  place = p; store.set('place', p);
  $('locName').textContent = p.name; $('heroCity').textContent = p.name;
  shownKey = ''; placeKaaba(); tickPrayer(new Date()); loadWeather();
}
function locate(manual) {
  if (!navigator.geolocation) return;
  $('locName').textContent = 'Locating…';
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const p = { lat: pos.coords.latitude, lon: pos.coords.longitude, name: 'My location' };
    if (distanceKm(p, VIENNA) < 25) p.name = 'Vienna';
    else {
      try {
        const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&localityLanguage=en`);
        const j = await r.json(); p.name = j.city || j.locality || j.principalSubdivision || p.name;
      } catch {}
    }
    store.set('geo', true); applyPlace(p);
  }, () => {
    $('locName').textContent = place.name;
    if (manual) alert('Location is off. Enable it in Settings → Privacy → Location Services → Safari Websites. Using ' + place.name + ' for now.');
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 15 * 60000 });
}
$('locBtn').onclick = () => { locate(true); startAlt(); };

/* ---------------- tasbih ---------------- */
const TAS = [
  { en: 'Allāhu Akbar', ar: 'اللهُ أَكْبَر', n: 34 },
  { en: 'Al-ḥamdu lillāh', ar: 'الْحَمْدُ لِلّٰه', n: 33 },
  { en: 'Subḥān Allāh', ar: 'سُبْحَانَ اللّٰه', n: 33 },
];
let tas = store.get('tas', 0);
function renderTas() {
  let left = tas, step = 0;
  while (step < 2 && left >= TAS[step].n) { left -= TAS[step].n; step++; }
  const s = TAS[step];
  if (tas >= 100) label($('tasPhrase'), 'Completed', 'check'); else label($('tasPhrase'), s.en);
  $('tasAr').textContent = tas >= 100 ? 'تقبّل الله' : s.ar;
  $('tasCount').textContent = Math.min(left, s.n);
  $('tasOf').textContent = 'of ' + s.n;
  $('tasBtn').style.setProperty('--p', Math.min(1, left / s.n));
  $('tasTotal').textContent = `${tas} of 100 in total`;
}
$('tasBtn').onclick = () => {
  if (tas >= 100) return;
  tas++; store.set('tas', tas); renderTas();
  if (navigator.vibrate) navigator.vibrate([34, 67, 100].includes(tas) ? [80, 60, 80] : 15);
};
$('tasReset').onclick = () => { tas = 0; store.set('tas', 0); renderTas(); };
renderTas();

/* ---------------- moon ---------------- */
(function moon() {
  const syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14);
  const age = fix((Date.now() - ref) / 86400000, syn);
  const frac = age / syn;
  const illum = Math.round((1 - Math.cos(2 * Math.PI * frac)) / 2 * 100);
  const names = [['New moon', 'new'], ['Waxing crescent', 'waxing-crescent'], ['First quarter', 'first-quarter'], ['Waxing gibbous', 'waxing-gibbous'], ['Full moon', 'full'], ['Waning gibbous', 'waning-gibbous'], ['Last quarter', 'last-quarter'], ['Waning crescent', 'waning-crescent']];
  const [n, i] = names[Math.round(frac * 8) % 8];
  $('moonIcon').innerHTML = `<img src="graphics/moon/${i}.svg" alt="" width="52" height="52">`; $('moonName').textContent = n;
  $('moonIllum').textContent = `${illum}% lit · ${age.toFixed(1)} days into the lunar month`;
})();

/* ---------------- currency ---------------- */
let rates = null;
const CURS = ['EUR', 'USD', 'GBP', 'CHF', 'TRY', 'JPY', 'CAD', 'AUD', 'CNY', 'INR', 'HUF', 'CZK', 'PLN', 'SEK', 'NOK'];
async function loadRates() {
  if (rates) return;
  try {
    const j = await (await fetch('https://api.frankfurter.dev/v1/latest?base=EUR')).json();
    rates = { EUR: 1, ...j.rates }; store.set('rates', { rates, date: j.date });
    $('curNote').textContent = 'European Central Bank rate of ' + j.date;
  } catch {
    const old = store.get('rates', null);
    if (old) { rates = old.rates; $('curNote').textContent = 'Offline — ECB rate of ' + old.date; }
  }
  convert();
}
const opt = (sel) => CURS.map((c) => `<option ${c === sel ? 'selected' : ''}>${c}</option>`).join('');
$('curFrom').innerHTML = opt(store.get('curFrom', 'EUR'));
$('curTo').innerHTML = opt(store.get('curTo', 'USD'));
function convert() {
  if (!rates) return;
  const a = parseFloat($('curAmt').value) || 0, f = $('curFrom').value, t = $('curTo').value;
  store.set('curFrom', f); store.set('curTo', t);
  const v = a / rates[f] * rates[t];
  $('curOut').textContent = `${a.toLocaleString('en')} ${f} = ${v.toLocaleString('en', { maximumFractionDigits: a < 10 ? 4 : 2 })} ${t}`;
}
['curAmt', 'curFrom', 'curTo'].forEach((id) => $(id).addEventListener('input', convert));

/* ---------------- stardate ---------------- */
function stardate(d) {
  const y = d.getUTCFullYear(), a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1);
  return ((y - 2000) * 1000 + (d - a) / (b - a) * 1000).toFixed(1);
}
const tickStardate = () => { $('stardate').textContent = stardate(new Date()); };

/* ---------------- altitude ---------------- */
const STEFFL_TOP = 307; // Stephansdom south tower tip ≈ 171 m ground + 136 m tower
let gpsAlt = null, gpsAcc = null, altWatch = null;
function renderAlt() {
  const w = store.get('wx', null);
  const ground = w && typeof w.elevation === 'number' ? w.elevation : null;
  const surf = w && w.current ? w.current.surface_pressure : null;
  const alt = gpsAlt != null ? gpsAlt : ground;
  $('altVal').textContent = alt != null ? Math.round(alt) : '–';
  $('railAlt').textContent = alt != null ? Math.round(alt) : '–';
  $('altSrc').textContent = gpsAlt != null ? 'Live GPS' : ground != null ? 'Map terrain' : '–';
  $('altAcc').textContent = gpsAlt != null ? (gpsAcc ? '± ' + Math.round(gpsAcc) + ' m' : 'GPS') : ground != null ? '± ~10 m' : '–';
  $('altGround').textContent = ground != null ? Math.round(ground) + ' m' : '–';
  $('altPres').textContent = surf ? Math.round(surf) + ' hPa' : '–';
  const p = surf || (alt != null ? 1013.25 * Math.pow(1 - alt / 44330, 5.255) : null);
  $('altBoil').textContent = p ? (100 - (1013.25 - p) * 0.0277).toFixed(1) + ' °C' : '–';
  if (alt != null) { const d = Math.round(alt - STEFFL_TOP); $('altSteffl').textContent = d < 0 ? `${-d} m below tip` : `${d} m above tip`; }
  $('altBtn').style.display = altWatch != null ? 'none' : 'block';
}
function startAlt() {
  if (!navigator.geolocation || altWatch != null) return;
  altWatch = navigator.geolocation.watchPosition((pos) => {
    if (pos.coords.altitude != null) { gpsAlt = pos.coords.altitude; gpsAcc = pos.coords.altitudeAccuracy; }
    store.set('geo', true); renderAlt();
  }, () => { if (altWatch != null) navigator.geolocation.clearWatch(altWatch); altWatch = null; renderAlt(); $('altSrc').textContent = 'Location off'; },
  { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  renderAlt();
}
function stopAlt() { if (altWatch != null) { navigator.geolocation.clearWatch(altWatch); altWatch = null; } }
$('altBtn').onclick = startAlt;

/* ---------------- photo light (golden / blue hour) ---------------- */
function sunAt(date, lat, lon, angle, ccw, guess) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const jd = julian(y, m, d) - lon / 360;
  let T = guess;
  for (let i = 0; i < 3; i++) {
    const sp = sunPos(jd + T / 24), noon = fix(12 - sp.eqt, 24);
    const h = acos((-sin(angle) - sin(sp.decl) * sin(lat)) / (cos(sp.decl) * cos(lat))) / 15;
    T = noon + (ccw ? -h : h);
  }
  return isNaN(T) ? null : new Date(Date.UTC(y, m - 1, d) + (T - lon / 15) * 3600000);
}
function renderLight() {
  const day = new Date(); day.setHours(12, 0, 0, 0);
  const at = (a, ccw) => sunAt(day, place.lat, place.lon, a, ccw, ccw ? 7 : 17);
  const span = (a, b) => (a && b ? `${hm(a)}–${hm(b)}` : '–');
  $('lBlueAm').textContent = span(at(6, true), at(4, true));
  $('lGoldAm').textContent = span(at(4, true), at(-6, true));
  $('lGoldPm').textContent = span(at(-6, false), at(4, false));
  $('lBluePm').textContent = span(at(4, false), at(6, false));
}

/* ---------------- Shia occasions ---------------- */
const OCCASIONS = [
  [1, 1, 'Islamic New Year'], [1, 10, 'Ashura — Imam Husayn (a.s.)'], [2, 20, 'Arbaeen'],
  [2, 28, 'Wafat of the Prophet ﷺ · Imam Hasan (a.s.)'], [3, 17, 'Mawlid — Prophet ﷺ & Imam Sadiq (a.s.)'],
  [6, 3, 'Fatimiyya — Lady Fatima (s.a.)'], [6, 20, 'Birth of Lady Fatima (s.a.)'], [7, 13, 'Birth of Imam Ali (a.s.)'],
  [7, 27, "Mab'ath"], [8, 3, 'Birth of Imam Husayn (a.s.)'], [8, 15, "Nimeh Sha'ban — Imam Mahdi (a.j.)"],
  [9, 1, 'Ramadan begins'], [9, 19, 'Laylat al-Qadr · 19th'], [9, 21, 'Martyrdom of Imam Ali (a.s.) · Qadr'],
  [9, 23, 'Laylat al-Qadr · 23rd'], [10, 1, 'Eid al-Fitr'], [12, 10, 'Eid al-Adha'], [12, 18, 'Eid al-Ghadir'],
];
const PERSIAN_DAYS = [[1, 1, 'Nowruz'], [9, 30, 'Shab-e Yalda']];
function renderOccasions() {
  let hf, pf;
  try {
    hf = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', day: 'numeric' });
    pf = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { month: 'numeric', day: 'numeric' });
  } catch { return; }
  const parts = (f, d) => f.formatToParts(d).reduce((o, x) => (o[x.type] = +x.value, o), {});
  const out = [], today = new Date(); today.setHours(12, 0, 0, 0);
  for (let i = 0; i < 400 && out.length < 8; i++) {
    const d = new Date(today); d.setDate(d.getDate() + i);
    const h = parts(hf, d), p = parts(pf, d);
    OCCASIONS.forEach(([mo, da, name]) => { if (h.month === mo && h.day === da) out.push({ d, i, name, hijri: true }); });
    PERSIAN_DAYS.forEach(([mo, da, name]) => { if (p.month === mo && p.day === da) out.push({ d, i, name }); });
  }
  $('occasions').innerHTML = out.slice(0, 8).map((o) => {
    const greg = o.d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const sub = o.hijri && hijriFmt ? `${greg} · ${hijriFmt.format(o.d).replace(/ AH$/, '')}` : greg;
    const left = o.i === 0 ? 'Today' : o.i === 1 ? 'Tomorrow' : `In ${o.i} days`;
    return `<li class="${o.i <= 14 ? 'soon' : ''}"><span><span class="o-name">${esc(o.name)}</span><span class="o-date">${sub}</span></span><span class="o-in">${left}</span></li>`;
  }).join('');
}

/* ---------------- milliseconds (smooth clocks) ---------------- */
let heroOffMs = 0, zoneOffMs = [], nextAtMs = 0;
const twoD = (n) => (n < 10 ? '0' : '') + n;
function msParts(el) {
  if (!el._hms) { el.innerHTML = '<span class="hms"></span><span class="ms"></span>'; el._hms = el.firstChild; el._ms = el.lastChild; }
  return el;
}
function paintClock(el, ms) {
  const d = new Date(ms); msParts(el);
  el._hms.textContent = `${twoD(d.getUTCHours())}:${twoD(d.getUTCMinutes())}:${twoD(d.getUTCSeconds())}`;
  el._ms.textContent = '.' + String(d.getUTCMilliseconds()).padStart(3, '0');
}
/* clock with hands: marks are drawn once, the hands follow the same time as the big digits */
function paintDial(ms) {
  const s = (ms % 43200000) / 1000; // seconds into the 12-hour round
  $('dcH').setAttribute('transform', `rotate(${(s / 120).toFixed(3)})`);
  $('dcM').setAttribute('transform', `rotate(${(s % 3600 / 10).toFixed(3)})`);
  $('dcS').setAttribute('transform', `rotate(${(s % 60 * 6).toFixed(2)})`);
}
const clockEls = ZONES.map((z, i) => $('c' + i).querySelector('.t'));
function frame() {
  if (!document.hidden) {
    const n = Date.now();
    if ($('view-time').classList.contains('active')) {
      paintClock($('heroTime'), n + heroOffMs); paintDial(n + heroOffMs);
      clockEls.forEach((el, i) => paintClock(el, n + zoneOffMs[i]));
    } else if ($('view-prayer').classList.contains('active') && nextAtMs) {
      const left = Math.max(0, nextAtMs - n), el = msParts($('nextIn'));
      const s = Math.floor(left / 1000);
      el._hms.textContent = `${twoD(Math.floor(s / 3600))}:${twoD(Math.floor(s / 60) % 60)}:${twoD(s % 60)}`;
      el._ms.textContent = '.' + String(left % 1000).padStart(3, '0');
    }
  }
  requestAnimationFrame(frame);
}

/* ---------------- Wien: everything starts from where the phone is ----------------
   Routes, stops and departures: Transitous (free, no key). Station entrances: OpenStreetMap.
   Vienna is timetable-only there at the moment, so rows say LIVE only when the data really is. */
const TR_API = 'https://api.transitous.org/api';
const OSM_APIS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const RAIL = ['SUBURBAN', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL', 'LONG_DISTANCE', 'HIGHSPEED_RAIL', 'NIGHT_RAIL']; // not 'RAIL': there it also means U-Bahn
const STATION = [...RAIL, 'SUBWAY'];
const MODES = [
  { key: 'train', label: 'S-Bahn and train', c: 'c-purple', modes: RAIL },
  { key: 'subway', label: 'U-Bahn', c: 'c-orange', modes: ['SUBWAY'] },
  { key: 'tram', label: 'Tram', c: 'c-red', modes: ['TRAM'] },
  { key: 'bus', label: 'Bus', c: 'c-blue', modes: ['BUS'] },
];
let trTimer = null, trTick = null, near = null, nearPos = null, goTo = null, goRun = 0, sugRun = 0, sugTimer = null;

async function getJSON(url, opts = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try { const r = await fetch(url, { ...opts, signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const lineName = (l) => (l.routeShortName || l.displayName || l.mode || '').replace(/^([A-Z]+) \d{3,}$/, '$1'); // "REX 2258" -> "REX"
const stopName = (n) => (n || '').replace(/^Wien\s+/, '');
const metres = (a, b) => distanceKm(a, b) * 1000;
const distLabel = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 10) * 10 + ' m');
const clockAt = (iso) => fmt('Europe/Vienna', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
const minsLabel = (iso) => { const m = Math.floor((new Date(iso) - Date.now()) / 60000); return m <= 0 ? 'Now' : m >= 60 ? clockAt(iso) : m + ' min'; };
const walkLink = (p) => `https://maps.apple.com/?daddr=${p.lat},${p.lon}&dirflg=w`;
const LOC_OFF = 'Location is off. Allow it in Settings → Privacy → Location Services → Safari Websites, then tap Find again.';
const herePos = (maxAge) => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error('location'));
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), () => no(new Error('location')),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: maxAge });
});

/* ---- station entrances ---- */
const doorCache = new Map(), doorKey = (p) => p.lat.toFixed(3) + ',' + p.lon.toFixed(3);
async function loadDoors(points) {
  const todo = [...new Map(points.filter((p) => !doorCache.has(doorKey(p))).map((p) => [doorKey(p), p])).values()];
  if (!todo.length) return;
  const q = '[out:json][timeout:15];(' + todo.map((p) =>
    `node(around:350,${p.lat.toFixed(5)},${p.lon.toFixed(5)})[railway~"^(subway_entrance|train_station_entrance)$"];`).join('') + ');out;';
  for (const api of OSM_APIS) {
    try {
      const r = await getJSON(api, { method: 'POST', body: new URLSearchParams({ data: q }) });
      if (r.remark) continue; // the server ran out of time: the list may be incomplete
      const all = (r.elements || []).map((e) => ({ lat: e.lat, lon: e.lon, name: [e.tags.ref, e.tags.name].filter(Boolean).join(' · '), step: e.tags.wheelchair === 'yes' }));
      todo.forEach((p) => doorCache.set(doorKey(p), all.filter((d) => metres(d, p) <= 350)));
      return;
    } catch {}
  }
}
function decodeLine(g) {
  const out = [], f = 10 ** (g.precision || 6), s = g.points || '';
  let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, m = 1, b; do { b = s.charCodeAt(i++) - 63; r += (b & 31) * m; m *= 32; } while (b >= 32); return r % 2 ? -(r + 1) / 2 : r / 2; };
  while (i < s.length) { lat += next(); lon += next(); out.push({ lat: lat / f, lon: lon / f }); }
  return out;
}
function metresToLine(p, line) {
  const k = Math.cos(p.lat * Math.PI / 180), xy = (q) => [(q.lon - p.lon) * k * 111320, (q.lat - p.lat) * 111320];
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = xy(line[Math.max(0, i - 1)]), [bx, by] = xy(line[i]), dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
/* the named entrance that the walking path really goes through; null = none mapped on the path */
function doorOnPath(leg, station) {
  const doors = doorCache.get(doorKey(station)), line = decodeLine(leg.legGeometry || {});
  if (!doors || line.length < 2) return null;
  const hit = doors.filter((d) => d.name).map((d) => ({ ...d, off: metresToLine(d, line) })).sort((a, b) => a.off - b.off)[0];
  return hit && hit.off <= 15 ? { ...hit, sure: hit.off <= 5 } : null;
}

/* ---- where to? ---- */
const areaOf = (g) => { const a = (g.areas || []).filter((x) => x.adminLevel >= 8 && x.adminLevel <= 9)[0]; return [g.zip, a && a.name].filter(Boolean).join(' '); };
async function suggest(text) {
  const run = ++sugRun, bias = nearPos || VIENNA;
  try {
    const list = await getJSON(`${TR_API}/v1/geocode?text=${encodeURIComponent(text)}&language=de&place=${bias.lat.toFixed(2)},${bias.lon.toFixed(2)}&placeBias=5`);
    if (run !== sugRun) return null;
    const seen = new Set();
    const hits = list.map((g) => ({ name: stopName(g.name) + (g.type === 'ADDRESS' && g.houseNumber && !g.name.includes(g.houseNumber) ? ' ' + g.houseNumber : ''), sub: areaOf(g), stop: g.type === 'STOP', lat: g.lat, lon: g.lon }))
      .filter((h) => { const k = h.name + h.stop + h.sub; return !seen.has(k) && seen.add(k); }).slice(0, 6);
    $('goSug').innerHTML = hits.length ? hits.map((h, i) => `<li><button type="button" data-i="${i}">${esc(h.name)}<small>${h.stop ? 'Stop' : 'Place'}${h.sub ? ' · ' + esc(h.sub) : ''}</small></button></li>`).join('') : '<li class="lbl">Nothing found.</li>';
    $('goSug').hits = hits; $('goSug').hidden = false;
    return hits;
  } catch {
    if (run === sugRun) { $('goSug').hidden = true; $('goStatus').textContent = 'Search is not reachable right now.'; }
    return null;
  }
}
function pick(h) {
  clearTimeout(sugTimer); sugRun++; goTo = h;
  $('goInput').value = h.name; $('goInput').blur(); $('goSug').hidden = true;
  planRoute();
}
$('goInput').addEventListener('input', () => {
  clearTimeout(sugTimer); sugRun++;
  const v = $('goInput').value.trim();
  if (v.length < 3) { $('goSug').hidden = true; return; }
  sugTimer = setTimeout(() => suggest(v), 350);
});
$('goSug').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick($('goSug').hits[+b.dataset.i]); });
$('goForm').addEventListener('submit', async (e) => {
  e.preventDefault(); clearTimeout(sugTimer);
  const v = $('goInput').value.trim();
  if (goTo && v === goTo.name) return planRoute();
  if (v.length < 2) return;
  goRun++; goTo = null; $('goList').innerHTML = ''; $('goStatus').textContent = 'Starts from your current location';
  const hits = await suggest(v);
  if (hits && hits.length) pick(hits[0]);
});

/* ---- the way there ---- */
async function planRoute() {
  const run = ++goRun, to = goTo;
  $('goList').innerHTML = ''; $('goStatus').textContent = 'Finding your location…';
  try {
    const from = await herePos(15000);
    if (run !== goRun) return;
    nearPos = from; $('goStatus').textContent = 'Finding the way…';
    const r = await getJSON(`${TR_API}/v5/plan?fromPlace=${from.lat.toFixed(5)},${from.lon.toFixed(5)}&toPlace=${to.lat},${to.lon}&numItineraries=3&language=de`);
    if (run !== goRun) return;
    const walk = (r.direct || []).filter((i) => i.legs.every((l) => l.mode === 'WALK')).sort((a, b) => a.duration - b.duration)[0];
    let ways = (r.itineraries || []).filter((i) => !i.legs.some((l) => l.cancelled)).slice(0, 3);
    if (walk && (walk.duration <= 900 || !ways.length)) ways = [walk, ...ways].slice(0, 3);
    if (!ways.length) { $('goStatus').textContent = 'No connection found'; return; }
    $('goStatus').textContent = `You → ${to.name}`;
    renderWays(ways, false);
    const stations = [];
    ways.forEach((w) => w.legs.forEach((l) => { if (STATION.includes(l.mode)) stations.push(l.from, l.to); }));
    await loadDoors(stations);
    if (run === goRun) renderWays(ways, true);
  } catch (e) {
    if (run === goRun) $('goStatus').textContent = e.message === 'location' ? LOC_OFF.replace('Find again', 'Go') : 'Routes are not reachable right now.';
  }
}
function doorLine(kind, leg, station, ready) {
  const d = doorOnPath(leg, station), known = doorCache.get(doorKey(station));
  if (d) return `<div class="door"><b>${kind}</b> ${esc(d.name)}${d.sure ? '' : ' <small>(likely)</small>'}${d.step ? ' <small>step-free</small>' : ''} <a href="${walkLink(d)}" target="_blank" rel="noopener">Map&nbsp;${ico('external')}</a></div>`;
  return `<div class="door none">${!ready ? `Checking ${kind.toLowerCase()}…` : known ? `${kind} not mapped for this path – follow the signs` : `Could not load the ${kind.toLowerCase()}s`}</div>`;
}
function wayStep(legs, i, ready) {
  const l = legs[i], prev = legs[i - 1], next = legs[i + 1];
  if (l.mode === 'WALK') {
    const out = prev && STATION.includes(prev.mode), into = next && STATION.includes(next.mode), m = l.distance || 0;
    const min = Math.max(1, Math.round(l.duration / 60));
    if (out && into) return `<li><span class="dl wk">${ico('transfer')}</span><div><div class="st">Change to ${esc(lineName(next))}</div><small>${min} min · ${distLabel(m)}${stopName(prev.to.name) === stopName(next.from.name) ? ' · inside ' + esc(stopName(next.from.name)) : ' · to ' + esc(stopName(next.from.name))}</small></div></li>`;
    const target = next ? stopName(next.from.name) : goTo.name, dest = next ? next.from : goTo;
    const by = {}; (l.steps || []).forEach((s) => { if (/[a-zäöüß]{3}/i.test(s.streetName || '')) by[s.streetName] = (by[s.streetName] || 0) + s.distance; });
    const via = Object.keys(by).filter((k) => by[k] >= 30).slice(0, 3);
    return `<li><span class="dl wk">${ico('walk')}</span><div>${out ? doorLine('Exit', l, prev.to, ready) : ''}` +
      `<div class="st">Walk to ${esc(target)}</div><small>${min} min · ${distLabel(m)}${via.length ? ' · via ' + esc(via.join(', ')) : ''} · <a href="${walkLink(dest)}" target="_blank" rel="noopener">Map&nbsp;${ico('external')}</a></small>` +
      `${into ? doorLine('Entrance', l, next.from, ready) : ''}</div></li>`;
  }
  const n = (l.intermediateStops || []).length + 1, track = l.from.track, group = MODES.find((m) => m.modes.includes(l.mode));
  return `<li class="${group ? group.c : 'c-tan'}"><span class="dl">${esc(lineName(l))}</span><div>` +
    `<div class="st">${esc(stopName(l.from.name))} → ${esc(stopName(l.to.name))}</div>` +
    `<small>${clockAt(l.startTime)} · direction ${esc(stopName(l.headsign))}${track ? ' · pl. ' + esc(track) : ''}</small>` +
    `<small>Get off after ${n} stop${n > 1 ? 's' : ''} · ${clockAt(l.endTime)}${l.realTime ? ' · <em>live</em>' : ''}</small></div></li>`;
}
function renderWays(ways, ready) {
  const open = [...$('goList').querySelectorAll('details')].map((d) => d.open);
  $('goList').innerHTML = ways.map((w, i) => {
    const rides = w.legs.filter((l) => l.mode !== 'WALK').map(lineName);
    return `<details class="panel c-gold way"${(open.length ? open[i] : i === 0) ? ' open' : ''}><summary><span>${rides.length ? esc(rides.join(' → ')) : 'On foot'}</span><b>${Math.round(w.duration / 60)} min</b>${ico('expand')}` +
      `<small>${rides.length ? `Leave ${clockAt(w.startTime)} · ` : ''}${rides.length ? 'arrive' : 'Arrive'} ${clockAt(w.endTime)}</small></summary><ol class="steps">${w.legs.map((l, k) => wayStep(w.legs, k, ready)).join('')}</ol></details>`;
  }).join('');
}

/* ---- closest train / U-Bahn / tram / bus stop ---- */
async function findNear() {
  $('nearStatus').textContent = 'Finding your location…';
  try {
    const me = await herePos(30000);
    nearPos = me;
    let groups = [];
    for (const km of [0.8, 3]) { // look close by first, wider only when a kind is missing
      const dLat = km / 111.32, dLon = dLat / Math.cos(me.lat * Math.PI / 180);
      const stops = (await getJSON(`${TR_API}/v1/map/stops?min=${(me.lat - dLat).toFixed(5)},${(me.lon - dLon).toFixed(5)}&max=${(me.lat + dLat).toFixed(5)},${(me.lon + dLon).toFixed(5)}`))
        .map((s) => ({ ...s, m: metres(me, s) })).sort((a, b) => a.m - b.m);
      groups = MODES.map((g) => ({ ...g, stop: stops.find((s) => (s.modes || []).some((x) => g.modes.includes(x))) })).filter((g) => g.stop);
      if (groups.length === MODES.length) break;
    }
    if (!groups.length) { near = null; $('nearList').innerHTML = ''; $('nearStatus').textContent = 'No stops within 3 km.'; return; }
    near = { groups };
    const s = (groups.find((g) => g.key === 'train') || groups[0]).stop;
    $('nenajBtn').href = `https://maps.nenaj.at/wien#map=15.5/${s.lat}/${s.lon}/0/0&show=ubahn,fernbahnhof`;
    $('nearStatus').textContent = 'Closest stop of each kind';
    renderNear(); loadNearDeps();
    const mine = near;
    await loadDoors(groups.filter((g) => g.key === 'train' || g.key === 'subway').map((g) => g.stop));
    if (near === mine) renderNear();
  } catch (e) { $('nearStatus').textContent = e.message === 'location' ? LOC_OFF : 'Could not load nearby stops right now.'; }
}
function depRow(d) {
  const p = d.place, delay = d.realTime ? Math.round((new Date(p.departure) - new Date(p.scheduledDeparture)) / 60000) : 0, cx = d.cancelled || p.cancelled;
  const meta = `${clockAt(p.scheduledDeparture)}${delay > 0 ? ` <em>+${delay}</em>` : ''}${p.track ? ` · pl. ${esc(p.track)}` : ''}${d.realTime ? ' · live' : ''}`;
  return `<li class="${cx ? 'cx' : ''}"><span class="dl">${esc(lineName(d))}</span>` +
    `<span class="dd">${esc(stopName(d.headsign))}<small>${cx ? 'Cancelled' : meta}</small></span>${cx ? `<span class="dc" role="img" aria-label="Cancelled">${ico('close')}</span>` : `<span class="dc">${minsLabel(p.departure)}</span>`}</li>`;
}
function renderNear() {
  if (!near) return;
  $('nearList').innerHTML = near.groups.map((g) => {
    const s = g.stop, deps = g.deps && g.deps.filter((d) => new Date(d.place.departure) > Date.now() - 30000).slice(0, 4);
    const doors = (g.key === 'train' || g.key === 'subway') && doorCache.get(doorKey(s));
    const door = doors && nearPos && doors.filter((d) => d.name && metres(d, s) <= 250).sort((a, b) => metres(a, nearPos) - metres(b, nearPos))[0];
    return `<div class="panel ${g.c} transit"><h3>${g.label}</h3><div class="near"><div class="near-name">${esc(stopName(s.name))}</div>` +
      `<div class="near-meta">${distLabel(s.m)} · ~${Math.max(1, Math.round(s.m / 65))} min walk · <a href="${walkLink(door || s)}" target="_blank" rel="noopener">Directions&nbsp;${ico('external')}</a></div>` +
      `${door ? `<div class="door"><b>Closest entrance</b> ${esc(door.name)}</div>` : ''}</div>` +
      `<ul class="deps">${g.err ? '<li class="lbl">Departures unavailable right now.</li>' : !deps ? '<li class="lbl">Loading…</li>' : deps.length ? deps.map(depRow).join('') : '<li class="lbl">Nothing in the next 2 hours.</li>'}</ul></div>`;
  }).join('');
}
async function loadNearDeps() {
  if (!near) return;
  const mine = near;
  await Promise.all(mine.groups.map(async (g) => {
    try {
      const r = await getJSON(`${TR_API}/v5/stoptimes?stopId=${encodeURIComponent(g.stop.parentId || g.stop.stopId)}&n=30&radius=150&mode=${g.modes.join(',')}&language=de`), seen = new Set();
      g.deps = r.stopTimes.filter((d) => {
        const k = [d.routeShortName, d.headsign, d.place.scheduledDeparture].join('|');
        return g.modes.includes(d.mode) && d.place.name === g.stop.name && new Date(d.place.departure) < Date.now() + 7200000 && !seen.has(k) && seen.add(k);
      });
      g.err = false;
    } catch { g.err = !g.deps; }
  }));
  if (near === mine) renderNear();
}
$('nearBtn').onclick = findNear;
function startTransit() {
  if (trTimer) return;
  if (near) loadNearDeps(); else findNear();
  trTimer = setInterval(loadNearDeps, 60000);
  trTick = setInterval(renderNear, 10000);
}
function stopTransit() { clearInterval(trTimer); clearInterval(trTick); trTimer = trTick = null; }

/* ---------------- digital cards ---------------- */
$('cardSwitch').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $('cardSwitch').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  $('cardFrame').src = b.dataset.card; $('cardOpen').href = b.dataset.card;
});

/* ---------------- boot ---------------- */
const startTab = location.hash.slice(1) || store.get('tab', 'time');
if (document.getElementById('view-' + startTab)) show(startTab);
$('locName').textContent = place.name; $('heroCity').textContent = place.name;
placeKaaba();
tickClocks();
tickStardate(); setInterval(tickStardate, 8640);
renderLight(); renderOccasions(); renderAlt();
if (store.get('geo', false)) startAlt();
setInterval(tickClocks, 1000);
requestAnimationFrame(frame);
loadWeather();
setInterval(loadWeather, 10 * 60000);
if (store.get('geo', false)) locate(false);
fitPill();
window.addEventListener('resize', () => { placeKaaba(); fitPill(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopAlt(); stopTransit(); return; }
  if ($('view-wien').classList.contains('active')) startTransit();
  tickClocks(); loadWeather(); renderOccasions();
  if (store.get('geo', false)) startAlt();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
