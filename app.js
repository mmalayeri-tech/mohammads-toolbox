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
  store.set('tab', view);
  window.scrollTo({ top: 0 });
  if (view === 'flights') startFlights(); else stopFlights();
  if (view === 'more') { loadRates(); const f = $('cardFrame'); if (!f.src) f.src = f.dataset.src; }
  if (view === 'prayer') requestAnimationFrame(placeKaaba);
  if (view === 'wien') startTransit(); else if (typeof stopTransit === 'function' && trTimer) stopTransit();
}
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if ($('view-' + v)) show(v); });
tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.view); });
$('nextMini').addEventListener('click', () => show('prayer'));

/* ---------------- clocks ---------------- */
const ZONES = [
  { city: 'New York', note: 'US East', tz: 'America/New_York' },
  { city: 'Orlando', note: 'Florida', tz: 'America/New_York' },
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

/* ---------------- flights: own premium radar from open ADS-B community networks ----------------
   Same kind of data Flightradar24 uses (volunteer ADS-B receivers + MLAT), but from open,
   unfiltered aggregators: no key, no account, military and "blocked" aircraft included.
   Tries each feed in turn, so if one is down the next one answers. */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FEEDS = [ // both work without any key; each has a free daily allowance per connection
  { name: 'adsb.lol', point: (la, lo, nm) => `https://api.adsb.lol/v2/point/${la}/${lo}/${nm}`, find: (k, v) => `https://api.adsb.lol/v2/${k}/${v}` },
  { name: 'OpenSky', point: (la, lo, nm) => { const d = nm / 60, e = d / Math.cos(la * RAD); return `https://opensky-network.org/api/states/all?extended=1&lamin=${(la - d).toFixed(3)}&lamax=${(+la + d).toFixed(3)}&lomin=${(lo - e).toFixed(3)}&lomax=${(+lo + e).toFixed(3)}`; },
    find: (k, v) => (k === 'hex' ? `https://opensky-network.org/api/states/all?extended=1&icao24=${v.replace('~', '')}` : null), sky: true },
];
const today = () => new Date().toISOString().slice(0, 10);
function feedState() { const st = store.get('flFeedDay', {}); return st.day === today() ? st : { day: today(), used: {}, out: {} }; }
function countUse(name, out) { const st = feedState(); st.used[name] = (st.used[name] || 0) + 1; if (out) st.out[name] = Date.now(); store.set('flFeedDay', st); }
function fromSky(s) { // OpenSky state vector → the same shape as the ADS-B feeds
  const m2ft = 3.28084, ms2kt = 1.94384;
  return { hex: s[0], flight: s[1] || '', lat: s[6], lon: s[5], alt_baro: s[8] ? 'ground' : s[7] != null ? s[7] * m2ft : null, alt_geom: s[13] != null ? s[13] * m2ft : null,
    gs: s[9] != null ? s[9] * ms2kt : null, track: s[10], baro_rate: s[11] != null ? Math.round(s[11] * 196.85) : null, squawk: s[14] || '',
    type: ['adsb_icao', 'asterix', 'mlat', 'flarm'][s[16]] || '', seen: s[4] ? Math.max(0, Date.now() / 1000 - s[4]) : null, category: s[17] ? 'A' + Math.max(0, s[17] - 1) : '', dbFlags: 0, ownOp: s[2] };
}
async function feedFetch(urlOf) {
  const st = feedState(), resting = (n) => Date.now() - (st.out[n] || 0) < 3600000;
  for (const f of FEEDS) {
    if (resting(f.name)) continue; // refused recently (allowance used up): try again in an hour
    const url = urlOf(f); if (!url) continue;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); clearTimeout(t);
      if (r.status === 429 || r.status === 401 || r.status === 403) { countUse(f.name, true); continue; }
      if (!r.ok) continue;
      const j = await r.json();
      const ac = f.sky ? (j.states || []).map(fromSky) : j.ac || j.aircraft;
      if (!Array.isArray(ac)) { countUse(f.name, true); continue; } // an error message instead of data (e.g. key required)
      countUse(f.name);
      return { feed: f.name, ac };
    } catch {}
  }
  const now = feedState(); throw new Error(FEEDS.every((f) => Date.now() - (now.out[f.name] || 0) < 3600000) ? 'limit' : 'down');
}
const FL_FILTERS = [['all', 'ALL'], ['air', 'AIRBORNE'], ['low', 'BELOW 10 000 FT'], ['mil', 'MILITARY'], ['heli', 'HELICOPTERS'], ['priv', 'BLOCKED / PRIVATE'], ['sos', 'EMERGENCY']];
const SOS = { 7500: 'HIJACK', 7600: 'RADIO FAILURE', 7700: 'EMERGENCY' };
const LAYERS = {
  dark: ['https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', '© OpenStreetMap · © CARTO'],
  light: ['https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', '© OpenStreetMap · © CARTO'],
  sat: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagery © Esri, Maxar, Earthstar'],
};
const AP_MODES = { autopilot: 'AP', vnav: 'VNAV', lnav: 'LNAV', althold: 'ALT HOLD', approach: 'APPR', tcas: 'TCAS' };
let flTimer = null, flData = [], flFeed = '', flAt = 0, flSel = null, flMap = null, flLayer = null, flTrailLayer = null, flBase = null, flWx = null;
let flMarkers = new Map(), flTrails = new Map(), flBusy = false, flText = '', flRouteLayer = null, flRouteFor = '';
const traceCache = new Map(); let flPathNote = '';
let flFilter = store.get('flFilter', 'all'), flRange = store.get('flRange', 100);
const flOpt = Object.assign({ labels: true, trails: false, wx: false, follow: true, layer: 'dark' }, store.get('flOpt', {}));
const flZoom = () => (flRange <= 25 ? 10 : flRange <= 50 ? 9 : flRange <= 100 ? 8 : 7);
const ftAlt = (a) => (a === 'ground' ? 'GROUND' : a == null ? '–' : Math.round(a).toLocaleString('en-GB') + ' FT');
const fl = (a) => (a.alt_baro === 'ground' ? 'GND' : a.alt_baro == null ? '' : a.alt_baro >= 10000 ? 'FL' + String(Math.round(a.alt_baro / 100)).padStart(3, '0') : Math.round(a.alt_baro / 100) * 100 + '');
const isMil = (a) => (a.dbFlags & 1) === 1;
const isPriv = (a) => (a.dbFlags & 12) !== 0; // 4 = PIA (privacy address), 8 = LADD (FAA blocked list)
const isHeli = (a) => a.category === 'A7' || /^(EC|H1|H2|H6|AS|A1[0-9]9|B06|B4|B2|R22|R44|R66|S76|S92|UH|AH|CH|MI|KA|NH90|EH10|A169|AW|BK17|LYNX|PUMA|TIGR)/.test(a.t || '');
const sosOf = (a) => SOS[a.squawk] || (a.emergency && a.emergency !== 'none' ? a.emergency.toUpperCase() : '');
const callsign = (a) => (a.flight || '').trim();
const label = (a) => callsign(a) || a.r || a.hex.replace('~', '').toUpperCase();
const RAD = Math.PI / 180;
function haversine(la1, lo1, la2, lo2) {
  const dLa = (la2 - la1) * RAD, dLo = (lo2 - lo1) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function bearing(la1, lo1, la2, lo2) {
  const y = Math.sin((lo2 - lo1) * RAD) * Math.cos(la2 * RAD);
  const x = Math.cos(la1 * RAD) * Math.sin(la2 * RAD) - Math.sin(la1 * RAD) * Math.cos(la2 * RAD) * Math.cos((lo2 - lo1) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
const compass = (d) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(d / 22.5) % 16];
function elevation(a) { // angle above the horizon from where you stand (earth curvature included)
  if (a.alt_baro === 'ground' || a.alt_baro == null) return null;
  const d = a.km * 1000, h = (a.alt_geom ?? a.alt_baro) * 0.3048 - (store.get('altM', 170) || 0) - (d * d) / (2 * 6371000 * 1.17);
  return Math.atan2(h, d) / RAD;
}
function greatCircle(a, b, n = 64) { // points along the shortest path over the globe
  const [la1, lo1, la2, lo2] = [a[0] * RAD, a[1] * RAD, b[0] * RAD, b[1] * RAD];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2));
  if (d < 1e-6) return [a, b];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
    const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
    const z = A * Math.sin(la1) + B * Math.sin(la2);
    out.push([Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD]);
  }
  return out;
}
async function traceOf(hex) { // today's full flown path from the open adsb.lol archive (if the browser may read it)
  if (traceCache.has(hex) && Date.now() - traceCache.get(hex).at < 60000) return traceCache.get(hex).pts;
  let pts = null;
  try {
    const r = await fetch(`https://globe.adsb.lol/data/traces/${hex.slice(-2)}/trace_full_${hex}.json`, { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json(), t0 = j.timestamp;
      const all = (j.trace || []).filter((p) => p[1] != null);
      let start = 0; // only the current flight: cut at the last gap of 30+ minutes or last time on the ground
      for (let i = 1; i < all.length; i++) if (all[i][0] - all[i - 1][0] > 1800 || (all[i - 1][3] === 'ground' && all[i][3] !== 'ground')) start = i;
      pts = all.slice(start).map((p) => [p[1], p[2], p[3], (t0 + p[0]) * 1000]);
      if (pts.length < 2) pts = null;
    }
  } catch {}
  traceCache.set(hex, { at: Date.now(), pts });
  return pts;
}
const apIcon = (code) => L.divIcon({ className: 'fl-ap', html: `<b>${esc(code)}</b>`, iconSize: [10, 10], iconAnchor: [5, 5] });
async function drawRoute(fit) {
  if (!flRouteLayer) return;
  const a = flData.find((x) => x.hex === flSel);
  if (!a) { flRouteLayer.clearLayers(); flRouteFor = ''; return; }
  const hex = a.hex.replace('~', ''), cs = callsign(a);
  const [v, tr] = await Promise.all([cs ? routeOf(a) : null, traceOf(hex)]);
  if (flSel !== a.hex) return;
  const cur = flData.find((x) => x.hex === flSel) || a;
  flRouteLayer.clearLayers(); flRouteFor = a.hex;
  const bounds = [[cur.lat, cur.lon]];
  const flown = tr || (flTrails.get(a.hex) || []);
  for (let i = 1; i < flown.length; i++) {
    L.polyline([[flown[i - 1][0], flown[i - 1][1]], [flown[i][0], flown[i][1]]], { color: altColor({ alt_baro: flown[i][2] }), weight: 4, opacity: 0.95, interactive: false }).addTo(flRouteLayer);
  }
  flown.forEach((p) => bounds.push([p[0], p[1]]));
  if (v && v.legs.length >= 2 && v.legs.every((l) => l.lat != null)) {
    const o = v.legs[0], d = v.legs[v.legs.length - 1];
    const start = flown.length ? [flown[0][0], flown[0][1]] : [o.lat, o.lon];
    if (!flown.length || haversine(o.lat, o.lon, start[0], start[1]) > 20) L.polyline(greatCircle([o.lat, o.lon], start), { color: '#ff9900', weight: 2, opacity: 0.6, dashArray: '2 6', interactive: false }).addTo(flRouteLayer);
    L.polyline(greatCircle([cur.lat, cur.lon], [d.lat, d.lon]), { color: '#ffdcb0', weight: 2, opacity: 0.8, dashArray: '8 8', interactive: false }).addTo(flRouteLayer);
    v.legs.forEach((l) => { L.marker([l.lat, l.lon], { icon: apIcon(l.code), interactive: false }).addTo(flRouteLayer); bounds.push([l.lat, l.lon]); });
  }
  flPathNote = tr ? 'FLOWN PATH: FULL FLIGHT' : flown.length > 1 ? 'FLOWN PATH: SINCE YOU OPENED THE TAB' : '';
  if ($('flPathNote')) $('flPathNote').textContent = flPathNote;
  if (fit && flMap && bounds.length > 1) { flOpt.follow = false; saveOpt(); renderToggles(); flMap.fitBounds(L.latLngBounds(bounds).pad(0.15), { maxZoom: 10 }); }
}
function showFlightMap() {
  $('flMap').scrollIntoView({ behavior: 'smooth', block: 'center' });
  drawRoute(true);
}
function renderToggles() { ['labels', 'trails', 'wx', 'follow'].forEach((k) => $('flT-' + k).classList.toggle('on', !!flOpt[k])); }
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (loadLeaflet.p) return loadLeaflet.p;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  document.head.appendChild(css);
  return (loadLeaflet.p = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.onload = ok; s.onerror = () => { loadLeaflet.p = null; no(); }; document.head.appendChild(s);
  }));
}
function setBase() {
  if (!flMap) return;
  if (flBase) flMap.removeLayer(flBase);
  const [url, attr] = LAYERS[flOpt.layer] || LAYERS.dark;
  flBase = L.tileLayer(url, { maxZoom: 18, subdomains: 'abcd', attribution: attr }).addTo(flMap);
  flBase.bringToBack();
  $('flMap').classList.toggle('lightmap', flOpt.layer === 'light');
}
async function setWeather() {
  if (!flMap) return;
  if (flWx) { flMap.removeLayer(flWx); flWx = null; }
  if (!flOpt.wx) { $('flWxTime').textContent = ''; return; }
  try {
    const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' })).json();
    const f = j.radar.past[j.radar.past.length - 1];
    if (!flOpt.wx) return;
    flWx = L.tileLayer(`${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { opacity: 0.6, maxNativeZoom: 7, maxZoom: 18, attribution: 'Radar © RainViewer', zIndex: 5 }).addTo(flMap);
    $('flWxTime').textContent = 'RAIN RADAR ' + new Date(f.time * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  } catch { $('flWxTime').textContent = 'RAIN RADAR UNAVAILABLE'; }
}
async function initMap() {
  if (flMap) { flMap.invalidateSize(); return; }
  try { await loadLeaflet(); } catch { $('flMap').innerHTML = '<p class="lbl" style="padding:12px">Map could not load. The list below still works.</p>'; return; }
  flMap = L.map('flMap', { zoomControl: false, attributionControl: true }).setView([place.lat, place.lon], flZoom());
  setBase();
  L.control.zoom({ position: 'topright' }).addTo(flMap);
  flRouteLayer = L.layerGroup().addTo(flMap);
  flTrailLayer = L.layerGroup().addTo(flMap);
  flLayer = L.layerGroup().addTo(flMap);
  L.circleMarker([place.lat, place.lon], { radius: 6, color: '#000', weight: 2, fillColor: '#ff9900', fillOpacity: 1 }).addTo(flMap).bindTooltip('YOU');
  flMap.on('click', () => selectFlight(null));
  flMap.on('dragstart', () => { if (flOpt.follow && flSel) { flOpt.follow = false; saveOpt(); } });
  setWeather();
  renderFlights();
}
function altColor(a) {
  if (sosOf(a)) return '#ff3333';
  if (a.alt_baro === 'ground') return '#8c8c99';
  if (isMil(a)) return '#66ff99';
  const h = a.alt_baro || 0;
  return h < 2000 ? '#ff7a45' : h < 5000 ? '#ff9966' : h < 10000 ? '#ffcc99' : h < 20000 ? '#ffe066' : h < 30000 ? '#cc99cc' : h < 38000 ? '#99ccff' : '#9999ff';
}
const PLANE = 'M12 1.5c.9 0 1.5.9 1.5 2v6l8 4.8v2.2l-8-2.4v4.6l2.4 1.8v1.8L12 21.3l-3.9 1V20.5l2.4-1.8v-4.6l-8 2.4v-2.2l8-4.8v-6c0-1.1.6-2 1.5-2z';
const HELI = 'M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-2 2.8V21h2v1.5H9V21h2v-6.2A3 3 0 0 1 9 12V7a3 3 0 0 1 3-3zM2 6.5h20v1.4H2z';
const planeSvg = (a, sel) => {
  const s = sel ? 30 : 22, rot = isHeli(a) ? 0 : (a.track ?? a.true_heading ?? 0);
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" style="transform:rotate(${rot}deg)"><path fill="${altColor(a)}" stroke="${sel ? '#fff' : '#000'}" stroke-width="${sel ? 1.4 : 1}" d="${isHeli(a) ? HELI : PLANE}"/></svg>`;
};
function matchesText(a) {
  if (!flText) return true;
  const q = flText;
  return [callsign(a), a.r, a.t, a.hex, a.desc, a.ownOp, a.squawk].some((v) => v && String(v).toUpperCase().includes(q));
}
function passes(a, f) {
  return (f === 'all'
    || (f === 'air' && a.alt_baro !== 'ground')
    || (f === 'low' && a.alt_baro !== 'ground' && a.alt_baro < 10000)
    || (f === 'mil' && isMil(a))
    || (f === 'heli' && isHeli(a))
    || (f === 'priv' && isPriv(a))
    || (f === 'sos' && sosOf(a))) && matchesText(a);
}
const visible = () => flData.filter((a) => passes(a, flFilter));
function recordTrails(now) {
  for (const a of flData) {
    let t = flTrails.get(a.hex);
    if (!t) flTrails.set(a.hex, (t = []));
    const last = t[t.length - 1];
    if (!last || last[0] !== a.lat || last[1] !== a.lon) t.push([a.lat, a.lon, a.alt_baro, now]);
    if (t.length > 400) t.shift();
  }
  for (const [hex, t] of flTrails) if (now - t[t.length - 1][3] > 5 * 60000) flTrails.delete(hex);
}
async function loadFlights() {
  if (flBusy) return; flBusy = true;
  try {
    const r = await feedFetch((f) => f.point(place.lat.toFixed(4), place.lon.toFixed(4), flRange));
    flFeed = r.feed; flAt = Date.now();
    const keep = flSel && flData.find((x) => x.hex === flSel && x.searched);
    flData = r.ac.filter((a) => a.lat != null && a.lon != null).map((a) => ({ ...a, km: haversine(place.lat, place.lon, a.lat, a.lon) })).sort((x, y) => x.km - y.km);
    if (keep && !flData.some((x) => x.hex === keep.hex)) refreshSearched(keep);
    recordTrails(flAt);
    renderFlights();
  } catch (e) {
    $('flStatus').textContent = e.message === 'limit' ? 'FREE LIMIT REACHED ON BOTH SERVICES · TRYING AGAIN HOURLY' : 'NO FEED REACHABLE · RETRYING';
  } finally { flBusy = false; }
}
async function refreshSearched(old) { // keep a far-away searched aircraft updating too
  try {
    const r = await feedFetch((f) => f.find('hex', old.hex));
    const a = r.ac.find((x) => x.lat != null);
    if (a) { a.km = haversine(place.lat, place.lon, a.lat, a.lon); a.searched = true; flData.push(a); recordTrails(Date.now()); renderFlights(); }
  } catch {}
}
function drawTrails() {
  if (!flTrailLayer) return;
  flTrailLayer.clearLayers();
  const shown = new Set(visible().map((a) => a.hex));
  for (const [hex, t] of flTrails) {
    const sel = hex === flSel;
    if (t.length < 2 || (sel && flRouteFor === hex) || (!sel && !(flOpt.trails && shown.has(hex)))) continue;
    if (sel) {
      for (let i = 1; i < t.length; i++) {
        L.polyline([t[i - 1], t[i]], { color: altColor({ alt_baro: t[i][2] }), weight: 4, opacity: 0.95, interactive: false }).addTo(flTrailLayer);
      }
    } else L.polyline(t.map((p) => [p[0], p[1]]), { color: '#99ccff', weight: 1.5, opacity: 0.45, interactive: false }).addTo(flTrailLayer);
  }
}
function renderStats() {
  const air = flData.filter((a) => a.alt_baro !== 'ground' && a.alt_baro != null);
  const hi = air.reduce((m, a) => (!m || a.alt_baro > m.alt_baro ? a : m), null);
  const fast = air.reduce((m, a) => (!m || (a.gs || 0) > (m.gs || 0) ? a : m), null);
  const near = air[0];
  const st = (k, a, v) => `<button data-hex="${a ? esc(a.hex) : ''}"><small>${k}</small><b>${a ? v : '–'}</b><span>${a ? esc(label(a)) : ''}</span></button>`;
  $('flStats').innerHTML = st('IN RANGE', null) .replace('<b>–</b>', `<b>${flData.length}</b>`).replace('<span></span>', `<span>${flData.filter(isMil).length} MIL</span>`) +
    st('HIGHEST', hi, hi && fl(hi)) + st('FASTEST', fast, fast && Math.round(fast.gs) + ' KT') + st('CLOSEST', near, near && near.km.toFixed(1) + ' KM');
  // overhead finder: which airborne aircraft is highest in your sky right now
  const sky = air.map((a) => ({ a, el: elevation(a) })).filter((x) => x.el != null && x.el > 3).sort((x, y) => y.el - x.el)[0];
  if (sky) {
    const a = sky.a, b = bearing(place.lat, place.lon, a.lat, a.lon);
    $('flOver').innerHTML = `<button data-hex="${esc(a.hex)}"><small>LOOK UP NOW</small><b>${esc(label(a))} · ${esc(a.t || '')}</b>` +
      `<span>${Math.round(sky.el)}° ABOVE THE HORIZON · TOWARDS ${compass(b)} (${Math.round(b)}°) · ${a.km.toFixed(1)} KM · ${ftAlt(a.alt_baro)}</span></button>`;
  } else $('flOver').innerHTML = '<div class="lbl">Nothing high in your sky right now.</div>';
}
function renderFlights() {
  $('flFilters').innerHTML = FL_FILTERS.map(([f, lbl]) => {
    const n = flData.filter((a) => passes(a, f)).length;
    if (n === 0 && f !== 'all' && f !== flFilter && (f === 'heli' || f === 'priv' || f === 'sos')) return '';
    return `<button data-f="${f}" class="${f === flFilter ? 'on' : ''}${f === 'sos' && n ? ' hot' : ''}">${lbl} <small>${n}</small></button>`;
  }).join('');
  if (flAt) $('flStatus').textContent = `${flData.length} AIRCRAFT WITHIN ${Math.round(flRange * 1.852)} KM · ${flFeed.toUpperCase()}${flFeed === 'OpenSky' ? ' (BACKUP)' : ''} · ${new Date(flAt).toLocaleTimeString('en-GB')}`;
  const sos = flData.filter(sosOf);
  $('flAlert').hidden = !sos.length;
  if (sos.length) $('flAlert').innerHTML = sos.map((a) => `<button data-hex="${esc(a.hex)}"><b>SQUAWK ${esc(a.squawk || '')} · ${esc(sosOf(a))}</b><span>${esc(label(a))} · ${esc(a.t || '')} · ${ftAlt(a.alt_baro)} · ${a.km.toFixed(0)} KM</span></button>`).join('');
  renderStats();
  const list = visible();
  renderToggles();
  $('flLayer').value = flOpt.layer;
  if (flMap) {
    const keep = new Set(list.map((a) => a.hex)); if (flSel) keep.add(flSel);
    for (const [hex, m] of flMarkers) if (!keep.has(hex)) { flLayer.removeLayer(m); flMarkers.delete(hex); }
    for (const a of flData) {
      if (!keep.has(a.hex)) continue;
      const sel = flSel === a.hex, s = sel ? 30 : 22;
      const tag = flOpt.labels || sel ? `<span class="fl-tag" style="--c:${altColor(a)}">${esc(label(a))}<i>${fl(a)}${a.gs ? ' · ' + Math.round(a.gs) : ''}</i></span>` : '';
      const icon = L.divIcon({ className: 'fl-ic' + (sel ? ' sel' : ''), html: planeSvg(a, sel) + tag, iconSize: [s, s], iconAnchor: [s / 2, s / 2] });
      let m = flMarkers.get(a.hex);
      if (!m) { m = L.marker([a.lat, a.lon], { icon }).on('click', (e) => { L.DomEvent.stop(e); selectFlight(a.hex); }); flLayer.addLayer(m); flMarkers.set(a.hex, m); }
      else { m.setLatLng([a.lat, a.lon]); m.setIcon(icon); }
      m.setZIndexOffset(sel ? 1000 : sosOf(a) ? 500 : 0);
    }
    if (flSel) drawRoute(false); else if (flRouteFor) { flRouteLayer.clearLayers(); flRouteFor = ''; }
    drawTrails();
    const s = flSel && flData.find((x) => x.hex === flSel);
    if (s && flOpt.follow) flMap.panTo([s.lat, s.lon], { animate: true });
  }
  $('flList').innerHTML = list.length ? list.slice(0, 80).map((a) => {
    const cs = callsign(a);
    return `<li class="${flSel === a.hex ? 'sel' : ''}${isMil(a) ? ' mil' : ''}${sosOf(a) ? ' sos' : ''}" data-hex="${esc(a.hex)}">` +
      `<span class="fc" style="--c:${altColor(a)}">${esc(label(a))}</span>` +
      `<span class="fd">${esc(a.t || '?')}${a.r && cs ? ' · ' + esc(a.r) : ''}${isMil(a) ? ' · MIL' : ''}${isPriv(a) ? ' · 🔒' : ''}<small>${ftAlt(a.alt_baro)} · ${a.gs != null ? Math.round(a.gs) + ' KT' : '–'}${a.baro_rate > 300 ? ' ▲' : a.baro_rate < -300 ? ' ▼' : ''}</small></span>` +
      `<span class="fk">${a.km.toFixed(a.km < 10 ? 1 : 0)}<small>KM ${compass(bearing(place.lat, place.lon, a.lat, a.lon))}</small></span></li>`;
  }).join('') : `<li class="lbl">${flAt ? 'Nothing matches right now.' : 'SCANNING…'}</li>`;
  if (flSel) renderDetail();
}
function selectFlight(hex) {
  flSel = hex && hex !== flSel ? hex : null;
  const a = flData.find((x) => x.hex === flSel);
  $('flDetail').hidden = !a;
  if (a) {
    renderDetail(true);
    drawRoute(true);
    $('flDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  renderFlights();
}
const routeCache = new Map(), photoCache = new Map();
async function routeOf(a) {
  const cs = callsign(a); if (!cs) return null;
  if (routeCache.has(cs)) return routeCache.get(cs);
  routeCache.set(cs, null);
  try {
    const r = await fetch('https://api.adsb.lol/api/0/routeset', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planes: [{ callsign: cs, lat: a.lat, lng: a.lon }] }) });
    const j = (await r.json())[0];
    const ap = j && j._airports;
    const v = ap && ap.length >= 2 ? { legs: ap.map((x) => ({ code: x.iata || x.icao, city: x.location || x.name || '', lat: x.lat, lon: x.lon })), plausible: j.plausible !== false } : null;
    routeCache.set(cs, v); return v;
  } catch { return null; }
}
async function photoOf(hex) {
  if (photoCache.has(hex)) return photoCache.get(hex);
  photoCache.set(hex, null);
  try {
    const j = await (await fetch('https://api.planespotters.net/pub/photos/hex/' + hex)).json();
    const p = j.photos && j.photos[0]; photoCache.set(hex, p || null); return p;
  } catch { return null; }
}
function routeHtml(a, v) {
  if (!v) return callsign(a) ? 'ROUTE UNKNOWN' : 'NO CALLSIGN';
  const o = v.legs[0], d = v.legs[v.legs.length - 1];
  let prog = '';
  if (o.lat != null && d.lat != null) { // progress along the route, like the premium flight bar
    const done = haversine(o.lat, o.lon, a.lat, a.lon), left = haversine(a.lat, a.lon, d.lat, d.lon);
    const pct = Math.max(0, Math.min(100, (done / (done + left)) * 100));
    const eta = a.gs > 60 && a.alt_baro !== 'ground' ? new Date(Date.now() + (left / (a.gs * 1.852)) * 3600000) : null;
    prog = `<div class="fl-prog"><i style="width:${pct.toFixed(0)}%"></i><b style="left:${pct.toFixed(0)}%">✈</b></div>` +
      `<div class="fl-progt"><span>${Math.round(done)} KM FLOWN</span><span>${Math.round(left)} KM TO GO${eta ? ' · ETA ~' + eta.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}</span></div>`;
  }
  return `<div class="fl-legs"><div><b>${esc(o.code)}</b><small>${esc(o.city)}</small></div><span>→</span><div><b>${esc(d.code)}</b><small>${esc(d.city)}</small></div></div>${prog}${v.plausible ? '' : '<small class="fine">Route guessed from callsign; may not match today.</small>'}`;
}
function renderDetail(fresh) {
  const a = flData.find((x) => x.hex === flSel); if (!a) { $('flDetail').hidden = true; return; }
  const cs = callsign(a), hex = a.hex.replace('~', '');
  const row = (k, v) => (v == null || v === '' ? '' : `<div><small>${k}</small><b>${v}</b></div>`);
  const n = (v, d = 0) => (v == null ? null : Number(v).toFixed(d));
  const b = bearing(place.lat, place.lon, a.lat, a.lon), el = elevation(a);
  const modes = (a.nav_modes || []).map((m) => AP_MODES[m] || m.toUpperCase()).join(' · ');
  const wind = a.wd != null && a.ws != null ? `${Math.round(a.wd)}° / ${Math.round(a.ws)} KT` : null;
  const sec = (t, body) => (body.replace(/<div><small>/g, '').length ? `<h3 class="fl-h">${t}</h3><div class="kv kv3 fl-grid">${body}</div>` : '');
  const old = $('flRoute') && $('flRoute').innerHTML, oldPhoto = $('flPhoto') && $('flPhoto').innerHTML;
  $('flDetail').innerHTML =
    `<div class="fl-head"><div><div class="fl-cs">${esc(label(a))}</div><div class="fl-sub">${esc(a.desc || a.t || 'Unknown type')}${a.ownOp ? ' · ' + esc(a.ownOp) : ''}${a.year ? ' · BUILT ' + esc(a.year) : ''}</div>` +
    `<div class="fl-badges">${isMil(a) ? '<i class="b-mil">MILITARY</i>' : ''}${a.dbFlags & 4 ? '<i class="b-priv">PRIVACY ADDRESS</i>' : ''}${a.dbFlags & 8 ? '<i class="b-priv">FAA BLOCKED (LADD)</i>' : ''}${a.dbFlags & 2 ? '<i class="b-int">INTERESTING</i>' : ''}${sosOf(a) ? `<i class="b-sos">${esc(sosOf(a))}</i>` : ''}</div></div>` +
    `<button class="pill-btn c-red" id="flClose">✕</button></div>` +
    `<div class="fl-route" id="flRoute">${!fresh && old ? old : cs && routeCache.has(cs) ? routeHtml(a, routeCache.get(cs)) : cs ? 'ROUTE…' : 'NO CALLSIGN'}</div>` +
    `<div class="fl-maprow"><button class="pill-btn c-orange" id="flShowMap" type="button">🗺 SHOW FLIGHT ON MAP</button><small id="flPathNote">${flPathNote}</small></div>` +
    `<div class="fl-photo" id="flPhoto">${!fresh && oldPhoto ? oldPhoto : ''}</div>` +
    sec('FLIGHT', row('ALTITUDE', ftAlt(a.alt_baro)) + row('GPS ALTITUDE', a.alt_geom != null ? ftAlt(a.alt_geom) : null) + row('VERTICAL', a.baro_rate != null ? (a.baro_rate > 0 ? '+' : '') + a.baro_rate + ' FT/MIN' : null) +
      row('GROUND SPEED', a.gs != null ? Math.round(a.gs) + ' KT · ' + Math.round(a.gs * 1.852) + ' KM/H' : null) + row('TRACK', a.track != null ? Math.round(a.track) + '° ' + compass(a.track) : null) + row('HEADING', a.true_heading != null ? Math.round(a.true_heading) + '°' : a.mag_heading != null ? Math.round(a.mag_heading) + '° MAG' : null)) +
    sec('AIR DATA', row('INDICATED', a.ias != null ? a.ias + ' KT' : null) + row('TRUE AIRSPEED', a.tas != null ? a.tas + ' KT' : null) + row('MACH', n(a.mach, 3)) +
      row('WIND', wind) + row('OUTSIDE AIR', a.oat != null ? Math.round(a.oat) + ' °C' : null) + row('TOTAL AIR', a.tat != null ? Math.round(a.tat) + ' °C' : null)) +
    sec('AUTOPILOT', row('SELECTED ALT', a.nav_altitude_mcp != null ? ftAlt(a.nav_altitude_mcp) : null) + row('FMS ALT', a.nav_altitude_fms != null ? ftAlt(a.nav_altitude_fms) : null) + row('SELECTED HDG', a.nav_heading != null ? Math.round(a.nav_heading) + '°' : null) +
      row('QNH', a.nav_qnh != null ? n(a.nav_qnh, 1) + ' HPA' : null) + row('MODES', modes || null)) +
    sec('FROM YOU', row('DISTANCE', a.km.toFixed(1) + ' KM') + row('DIRECTION', Math.round(b) + '° ' + compass(b)) + row('ELEVATION', el != null ? Math.round(el) + '°' : null)) +
    sec('TRANSPONDER', row('REGISTRATION', esc(a.r || '–')) + row('ICAO HEX', esc(hex.toUpperCase())) + row('SQUAWK', esc(a.squawk || '–')) +
      row('SOURCE', esc((a.type || '').replace(/_/g, ' ').toUpperCase() || null)) + row('CATEGORY', esc(a.category || null)) + row('SIGNAL', a.rssi != null ? n(a.rssi, 1) + ' DBFS' : null) +
      row('ADS-B VERSION', a.version != null ? 'V' + a.version : null) + row('SEEN', a.seen != null ? n(a.seen) + ' S AGO' : null) + row('MESSAGES', a.messages != null ? a.messages.toLocaleString('en-GB') : null)) +
    `<div class="fl-links"><a class="pill-btn c-blue" href="https://globe.adsb.lol/?icao=${esc(hex)}" target="_blank" rel="noopener">FULL HISTORY ↗</a>` +
    `<a class="pill-btn c-lilac" href="https://globe.adsbexchange.com/?icao=${esc(hex)}" target="_blank" rel="noopener">ADSB EXCHANGE ↗</a>` +
    (cs ? `<a class="pill-btn c-peach" href="https://www.flightradar24.com/${esc(cs)}" target="_blank" rel="noopener">FR24 ↗</a>` : '') +
    (a.r ? `<a class="pill-btn c-gold" href="https://www.planespotters.net/search?q=${encodeURIComponent(a.r)}" target="_blank" rel="noopener">AIRCRAFT HISTORY ↗</a>` : '') + `</div>`;
  $('flClose').onclick = () => selectFlight(null);
  $('flShowMap').onclick = showFlightMap;
  if (!fresh) return;
  photoOf(hex).then((p) => {
    if (!p || flSel !== a.hex || !$('flPhoto')) return;
    const src = (p.thumbnail_large || p.thumbnail || {}).src;
    if (src) $('flPhoto').innerHTML = `<a href="${esc(p.link)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt=""><small>© ${esc(p.photographer)} · planespotters.net</small></a>`;
  });
  if (cs) routeOf(a).then((v) => { if (flSel === a.hex && $('flRoute')) $('flRoute').innerHTML = routeHtml(a, v); });
}
async function searchFlight(q) {
  q = q.trim().toUpperCase().replace(/\s+/g, ''); if (!q) return;
  const kind = /^~?[0-9A-F]{6}$/.test(q) ? 'hex' : /-/.test(q) ? 'reg' : 'callsign';
  $('flStatus').textContent = 'SEARCHING ' + q + '…';
  try {
    let r = await feedFetch((f) => f.find(kind, kind === 'hex' ? q.toLowerCase() : q));
    if (!r.ac.length && kind === 'callsign') r = await feedFetch((f) => f.find('reg', q));
    if (!r.ac.length && kind === 'callsign' && /^[A-Z]{2}\d/.test(q)) $('flStatus').textContent = 'TIP: USE THE ICAO CALLSIGN, e.g. OS123 → AUA123';
    const a = r.ac.find((x) => x.lat != null);
    if (!a) { if (!/^TIP/.test($('flStatus').textContent)) $('flStatus').textContent = q + ' IS NOT TRANSMITTING RIGHT NOW'; return; }
    a.km = haversine(place.lat, place.lon, a.lat, a.lon); a.searched = true;
    flData = flData.filter((x) => x.hex !== a.hex); flData.push(a); recordTrails(Date.now());
    flSel = null; flText = ''; $('flText').value = ''; if (flFilter !== 'all') { flFilter = 'all'; store.set('flFilter', 'all'); }
    selectFlight(a.hex);
    $('flStatus').textContent = `FOUND ${q} · ${a.km.toFixed(0)} KM AWAY`;
  } catch { $('flStatus').textContent = 'SEARCH FAILED · NO FEED REACHABLE'; }
}
function saveOpt() { store.set('flOpt', flOpt); }
function startFlights() {
  initMap();
  if (Date.now() - flAt > 12000) loadFlights(); else renderFlights();
  if (!flTimer) flTimer = setInterval(() => { if (!document.hidden) loadFlights(); }, 15000);
}
function stopFlights() { clearInterval(flTimer); flTimer = null; }
$('flFilters').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  flFilter = b.dataset.f; store.set('flFilter', flFilter); renderFlights();
});
const pick = (e) => { const t = e.target.closest('[data-hex]'); if (t && t.dataset.hex) selectFlight(t.dataset.hex); };
['flList', 'flAlert', 'flStats', 'flOver'].forEach((id) => $(id).addEventListener('click', pick));
$('flRange').value = String(flRange);
$('flRange').addEventListener('change', (e) => { flRange = +e.target.value; store.set('flRange', flRange); if (flMap) flMap.setZoom(flZoom()); flAt = 0; loadFlights(); });
$('flSearch').addEventListener('submit', (e) => { e.preventDefault(); searchFlight($('flQ').value); $('flQ').blur(); });
$('flText').addEventListener('input', (e) => { flText = e.target.value.trim().toUpperCase(); renderFlights(); });
$('flMe').addEventListener('click', () => { if (flMap) flMap.setView([place.lat, place.lon], flZoom()); flAt = 0; loadFlights(); });
$('flLayer').addEventListener('change', (e) => { flOpt.layer = e.target.value; saveOpt(); setBase(); });
$('flToggles').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const k = b.dataset.k; flOpt[k] = !flOpt[k]; saveOpt();
  if (k === 'wx') setWeather();
  renderFlights();
});
$('flFull').addEventListener('click', () => {
  const full = document.body.classList.toggle('fl-fullscreen');
  $('flFull').textContent = full ? '✕' : '⛶';
  setTimeout(() => flMap && flMap.invalidateSize(), 50);
});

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
  $('altSrc').textContent = gpsAlt != null ? 'LIVE GPS' : ground != null ? 'MAP TERRAIN' : '–';
  $('altAcc').textContent = gpsAlt != null ? (gpsAcc ? '± ' + Math.round(gpsAcc) + ' M' : 'GPS') : ground != null ? '± ~10 M' : '–';
  $('altGround').textContent = ground != null ? Math.round(ground) + ' M' : '–';
  $('altPres').textContent = surf ? Math.round(surf) + ' HPA' : '–';
  const p = surf || (alt != null ? 1013.25 * Math.pow(1 - alt / 44330, 5.255) : null);
  $('altBoil').textContent = p ? (100 - (1013.25 - p) * 0.0277).toFixed(1) + ' °C' : '–';
  if (alt != null) { const d = Math.round(alt - STEFFL_TOP); $('altSteffl').textContent = d < 0 ? `${-d} M BELOW TIP` : `${d} M ABOVE TIP`; }
  $('altBtn').style.display = altWatch != null ? 'none' : 'block';
}
function startAlt() {
  if (!navigator.geolocation || altWatch != null) return;
  altWatch = navigator.geolocation.watchPosition((pos) => {
    if (pos.coords.altitude != null) { gpsAlt = pos.coords.altitude; gpsAcc = pos.coords.altitudeAccuracy; }
    store.set('geo', true); renderAlt();
  }, () => { if (altWatch != null) navigator.geolocation.clearWatch(altWatch); altWatch = null; renderAlt(); $('altSrc').textContent = 'LOCATION OFF'; },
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
    const left = o.i === 0 ? 'TODAY' : o.i === 1 ? 'TOMORROW' : `IN ${o.i} DAYS`;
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
const clockEls = ZONES.map((z, i) => $('c' + i).querySelector('.t'));
function frame() {
  if (!document.hidden) {
    const n = Date.now();
    if ($('view-time').classList.contains('active')) {
      paintClock($('heroTime'), n + heroOffMs);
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

/* ---------------- Wien: tram 31 Carabelligasse ⇄ Floridsdorf + closest tram stop ---------------- */
const TR_API = 'https://oebb.macistry.com/api', CARABELLIGASSE = '921030', FL_MARKT = '921019', FLORIDSDORF = '1192101', PRATERSTERN = '1290201';
const TRAM_ONLY = 'tram=true&bus=false&subway=false&suburban=false&regional=false&national=false&nationalExpress=false&interregional=false&ferry=false&onCall=false';
let trTimer = null, trTick = null, trData = null, near = null, nearPos = null;
async function getJSON(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const depsOf = (x) => (Array.isArray(x) ? x : x.departures || []);
const lineLabel = (name) => (name || '').replace(/\s*\(.*\)/, '').replace(/^(Tram|Bus|U-Bahn|Straßenbahn)\s*/i, '').replace(/\s+/g, '');
const stopName = (n) => (n || '').replace(/^Wien\s+/, '');
const journeys = (from, to) => getJSON(`${TR_API}/journeys?from=${from}&to=${to}&results=6&${TRAM_ONLY}&remarks=false&stopovers=false`)
  .then((j) => (j.journeys || []).filter((x) => x.legs.length === 1 && /31/.test(x.legs[0].line && x.legs[0].line.name || '')).map((x) => x.legs[0]));
async function loadTransit() {
  $('trStatus').textContent = trData ? 'LIVE · REFRESHING…' : 'CONNECTING…';
  try {
    const [to, back] = await Promise.all([journeys(CARABELLIGASSE, FL_MARKT), journeys(FL_MARKT, CARABELLIGASSE)]);
    const city = await getJSON(`${TR_API}/stops/${FLORIDSDORF}/departures?duration=90&results=15&direction=${PRATERSTERN}&tram=false&bus=false&subway=false`).catch(() => null);
    trData = { to, back, s: city ? depsOf(city).filter((d) => d.line && ['suburban', 'regional'].includes(d.line.product)) : (trData && trData.s) || [], at: new Date() };
    renderTransit();
  } catch {
    $('trStatus').textContent = trData ? 'OFFLINE · SHOWING LAST DATA' : 'NO CONNECTION · USE WIENMOBIL';
    if (!trData) ['depTo', 'depBack', 'depS'].forEach((id) => ($(id).innerHTML = '<li class="lbl">Live data unavailable right now.</li>'));
  }
  if (near) loadNearDeps();
}
function minsLabel(when) { const m = Math.round((when - Date.now()) / 60000); return m <= 0 ? 'NOW' : m + '′'; }
function legRow(l) {
  const dep = new Date(l.departure || l.plannedDeparture), arr = new Date(l.arrival || l.plannedArrival);
  const delay = l.departureDelay ? Math.round(l.departureDelay / 60) : 0, cx = l.cancelled === true;
  const meta = `${hm(new Date(l.plannedDeparture || l.departure))}${delay > 0 ? ` <em>+${delay}</em>` : ''} → ARR ${hm(arr)}`;
  return `<li class="${cx ? 'cx' : ''}"><span class="dl">31</span>` +
    `<span class="dd">${esc(stopName(l.direction) || 'Tram 31')}<small>${cx ? 'CANCELLED' : meta}</small></span>` +
    `<span class="dc">${cx ? '✕' : minsLabel(dep)}</span></li>`;
}
function depRow(d, showPlatform) {
  const when = new Date(d.when || d.plannedWhen), delay = d.delay ? Math.round(d.delay / 60) : 0, cx = d.cancelled === true;
  const meta = `${hm(new Date(d.plannedWhen || d.when))}${delay > 0 ? ` <em>+${delay}</em>` : ''}${showPlatform && d.platform ? ` · PL. ${esc(d.platform)}` : ''}`;
  return `<li class="${cx ? 'cx' : ''}"><span class="dl">${esc(lineLabel(d.line.name))}</span>` +
    `<span class="dd">${esc(stopName(d.direction))}<small>${cx ? 'CANCELLED' : meta}</small></span>` +
    `<span class="dc">${cx ? '✕' : minsLabel(when)}</span></li>`;
}
function renderTransit() {
  const fresh = (t) => new Date(t) > Date.now() - 30000;
  if (trData) {
    const to = trData.to.filter((l) => fresh(l.departure || l.plannedDeparture)).slice(0, 4);
    const back = trData.back.filter((l) => fresh(l.departure || l.plannedDeparture)).slice(0, 4);
    $('depTo').innerHTML = to.length ? to.map(legRow).join('') : '<li class="lbl">No tram 31 in the next hour.</li>';
    $('depBack').innerHTML = back.length ? back.map(legRow).join('') : '<li class="lbl">No tram 31 in the next hour.</li>';
    const sb = trData.s.filter((d) => fresh(d.when || d.plannedWhen)).slice(0, 5);
    $('depS').innerHTML = sb.length ? sb.map((d) => depRow(d, true)).join('') : '<li class="lbl">No trains in the next 90 minutes.</li>';
    $('trStatus').textContent = 'LIVE · UPDATED ' + trData.at.toLocaleTimeString('en-GB', { hour12: false });
  }
  renderNear();
}
/* closest train / U-Bahn / tram / bus stop to the phone's position, each with live departures */
const ALL_PRODUCTS = ['suburban', 'regional', 'national', 'nationalExpress', 'interregional', 'subway', 'tram', 'bus', 'ferry', 'onCall'];
const MODES = [
  { key: 'train', label: 'S-BAHN · TRAIN', c: 'c-purple', products: ['suburban', 'regional', 'national', 'nationalExpress', 'interregional'] },
  { key: 'subway', label: 'U-BAHN', c: 'c-orange', products: ['subway'] },
  { key: 'tram', label: 'TRAM', c: 'c-red', products: ['tram'] },
  { key: 'bus', label: 'BUS', c: 'c-blue', products: ['bus'] },
];
const onlyProducts = (list) => ALL_PRODUCTS.map((p) => `${p}=${list.includes(p)}`).join('&');
const cleanStop = (n) => stopName(n).replace(/\s*\((Straßenbahn|U\d+)\)/, '');
function findNear() {
  if (!navigator.geolocation) { $('nearStatus').textContent = 'Location not available on this device.'; return; }
  $('nearStatus').textContent = 'Finding your location…';
  navigator.geolocation.getCurrentPosition(async (pos) => {
    nearPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    try {
      const list = await getJSON(`${TR_API}/locations/nearby?latitude=${nearPos.lat.toFixed(5)}&longitude=${nearPos.lon.toFixed(5)}&results=250&distance=5000&linesOfStops=false`);
      const stops = (list || []).filter((s) => s.products).sort((a, b) => a.distance - b.distance);
      const groups = MODES.map((m) => ({ ...m, stop: stops.find((s) => m.products.some((p) => s.products[p])) })).filter((g) => g.stop);
      if (!groups.length) { near = null; $('nearStatus').textContent = 'No stops within 5 km.'; $('nearList').innerHTML = ''; return; }
      near = { groups };
      const first = groups.find((g) => g.key === 'train') || groups[0], loc = first.stop.location || {};
      if (loc.latitude) $('nenajBtn').href = `https://maps.nenaj.at/wien#map=15.5/${loc.latitude}/${loc.longitude}/0/0&show=ubahn,fernbahnhof`;
      $('nearStatus').textContent = 'CLOSEST STOP OF EACH KIND · LIVE';
      renderNear(); loadNearDeps();
    } catch { $('nearStatus').textContent = 'Could not load nearby stops right now.'; }
  }, () => {
    $('nearStatus').textContent = 'Location is off. Allow it in Settings → Privacy → Location Services → Safari Websites, then tap FIND AGAIN.';
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
}
function renderNear() {
  if (!near) return;
  const fresh = (d) => new Date(d.when || d.plannedWhen) > Date.now() - 30000;
  $('nearList').innerHTML = near.groups.map((g) => {
    const s = g.stop, loc = s.location || {}, walk = Math.max(1, Math.round(s.distance / 80));
    const maps = `https://maps.apple.com/?daddr=${loc.latitude},${loc.longitude}&dirflg=w`;
    const deps = g.deps ? g.deps.filter(fresh).slice(0, 4) : null;
    const dist = s.distance >= 1000 ? (s.distance / 1000).toFixed(1) + ' KM' : s.distance + ' M';
    return `<div class="panel ${g.c} transit"><h3>${g.label}</h3>` +
      `<div class="near"><div class="near-name">${esc(cleanStop(s.name))}</div>` +
      `<div class="near-meta">${dist} · ~${walk} MIN WALK · <a href="${maps}" target="_blank" rel="noopener">DIRECTIONS ↗</a></div></div>` +
      `<ul class="deps">${deps === null ? '<li class="lbl">Loading…</li>' : g.err ? '<li class="lbl">Departures unavailable right now.</li>'
        : deps.length ? deps.map((d) => depRow(d, g.key === 'train' || g.key === 'subway')).join('') : '<li class="lbl">Nothing in the next hour.</li>'}</ul></div>`;
  }).join('');
}
async function loadNearDeps() {
  if (!near) return;
  await Promise.all(near.groups.map(async (g) => {
    try {
      const r = await getJSON(`${TR_API}/stops/${g.stop.id}/departures?duration=60&results=20&${onlyProducts(g.products)}`);
      g.deps = depsOf(r).filter((d) => d.line && g.products.includes(d.line.product)); g.err = false;
    } catch { g.err = !g.deps; }
  }));
  renderNear();
}
$('nearBtn').onclick = findNear;
function startTransit() {
  if (trTimer) return;
  loadTransit();
  if (!near) findNear();
  trTimer = setInterval(loadTransit, 30000);
  trTick = setInterval(renderTransit, 10000);
}
function stopTransit() { clearInterval(trTimer); clearInterval(trTick); trTimer = trTick = null; }


/* ---------------- digital cards ---------------- */
$('cardSwitch').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $('cardSwitch').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  $('cardFrame').src = b.dataset.card; $('cardOpen').href = b.dataset.card;
});

/* ---------------- boot ---------------- */
const startTab = (location.hash.slice(1) || store.get('tab', 'time')).replace(/^trek$/, 'flights');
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
window.addEventListener('resize', placeKaaba);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopAlt(); stopTransit(); return; }
  if ($('view-wien').classList.contains('active')) startTransit();
  tickClocks(); loadWeather(); renderOccasions();
  if (store.get('geo', false)) startAlt();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
