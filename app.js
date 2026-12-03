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

/* ---------------- tabs ---------------- */
const tabs = $('tabs');
function show(view) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.body.classList.toggle('compact', view !== 'time');
  store.set('tab', view);
  window.scrollTo({ top: 0 });
  if (view === 'trek') loadNews();
  if (view === 'more') loadRates();
}
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if ($('view-' + v)) show(v); });
tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.view); });
$('nextMini').addEventListener('click', () => show('prayer'));

/* ---------------- clocks ---------------- */
const ZONES = [
  { city: 'New York', note: 'US East', tz: 'America/New_York' },
  { city: 'London', note: 'UK', tz: 'Europe/London' },
  { city: 'Vienna', note: 'Austria', tz: 'Europe/Vienna' },
  { city: 'Tehran', note: 'Iran', tz: 'Asia/Tehran' },
  { city: 'Los Angeles', note: 'US West', tz: 'America/Los_Angeles' },
  { city: 'Mecca', note: 'Saudi Arabia', tz: 'Asia/Riyadh' },
  { city: 'Dubai', note: 'UAE', tz: 'Asia/Dubai' },
  { city: 'Tokyo', note: 'Japan', tz: 'Asia/Tokyo' },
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
  $('heroTime').textContent = fmt(localTz, hms).format(now);
  $('heroDate').textContent = fmt(localTz, { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const homeOff = offsetMinutes(localTz, now);
  ZONES.forEach((z, i) => {
    const el = $('c' + i);
    el.querySelector('.t').textContent = fmt(z.tz, hms).format(now);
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
  $('nextIn').textContent = left;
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
  $('dial').style.transform = `rotate(${-heading}deg)`;
  $('qHeading').textContent = Math.round(heading) + '°';
  const diff = ((qibla - heading + 540) % 360) - 180;
  const aligned = Math.abs(diff) < 4;
  $('compass').classList.toggle('aligned', aligned);
  $('qStatus').textContent = aligned ? '✓ You are facing the Qibla' : `Turn ${diff > 0 ? 'right ↻' : 'left ↺'} ${Math.round(Math.abs(diff))}°`;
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
    $('qStatus').textContent = 'Hold your phone flat…';
    setTimeout(() => { if (heading == null) $('qStatus').textContent = 'No compass found on this device. Use the bearing: ' + Math.round(qibla) + '° from North.'; }, 3000);
  };
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((s) => s === 'granted' ? go() : ($('qStatus').textContent = 'Motion access was denied. Allow it in Settings → Safari → Motion & Orientation.'))
      .catch(() => ($('qStatus').textContent = 'Could not start the compass.'));
  } else go();
}
$('compassBtn').onclick = startCompass;

/* ---------------- weather ---------------- */
const WMO = {
  0: ['Clear sky', '☀️', '🌙'], 1: ['Mainly clear', '🌤', '🌙'], 2: ['Partly cloudy', '⛅', '☁️'], 3: ['Overcast', '☁️', '☁️'],
  45: ['Fog', '🌫', '🌫'], 48: ['Freezing fog', '🌫', '🌫'], 51: ['Light drizzle', '🌦', '🌧'], 53: ['Drizzle', '🌦', '🌧'], 55: ['Heavy drizzle', '🌧', '🌧'],
  56: ['Freezing drizzle', '🌧', '🌧'], 57: ['Freezing drizzle', '🌧', '🌧'], 61: ['Light rain', '🌦', '🌧'], 63: ['Rain', '🌧', '🌧'], 65: ['Heavy rain', '🌧', '🌧'],
  66: ['Freezing rain', '🌧', '🌧'], 67: ['Freezing rain', '🌧', '🌧'], 71: ['Light snow', '🌨', '🌨'], 73: ['Snow', '🌨', '🌨'], 75: ['Heavy snow', '❄️', '❄️'],
  77: ['Snow grains', '🌨', '🌨'], 80: ['Rain showers', '🌦', '🌧'], 81: ['Rain showers', '🌧', '🌧'], 82: ['Violent showers', '⛈', '⛈'],
  85: ['Snow showers', '🌨', '🌨'], 86: ['Snow showers', '❄️', '❄️'], 95: ['Thunderstorm', '⛈', '⛈'], 96: ['Thunderstorm, hail', '⛈', '⛈'], 99: ['Thunderstorm, hail', '⛈', '⛈'],
};
const wmo = (c, day = 1) => { const w = WMO[c] || ['–', '🌡', '🌡']; return { text: w[0], icon: day ? w[1] : w[2] }; };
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
  $('wxIcon').textContent = now.icon;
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
    html += `<div class="hour"><div>${i === start ? 'Now' : h.time[i].slice(11, 13)}</div><div class="i">${x.icon}</div><b>${Math.round(h.temperature_2m[i])}°</b>` +
      `<div class="h">💧${Math.round(h.relative_humidity_2m[i])}%</div>${h.precipitation_probability[i] > 10 ? `<div class="h">☔${h.precipitation_probability[i]}%</div>` : ''}</div>`;
  }
  $('wxHours').innerHTML = html;
  $('wxDays').innerHTML = d.time.map((t, i) => {
    const name = i === 0 ? 'Today' : new Date(t + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
    return `<li><span class="dn">${name}</span><span class="di">${wmo(d.weather_code[i]).icon}</span><span class="dp">${d.precipitation_probability_max[i] > 10 ? '☔' + d.precipitation_probability_max[i] + '%' : ''}</span>` +
      `<span class="dr"><span>${Math.round(d.temperature_2m_min[i])}°</span> / ${Math.round(d.temperature_2m_max[i])}°</span></li>`;
  }).join('');
  const isVienna = distanceKm(place, VIENNA) < 25;
  $('wetterLink').href = isVienna ? 'https://www.wetter.at/wetter/oesterreich/wien/wien' : 'https://www.wetter.at/';
  $('wetterLink').textContent = isVienna ? 'Open wetter.at for Vienna ↗' : 'Open wetter.at ↗';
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
$('locBtn').onclick = () => locate(true);

/* ---------------- Star Trek news ---------------- */
let news = null, newsFilter = 'All';
async function loadNews() {
  if (news) return;
  try {
    const r = await fetch('data/news.json?v=' + Math.floor(Date.now() / 600000));
    news = await r.json();
  } catch { $('news').innerHTML = '<li class="muted">Could not load news right now.</li>'; return; }
  const when = new Date(news.updated);
  $('newsUpdated').textContent = 'Updated ' + when.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const sources = ['All', ...new Set(news.items.map((i) => i.source))];
  $('newsFilters').innerHTML = sources.map((s) => `<button class="${s === newsFilter ? 'on' : ''}">${s}</button>`).join('');
  renderNews();
}
$('newsFilters').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  newsFilter = b.textContent;
  $('newsFilters').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  renderNews();
});
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 60) return m + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' h ago';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
function renderNews() {
  const items = news.items.filter((i) => newsFilter === 'All' || i.source === newsFilter);
  $('news').innerHTML = items.map((i) => `<li><a href="${esc(i.link)}" target="_blank" rel="noopener">` +
    (i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy" onerror="this.remove()">` : '') +
    `<div><div class="nt">${esc(i.title)}</div>${i.summary ? `<div class="ns">${esc(i.summary)}</div>` : ''}<div class="nm">${esc(i.source)} · ${ago(i.date)}</div></div></a></li>`).join('');
}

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
  $('tasPhrase').textContent = tas >= 100 ? 'Completed ✓' : s.en;
  $('tasAr').textContent = tas >= 100 ? 'تقبّل الله' : s.ar;
  $('tasCount').textContent = Math.min(left, s.n);
  $('tasOf').textContent = '/ ' + s.n;
  $('tasTotal').textContent = `Total ${tas} / 100`;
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
  const names = [['New moon', '🌑'], ['Waxing crescent', '🌒'], ['First quarter', '🌓'], ['Waxing gibbous', '🌔'], ['Full moon', '🌕'], ['Waning gibbous', '🌖'], ['Last quarter', '🌗'], ['Waning crescent', '🌘']];
  const [n, i] = names[Math.round(frac * 8) % 8];
  $('moonIcon').textContent = i; $('moonName').textContent = n;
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
  $('curOut').textContent = `${a.toLocaleString('en')} ${f} = ${v.toLocaleString('en', { maximumFractionDigits: 2 })} ${t}`;
}
['curAmt', 'curFrom', 'curTo'].forEach((id) => $(id).addEventListener('input', convert));

