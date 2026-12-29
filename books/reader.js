import { getMeta, getFiles, load, save } from './store.js';
import { openBook } from './formats.js';
import './foliate/view.js';

const $ = (id) => document.getElementById(id), id = location.hash.slice(1);
const THEMES = { dark: ['#000', '#d8cdbb', '#8ab8e6'], sepia: ['#f4ecd8', '#4b3a26', '#8a4b12'], light: ['#fff', '#111', '#0b57a4'] };
let view, fixed = false, page = null, marks = load('marks', id, []), pos = load('pos', id, {});
let size = load('set', 'size', 110), zoom = 1, theme = load('set', 'theme', 'dark');
const close = () => parent.postMessage('close-reader', location.origin);
$('back').onclick = close;

const css = () => {
  const [bg, fg, link] = THEMES[theme];
  return `html{color-scheme:${theme === 'dark' ? 'dark' : 'light'};font-size:${size}%!important;-webkit-text-size-adjust:none;text-size-adjust:none}
html,body{background:${bg}!important;color:${fg}!important}
body *{color:inherit!important;background-color:transparent!important}
a:any-link,a:any-link *{color:${link}!important}
p,li,blockquote,dd{line-height:1.55;hyphens:auto;-webkit-hyphens:auto}
img,svg{max-width:100%}`;
};
function look() {
  document.documentElement.dataset.t = theme;
  document.querySelectorAll('#themes button').forEach((b) => b.classList.toggle('on', b.dataset.t === theme));
  $('size').textContent = (fixed ? Math.round(zoom * 100) : size) + '%';
  if (!view) return;
  if (fixed) { $('stage').classList.toggle('dark', theme === 'dark'); applyZoom(); } else view.renderer.setStyles(css());
}
function applyZoom() {
  if (zoom === 1 || !page) return view.renderer.setAttribute('zoom', 'fit-page');
  view.renderer.setAttribute('zoom', String(Math.min($('stage').clientWidth / page.w, $('stage').clientHeight / page.h) * zoom));
}
$('themes').onclick = (e) => { const t = e.target.dataset.t; if (t) { theme = t; save('set', 'theme', t); look(); } };
const resize = (d) => { if (fixed) zoom = Math.max(1, Math.min(4, zoom + d * 0.25)); else { size = Math.max(70, Math.min(250, size + d * 10)); save('set', 'size', size); } look(); };
$('smaller').onclick = () => resize(-1); $('bigger').onclick = () => resize(1);

/* taps: outer quarters turn the page, the middle shows or hides the bars; fixed pages also need swipes */
const bars = () => { if (!$('panel').hidden) $('panel').hidden = true; else if (!fixed) document.body.classList.toggle('clean'); };
function wire(doc) {
  const frame = doc.defaultView.frameElement;
  doc.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('a[href]')) return;
    if (String(doc.getSelection())) return;
    const r = frame.getBoundingClientRect(), x = (r.left + e.clientX * (r.width / (frame.offsetWidth || r.width))) / innerWidth;
    if (!$('panel').hidden) bars(); else if (x < 0.25) view.goLeft(); else if (x > 0.75) view.goRight(); else bars();
  });
  if (!fixed) return;
  const vp = /width=([\d.]+)\D+([\d.]+)/.exec(doc.querySelector('meta[name=viewport]')?.content || ''), img = doc.querySelector('img');
  page = vp ? { w: +vp[1], h: +vp[2] } : img && img.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : null;
  if (zoom !== 1) applyZoom();
  let s = null;
  doc.addEventListener('touchstart', (e) => { s = e.touches.length === 1 ? [e.touches[0].screenX, e.touches[0].screenY] : null; }, { passive: true });
  doc.addEventListener('touchend', (e) => {
    if (!s || zoom !== 1) return; const dx = e.changedTouches[0].screenX - s[0], dy = e.changedTouches[0].screenY - s[1]; s = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx > 0 ? view.goLeft() : view.goRight());
  });
}
addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') view?.goLeft(); if (e.key === 'ArrowRight') view?.goRight(); if (e.key === 'Escape') close(); });
$('left').onclick = () => view?.goLeft(); $('right').onclick = () => view?.goRight();
$('menu').onclick = () => { $('panel').hidden = !$('panel').hidden; };
$('seek').onchange = () => view?.goToFraction(Math.min(0.9999, +$('seek').value));
$('seek').oninput = () => { $('pct').textContent = Math.round($('seek').value * 100) + '%'; };

