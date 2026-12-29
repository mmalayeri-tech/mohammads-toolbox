/* BOOKS tab: library, import and the audiobook player */
import { allBooks, addBook, getFiles, removeBook, load, save } from './store.js';
import { openBook, extOf, BOOK_EXT, textOf, thumb } from './formats.js';
import { readTags } from './audio-tags.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MIME = { mp3: 'audio/mpeg', m4b: 'audio/mp4', m4a: 'audio/mp4', m4r: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg' };
const LOCKED = ['aax', 'aaxc', 'aa', 'm4p', 'acsm', 'kfx'];
const plainName = (n) => n.replace(/\.fb2\.zip$|\.[^.]+$/i, '').replace(/_/g, ' ').trim();
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, '0'); return (h ? h + ':' : '') + m + ':' + String(s % 60).padStart(2, '0'); };
const mb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(0.1, n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB');
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
let books = [];

/* ---- library ---- */
async function render() {
  try { books = (await allBooks()).sort((a, b) => (load('pos', b.id, {}).at || b.added) - (load('pos', a.id, {}).at || a.added)); }
  catch { $('bkStatus').textContent = 'This browser does not allow saving books (private mode?).'; return; }
  $('bkList').innerHTML = books.length ? books.map((b) => {
    const p = load('pos', b.id, {}), audio = b.kind === 'audio';
    return `<div class="panel ${audio ? 'c-lilac' : 'c-blue'} bk"><button type="button" class="bk-open" data-open="${b.id}">` +
      `${b.cover ? `<img src="${b.cover}" alt="">` : `<span class="bk-nocover">${esc(b.ext.toUpperCase())}</span>`}` +
      `<span class="bk-t"><b dir="auto">${esc(b.title)}</b><span dir="auto">${esc(b.author)}</span><small>${audio ? 'Audio · ' + (b.duration ? clock(b.duration) : b.ext.toUpperCase()) : b.ext.toUpperCase()} · ${mb(b.size)}${p.f ? ` · ${Math.round(p.f * 100)}%` : ''}</small></span></button>` +
      `<button type="button" class="bk-del" data-del="${b.id}" aria-label="Delete ${esc(b.title)}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#i-close"/></svg></button></div>`;
  }).join('') : '<p class="fine">No books yet. Tap Add books and choose files from your iPhone.</p>';
}
$('bkList').addEventListener('click', async (e) => {
  const o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]');
  if (o) { const b = books.find((x) => x.id === o.dataset.open); if (b.kind === 'audio') openAudio(b, true); else openReader(b); }
  if (d) {
    const b = books.find((x) => x.id === d.dataset.del);
    if (!confirm(`Delete “${b.title}” and its bookmarks from this app? Your original file is not touched.`)) return;
    if (now && now.id === b.id) closeAudio();
    await removeBook(b.id); render();
  }
});