/* ---------------- M.A.L.A. assistant ---------------- */
let voiceOn = store.get('voice', true), voice = null, typer = null;
// Rank voices so the most natural one wins (iPhone Premium/Enhanced/Siri, Edge "Natural", Chrome Google).
function voiceScore(v) {
  const n = v.name + ' ' + v.voiceURI; let sc = 0;
  if (/premium/i.test(n)) sc += 100;
  if (/natural|neural/i.test(n)) sc += 95;
  if (/siri/i.test(n)) sc += 85;
  if (/enhanced/i.test(n)) sc += 70;
  if (/google/i.test(n)) sc += 40;
  if (/\b(Ava|Zoe|Evan|Nathan|Serena|Jamie|Samantha|Daniel|Aria|Jenny|Guy|Sonia|Ryan)\b/i.test(n)) sc += 10;
  if (/en-(US|GB)/i.test(v.lang)) sc += 5;
  if (/compact|eloquence|Albert|Bad News|Good News|Bahh|Hysterical|Pipe Organ|Bells|Boing|Bubbles|Cellos|Wobble|Zarvox|Trinoids|Whisper|Jester|Organ|Superstar|Ralph|Fred|Junior|Kathy|Grandma|Grandpa|Rocko|Shelley|Flo|Reed|Sandy|Eddy/i.test(n)) sc -= 200;
  return sc;
}
let enVoices = [];
function pickVoice() {
  enVoices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang) && voiceScore(v) > -100).sort((a, b) => voiceScore(b) - voiceScore(a));
  const saved = store.get('voiceName', '');
  voice = enVoices.find((v) => v.name === saved) || enVoices[0] || null;
  const sel = $('voiceSel'); if (!sel) return;
  sel.innerHTML = enVoices.map((v) => `<option value="${esc(v.name)}" ${voice && v.name === voice.name ? 'selected' : ''}>${esc(v.name)} · ${v.lang}</option>`).join('') || '<option>No voices found</option>';
  $('voiceTip').style.display = enVoices.some((v) => /premium|enhanced|siri|natural|neural/i.test(v.name + v.voiceURI)) ? 'none' : 'block';
}
/* soft UI chime (Web Audio, no files) */
let actx = null;
function chime(kind = 'answer') {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const notes = kind === 'listen' ? [660, 990] : [880, 1320];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.09;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.08, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch {}
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
$('aiMute').textContent = voiceOn ? '🔊' : '🔇';
$('aiMute').onclick = () => { voiceOn = !voiceOn; store.set('voice', voiceOn); $('aiMute').textContent = voiceOn ? '🔊' : '🔇'; if (!voiceOn && window.speechSynthesis) speechSynthesis.cancel(); };

function say(text, speak = true) {
  const el = $('aiSay'); clearInterval(typer); el.textContent = ''; let i = 0;
  $('reactor').classList.add('talking');
  typer = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) { clearInterval(typer); setTimeout(() => $('reactor').classList.remove('talking'), 600); } }, 14);
  if (speak) chime();
  if (speak && voiceOn && 'speechSynthesis' in window) {
    speechSynthesis.cancel();
    const clean = text.replace(/[•·]/g, '. ').replace(/°C?/g, ' degrees').replace(/%/g, ' percent').replace(/M\.A\.L\.A\./g, 'Mala');
    // short sentences sound smoother and avoid iOS cutting long speech off
    (clean.match(/[^.!?]+[.!?]*/g) || [clean]).forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part.trim());
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = 1.0; u.pitch = 1.0;
      setTimeout(() => speechSynthesis.speak(u), i ? 0 : 380);
    });
  }
}
const left = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} hour${m >= 120 ? 's' : ''} ${m % 60} minutes`; };
function weatherLine() {
  const w = store.get('wx', null); if (!w) return 'Weather data is still loading.';
  const c = w.current, d = w.daily;
  return `In ${place.name} it is ${Math.round(c.temperature_2m)}°C and ${wmo(c.weather_code, c.is_day).text.toLowerCase()}, feels like ${Math.round(c.apparent_temperature)}°. Humidity ${Math.round(c.relative_humidity_2m)}%, high ${Math.round(d.temperature_2m_max[0])}°, low ${Math.round(d.temperature_2m_min[0])}°, rain chance ${d.precipitation_probability_max[0] ?? 0}%.`;
}
function prayerLine() {
  const nx = nextPrayer(new Date()); const name = PRAYERS.find((p) => p.k === nx.key).en;
  return `Next is ${name} at ${hm(nx.at)}, in ${left(nx.at - new Date())}.`;
}
async function newsLine(n = 3) {
  await loadNews(); if (!news) return 'I could not reach the Star Trek news feed.';
  return 'Latest from Starfleet: ' + news.items.slice(0, n).map((i) => i.title).join(' • ');
}
async function respond(raw) {
  const q = raw.toLowerCase().trim(); if (!q) return;
  $('aiStatus').textContent = 'PROCESSING…';
  let out;
  const h = new Date().getHours();
  const greet = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const zone = ZONES.find((z) => q.includes(z.city.toLowerCase()) || (z.note && q.includes(z.note.toLowerCase())))
    || (/\b(us|usa|america|east coast)\b/.test(q) && ZONES[0]) || (/\b(iran)\b/.test(q) && ZONES[3]);
  const cur = q.match(/([\d.,]+)\s*([a-z]{3})\s*(?:to|in|=)\s*([a-z]{3})/);
  const one = PRAYERS.find((p) => q.includes(p.k));
  if (/brief|status|report|hello|hi\b|salam|good (morning|evening|afternoon)/.test(q)) {
    out = `${greet}, Mohammad. It is ${fmt(localTz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())}, ${$('heroDate').textContent}. ${weatherLine()} ${prayerLine()} ${await newsLine(1)}.`;
  } else if (cur) {
    await loadRates(); const [, a, f, t] = cur; const F = f.toUpperCase(), T = t.toUpperCase();
    out = rates && rates[F] && rates[T] ? `${a} ${F} is ${(parseFloat(a.replace(',', '.')) / rates[F] * rates[T]).toLocaleString('en', { maximumFractionDigits: 2 })} ${T}, at today's ECB rate.` : `I don't have a rate for ${F} to ${T}.`;
  } else if (one && !/next/.test(q)) {
    const t = prayerTimes(new Date(), place.lat, place.lon)[one.k];
    out = `${one.en} today in ${place.name} is at ${hm(t)}.`;
  } else if (/pray|namaz|azan|adhan|salat|imsak/.test(q)) {
    out = prayerLine(); show('prayer');
  } else if (/qibla|mecca|makkah|kaaba/.test(q)) {
    out = `The Qibla from ${place.name} is ${Math.round(qibla)}° from north — about ${Math.round(distanceKm(place, KAABA)).toLocaleString('en')} kilometres to Mecca. Opening the compass.`; show('qibla');
  } else if (/weather|temp|humid|rain|snow|cold|hot|wind|umbrella|wetter/.test(q)) {
    out = weatherLine();
  } else if (/trek|news|starfleet|enterprise/.test(q)) {
    out = await newsLine(3);
  } else if (/time|clock/.test(q) || zone) {
    const z = zone || { city: place.name, tz: localTz };
    out = `It is ${fmt(z.tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())} in ${z.city}, ${fmt(z.tz, { weekday: 'long' }).format(new Date())}.`;
  } else if (/date|hijri|persian|today/.test(q)) {
    out = `Today is ${$('heroDate').textContent}. Hijri ${$('hijri').textContent}, Persian ${$('persian').textContent}.`;
  } else if (/moon/.test(q)) {
    out = `The moon is a ${$('moonName').textContent.toLowerCase()}, ${$('moonIllum').textContent}.`;
  } else if (/tasbih|zikr|dhikr/.test(q)) {
    out = 'Opening the Tasbih of Lady Fatima.'; show('more');
  } else if (/thank/.test(q)) {
    out = 'Always at your service, Mohammad.';
  } else {
    out = 'I can tell you the time anywhere, prayer times, the Qibla, weather and humidity, Star Trek news, currency and the moon. Try “briefing”.';
  }
  $('aiStatus').textContent = 'M.A.L.A. ONLINE · ALL SYSTEMS NOMINAL';
  say(out);
}
$('aiForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('aiInput').value; $('aiInput').value = ''; $('aiInput').blur(); respond(v); });
$('aiChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) respond(b.textContent); });
$('reactor').addEventListener('click', () => respond('briefing'));
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) $('aiMic').style.display = 'none';
$('aiMic').onclick = () => {
  const r = new SR(); r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
  $('aiMic').classList.add('on'); $('aiStatus').textContent = 'LISTENING…'; chime('listen');
  r.onresult = (e) => { const t = [...e.results].map((x) => x[0].transcript).join(''); $('aiInput').value = t; if (e.results[e.results.length - 1].isFinal) { $('aiInput').value = ''; respond(t); } };
  r.onerror = (e) => { $('aiStatus').textContent = e.error === 'not-allowed' ? 'MICROPHONE BLOCKED — ALLOW IT IN SETTINGS' : 'DID NOT CATCH THAT'; };
  r.onend = () => $('aiMic').classList.remove('on');
  r.start();
};
setTimeout(() => {
  const h = new Date().getHours();
  say(`${h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, Mohammad. All systems are online. Tap the core for your briefing, or ask me anything.`, false);
}, 400);

$('voiceSel').addEventListener('change', (e) => { store.set('voiceName', e.target.value); voice = enVoices.find((v) => v.name === e.target.value) || voice; });
$('voiceTest').onclick = () => say('Good evening, Mohammad. This is how I sound. Next prayer, weather and Star Trek news are ready when you are.');
if ('speechSynthesis' in window) pickVoice();

/* ---------------- boot ---------------- */
const startTab = location.hash.slice(1) || store.get('tab', 'time');
if (document.getElementById('view-' + startTab)) show(startTab);
$('locName').textContent = place.name; $('heroCity').textContent = place.name;
placeKaaba();
tickClocks();
setInterval(tickClocks, 1000);
loadWeather();
setInterval(loadWeather, 10 * 60000);
if (store.get('geo', false)) locate(false);
window.addEventListener('resize', placeKaaba);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tickClocks(); loadWeather(); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