/* bookmarks */
const marked = () => marks.findIndex((m) => m.cfi === pos.cfi);
function drawMarks() {
  const on = marked() >= 0;
  $('mark').querySelector('use').setAttribute('href', on ? '#i-bookmarked' : '#i-bookmark'); $('mark').setAttribute('aria-pressed', on);
  $('marks').replaceChildren(...(marks.length ? marks.map((m, i) => {
    const li = document.createElement('li'), go = document.createElement('button'), x = document.createElement('button');
    go.textContent = m.label; go.dir = 'auto'; go.onclick = () => { $('panel').hidden = true; view.goTo(m.cfi); };
    x.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#i-close"/></svg>'; x.setAttribute('aria-label', 'Delete bookmark'); x.onclick = () => { marks.splice(i, 1); save('marks', id, marks); drawMarks(); };
    li.append(go, x); return li;
  }) : [none('Tap the star to save a page.')]));
}
const none = (t) => { const li = document.createElement('li'); li.className = 'none'; li.textContent = t; return li; };
$('mark').onclick = () => {
  if (!pos.cfi) return; const i = marked();
  if (i >= 0) marks.splice(i, 1); else marks.push({ cfi: pos.cfi, label: `${Math.round(pos.f * 100)}%${pos.ch ? ' · ' + pos.ch : ''}` });
  save('marks', id, marks); drawMarks();
};
function drawToc(toc) {
  const out = [], walk = (list, d) => (list || []).forEach((t) => {
    if (out.length > 2000) return;
    const li = document.createElement('li'), b = document.createElement('button');
    b.textContent = (t.label || '').trim() || '–'; b.dir = 'auto'; b.style.paddingInlineStart = d * 14 + 'px';
    if (t.href) b.onclick = () => { $('panel').hidden = true; view.goTo(t.href); };
    li.append(b); out.push(li); walk(t.subitems, d + 1);
  });
  walk(toc, 0); $('toc').replaceChildren(...(out.length ? out : [none('This book has no contents list.')]));
}

try {
  look();
  const meta = await getMeta(id), files = await getFiles(id);
  if (!meta || !files) throw new Error('This book is no longer in your library');
  $('title').textContent = meta.title;
  const book = await openBook(files[0], meta.name);
  fixed = book.rendition?.layout === 'pre-paginated'; $('stage').classList.toggle('fixed', fixed);
  view = document.createElement('foliate-view'); $('stage').append(view);
  view.addEventListener('load', (e) => wire(e.detail.doc));
  view.addEventListener('external-link', (e) => { e.preventDefault(); if (/^https?:/i.test(e.detail.href_)) open(e.detail.href_, '_blank', 'noopener'); });
  view.addEventListener('relocate', (e) => {
    const d = e.detail, f = d.fraction ?? 0;
    pos = { cfi: d.cfi, f, ch: (d.tocItem?.label || '').trim(), at: Date.now() }; save('pos', id, pos);
    $('seek').value = f; $('pct').textContent = Math.round(f * 100) + '%'; drawMarks();
  });
  await view.open(book);
  if (fixed) Object.assign(view.renderer.style, { justifyContent: 'safe center', alignItems: 'safe center' });
  else { view.renderer.setAttribute('margin', '56px'); view.renderer.setAttribute('gap', '10%'); view.renderer.setAttribute('max-column-count', '1'); }
  look(); drawToc(book.toc); drawMarks();
  await view.init({ lastLocation: pos.cfi, showTextStart: false });
  $('msg').textContent = '';
} catch (e) { console.warn(e); $('msg').textContent = /library/.test(e.message) ? e.message : `This book ${e.message}`; }