/* ---- add files ---- */
$('bkFile').addEventListener('change', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  if (files.length) importFiles(files);
});
let busy = false;
async function importFiles(files) {
  if (busy) return; busy = true;
  const bad = []; let ok = 0;
  const say = (t) => { $('bkStatus').textContent = t; };
  const keep = async (meta, blobs) => {
    if (books.some((b) => b.title === meta.title && b.size === meta.size && b.ext === meta.ext)) { bad.push(`${meta.title} is already in your library`); return; }
    try { await addBook({ id: newId(), added: Date.now(), ...meta }, blobs); ok++; books.push(meta); }
    catch (err) { bad.push(`${meta.title} could not be saved${/quota/i.test(err && err.name) ? ': not enough space' : ''}`); }
  };
  try { navigator.storage && navigator.storage.persist && await navigator.storage.persist(); } catch {}
  const audio = [];
  for (const [i, f] of files.entries()) {
    const ext = extOf(f.name); say(`Reading ${i + 1} of ${files.length} · ${f.name}`);
    if (LOCKED.includes(ext)) bad.push(`${f.name} is copy-protected, so it only opens in the app it was bought for`);
    else if (MIME[ext]) {
      const blob = f.slice(0, f.size, MIME[ext]), tags = await readTags(f, ext), probe = await duration(blob);
      if (probe === null) bad.push(`${f.name} can't be played on this device; it may be copy-protected`);
      else audio.push({ f, ext, blob, tags, duration: probe || tags.duration || 0 });
    } else if (BOOK_EXT.includes(ext)) {
      try {
        const book = await openBook(f, f.name); let cover = '';
        try { cover = await thumb(await book.getCover?.()); } catch {}
        await keep({ kind: 'book', ext, name: f.name, size: f.size, title: (ext === 'cbz' ? '' : textOf(book.metadata?.title).trim()) || plainName(f.name), author: textOf(book.metadata?.author).trim(), cover }, [f.slice(0, f.size, f.type)]);
        try { book.destroy?.(); } catch {}
      } catch (err) { bad.push(`${f.name} ${err.message}`); }
    } else bad.push(`${f.name}: this file type isn't supported`);
  }
  /* MP3 books often come as many files: files with the same album (or the same name apart from numbers) become one book */
  const groups = new Map();
  audio.forEach((a) => {
    const k = a.ext === 'm4b' ? a : a.tags.album || plainName(a.f.name).replace(/\d+/g, '').trim() + '|' + a.ext;
    groups.set(k, [...(groups.get(k) || []), a]);
  });
  for (const g of groups.values()) {
    g.sort((a, b) => (a.tags.no || 0) - (b.tags.no || 0) || a.f.name.localeCompare(b.f.name, undefined, { numeric: true }));
    const one = g.length === 1, t = g[0].tags, chapters = [];
    g.forEach((a, i) => {
      const ch = (a.tags.chapters || []).filter((c) => !a.duration || c.start < a.duration);
      if (ch.length > 1) ch.forEach((c, k) => chapters.push({ track: i, start: k ? c.start : 0, title: c.title || `Chapter ${chapters.length + 1}` }));
      else chapters.push({ track: i, start: 0, title: one ? '' : a.tags.title || plainName(a.f.name) });
    });
    say('Saving…');
    await keep({ kind: 'audio', ext: g[0].ext, size: g.reduce((s, a) => s + a.f.size, 0), title: (one ? t.title || t.album || plainName(g[0].f.name) : t.album || plainName(g[0].f.name).replace(/\d+/g, '').replace(/^[\s._-]+|[\s._-]+$/g, '') || plainName(g[0].f.name)), author: t.author || '',
      cover: await thumb((g.find((a) => a.tags.cover) || { tags: {} }).tags.cover), durations: g.map((a) => a.duration), duration: g.reduce((s, a) => s + a.duration, 0), chapters }, g.map((a) => a.blob));
  }
  say([ok ? `${ok} added` : '', ...bad].filter(Boolean).join('\n'));
  busy = false; render();
}
/* seconds; 0 = unknown, null = cannot be played */
const duration = (blob) => new Promise((ok) => {
  const a = new Audio(), url = URL.createObjectURL(blob), done = (v) => { clearTimeout(t); a.removeAttribute('src'); URL.revokeObjectURL(url); ok(v); }, t = setTimeout(() => done(0), 6000);
  a.preload = 'metadata'; a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : 0); a.onerror = () => done(null);
  a.src = url; a.load();
});

/* ---- reader ---- */
function openReader(b) {
  const f = document.createElement('iframe'); f.id = 'bkReader'; f.title = 'Book reader'; f.src = 'books/reader.html#' + b.id;
  document.body.append(f); document.body.classList.add('reading');
}
addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.data !== 'close-reader') return;
  $('bkReader')?.remove(); document.body.classList.remove('reading'); render();
});

/* ---- audiobook player ---- */
const au = $('auEl');
let now = null, blobs = [], track = 0, url = '', sleepAt = 0, sleepChapter = -1, dragging = false, saved = 0, seekTo = null;
const offset = (t) => now.durations.slice(0, t).reduce((s, x) => s + x, 0);
const total = () => now.durations.reduce((s, x) => s + x, 0);
const here = () => (seekTo ?? au.currentTime) || 0;
const chapterAt = () => { let i = 0; now.chapters.forEach((c, k) => { if (c.track < track || (c.track === track && c.start <= here() + 0.25)) i = k; }); return i; };
const chapterEnd = (i) => { const n = now.chapters[i + 1]; return n && n.track === now.chapters[i].track ? n.start : now.durations[now.chapters[i].track] || au.duration || 0; };
function setTrack(t, time, play) {
  track = t; seekTo = time; if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(blobs[t]); au.src = url; au.load(); rate();
  if (play) start();
}
const start = () => au.play().catch((e) => { if (e.name !== 'AbortError') $('auChap').textContent = e.name === 'NotAllowedError' ? 'Tap Play' : 'This file cannot be played'; });
const rate = () => { const r = +$('auRate').value; au.defaultPlaybackRate = r; au.playbackRate = r; au.preservesPitch = true; };
async function openAudio(b, play) {
  if (now && now.id === b.id) { if (play && au.paused) start(); $('auBox').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (now) keepPlace();
  let files; try { files = await getFiles(b.id); } catch {}
  if (!files) { $('bkStatus').textContent = 'This audiobook could not be loaded.'; return; }
  now = b; blobs = files; let p = load('pos', b.id, {}); if (p.f > 0.995) p = {}; // finished: start again
  cancelSleep(); $('auBox').hidden = false; $('auTitle').textContent = b.title; $('auAuthor').textContent = b.author;
  $('auCover').hidden = !b.cover; if (b.cover) $('auCover').src = b.cover;
  $('auChapters').hidden = b.chapters.length < 2;
  $('auChapList').innerHTML = b.chapters.map((c, i) => `<li><button type="button" data-c="${i}"><span dir="auto">${esc(c.title || 'Chapter ' + (i + 1))}</span><small>${clock(offset(c.track) + c.start)}</small></button></li>`).join('');
  setTrack(Math.min(p.track || 0, blobs.length - 1), p.time || 0, play);
  if (navigator.mediaSession) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: b.title, artist: b.author, artwork: b.cover ? [{ src: b.cover }] : [] });
    const h = { play: start, pause: () => au.pause(), seekbackward: () => skip(-15), seekforward: () => skip(15), seekto: (d) => { if (d.seekTime != null) au.currentTime = d.seekTime; } };
    for (const k in h) try { navigator.mediaSession.setActionHandler(k, h[k]); } catch {}
  }
  paint(); if (play) $('auBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function closeAudio() { au.pause(); now = null; au.removeAttribute('src'); au.load(); if (url) URL.revokeObjectURL(url); url = ''; blobs = []; $('auBox').hidden = true; }
function keepPlace() {
  if (!now) return; saved = Date.now(); const t = total();
  save('pos', now.id, { track, time: here(), f: t ? Math.min(1, (offset(track) + here()) / t) : 0, at: saved });
}
function skip(s) {
  let t = here() + s; const d = now.durations[track] || au.duration || Infinity;
  if (t < 0 && track > 0) return setTrack(track - 1, Math.max(0, now.durations[track - 1] + t), !au.paused);
  if (t >= d && track < blobs.length - 1) return setTrack(track + 1, t - d, !au.paused);
  t = Math.max(0, Math.min(t, d - 0.5)); if (seekTo != null) seekTo = t; else au.currentTime = t; paint();
}
function goChapter(i) {
  const c = now.chapters[Math.max(0, Math.min(i, now.chapters.length - 1))], play = !au.paused;
  if (c.track !== track) setTrack(c.track, c.start, play); else if (seekTo != null) seekTo = c.start; else au.currentTime = c.start;
  if (sleepChapter >= 0) sleepChapter = now.chapters.indexOf(c);
  paint(); keepPlace();
}
function paint() {
  if (!now) return;
  const i = chapterAt(), c = now.chapters[i], a = c.start, z = chapterEnd(i), t = here();
  $('auPlay').querySelector('use').setAttribute('href', au.paused ? '#i-play' : '#i-pause'); $('auPlay').querySelector('span').textContent = au.paused ? 'Play' : 'Pause';
  $('auChap').textContent = now.chapters.length > 1 ? `${i + 1}/${now.chapters.length} · ${c.title}` : '';
  if (!dragging) { $('auSeek').max = Math.max(1, z - a); $('auSeek').value = t - a; }
  $('auNow').textContent = clock((dragging ? +$('auSeek').value : t - a)); $('auLeft').textContent = '-' + clock((z - t) / (au.playbackRate || 1));
  const all = total(), left = all - offset(track) - t; $('auTotal').textContent = all ? `${Math.floor((offset(track) + t) / all * 100)}% of book · ${clock(left / (au.playbackRate || 1))} left` : '';
  if (sleepAt) $('auSleepLeft').textContent = `Sleep in ${Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000))} min`;
}
function cancelSleep() { sleepAt = 0; sleepChapter = -1; $('auSleep').value = '0'; $('auSleepLeft').textContent = ''; }
au.addEventListener('loadedmetadata', () => {
  if (!now) return;
  if (isFinite(au.duration) && !now.durations[track]) now.durations[track] = au.duration;
  if (seekTo != null) { au.currentTime = seekTo; seekTo = null; } rate(); paint();
});
au.addEventListener('timeupdate', () => {
  if (!now || seekTo != null) return;
  if ((sleepAt && Date.now() >= sleepAt) || (sleepChapter >= 0 && chapterAt() > sleepChapter)) { au.pause(); cancelSleep(); }
  if (!au.paused && Date.now() - saved > 5000) keepPlace();
  paint();
});
['play', 'pause'].forEach((n) => au.addEventListener(n, () => { if (n === 'pause' && au.src && seekTo == null) keepPlace(); paint(); }));
au.addEventListener('ended', () => {
  if (!now) return;
  if (track < blobs.length - 1) { const stop = sleepChapter >= 0; setTrack(track + 1, 0, !stop); if (stop) cancelSleep(); }
  else keepPlace();
});
au.addEventListener('error', () => { if (now && au.src) $('auChap').textContent = 'This file cannot be played'; });
$('auPlay').onclick = () => (au.paused ? start() : au.pause());
$('auBack').onclick = () => skip(-15); $('auFwd').onclick = () => skip(15);
$('auPrev').onclick = () => { const i = chapterAt(); goChapter(here() - now.chapters[i].start > 4 ? i : i - 1); };
$('auNext').onclick = () => { const i = chapterAt(); if (i < now.chapters.length - 1) goChapter(i + 1); };
$('auChapList').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) goChapter(+b.dataset.c); });
$('auSeek').addEventListener('input', () => { dragging = true; $('auNow').textContent = clock(+$('auSeek').value); });
$('auSeek').addEventListener('change', () => { const t = now.chapters[chapterAt()].start + +$('auSeek').value; dragging = false; if (seekTo != null) seekTo = t; else au.currentTime = t; paint(); keepPlace(); });
$('auRate').value = load('set', 'rate', '1'); $('auRate').onchange = () => { save('set', 'rate', $('auRate').value); rate(); paint(); };
$('auSleep').onchange = () => { const v = $('auSleep').value; cancelSleep(); $('auSleep').value = v; if (v === 'c') { sleepChapter = chapterAt(); $('auSleepLeft').textContent = 'Stops at end of chapter'; } else if (+v) sleepAt = Date.now() + v * 60000; paint(); };
addEventListener('pagehide', keepPlace);
document.addEventListener('visibilitychange', () => { if (document.hidden) keepPlace(); });

await render();
const last = books.find((b) => b.kind === 'audio' && load('pos', b.id, null));
if (last) openAudio(last, false);
