/* opens every e-book format through foliate-js; plain text and web pages are handled here */
import './polyfill.js';
export const BOOK_EXT = ['epub', 'mobi', 'azw', 'azw3', 'prc', 'fb2', 'fbz', 'cbz', 'pdf', 'txt', 'html', 'htm'];
export const extOf = (name) => (/\.fb2\.zip$/i.test(name) ? 'fbz' : (/\.([^.]+)$/.exec(name) || ['', ''])[1].toLowerCase());
const bytes = async (f, a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer());
const LOCKED = 'is copy-protected, so it only opens in the app it was bought for';

async function checkLock(file) {
  const h = await bytes(file, 0, 82);
  if (h[0] === 0x50 && h[1] === 0x4b) { // zip: the file list sits at the end
    const tail = new TextDecoder('latin1').decode(await bytes(file, Math.max(0, file.size - 4194304), file.size));
    if (/META-INF\/(rights\.xml|sinf\.xml|license\.lcpl)/.test(tail)) throw new Error(LOCKED);
  } else if (['BOOKMOBI', 'TEXtREAd'].includes(String.fromCharCode(...h.slice(60, 68)))) {
    const at = new DataView(h.buffer).getUint32(78), r = await bytes(file, at, at + 14);
    if (r.length === 14 && (r[12] << 8 | r[13])) throw new Error(LOCKED);
  }
}
const escHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
async function textBook(file, ext) {
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf);
  let text;
  if (b[0] === 0xff && b[1] === 0xfe) text = new TextDecoder('utf-16le').decode(buf);
  else if (b[0] === 0xfe && b[1] === 0xff) text = new TextDecoder('utf-16be').decode(buf);
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
  let parts, title;
  if (ext === 'txt') {
    const paras = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
    parts = []; let cur = '';
    for (const p of paras) {
      cur += `<p>${escHtml(p.trim()).replace(/\n/g, '<br>')}</p>`;
      if (cur.length > 40000) { parts.push(cur); cur = ''; }
    }
    if (cur || !parts.length) parts.push(cur);
  } else {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,link,base,meta').forEach((e) => e.remove());
    title = doc.title.trim(); parts = [doc.body.innerHTML];
  }
  const plain = text.slice(0, 20000), rtl = (plain.match(/[\u0590-\u08ff]/g) || []).length > (plain.match(/[a-z]/gi) || []).length;
  const page = (p) => `<!DOCTYPE html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title></title></head><body>${p}</body></html>`;
  const urls = [];
  return {
    metadata: { title }, dir: rtl ? 'rtl' : 'ltr', toc: [],
    sections: parts.map((p, i) => ({
      id: i, size: p.length,
      load: () => (urls[i] ??= URL.createObjectURL(new Blob([page(p)], { type: 'text/html' }))),
      createDocument: () => new DOMParser().parseFromString(page(p), 'text/html'),
    })),
    resolveHref: () => null, isExternal: (h) => /^\w+:/.test(h),
  };
}
export async function openBook(blob, name) {
  const ext = extOf(name), file = new File([blob], name.toLowerCase(), { type: blob.type });
  if (ext === 'txt' || ext === 'html' || ext === 'htm') return withDefaults(await textBook(file, ext));
  await checkLock(file);
  const { makeBook } = await import('./foliate/view.js');
  let book;
  try {
    if (String.fromCharCode(...await bytes(file, 0, 5)) === '%PDF-') {
      await import('./foliate/pdf.js');
      globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdf-worker.js', import.meta.url).href;
    }
    book = await makeBook(file);
  } catch (e) {
    console.warn(e);
    throw new Error(e && e.name === 'PasswordException' ? 'needs a password, which the reader can\'t enter' : 'could not be opened; the file may be damaged');
  }
  if (['pdf', 'cbz'].includes(ext)) book.rendition = { ...book.rendition, layout: 'pre-paginated', spread: 'none' }; // one page at a time
  return withDefaults(book);
}
function withDefaults(book) {
  if (!book.splitTOCHref || !book.getTOCFragment) { book.splitTOCHref = (h) => [h, null]; book.getTOCFragment = (d) => d.documentElement; }
  return book;
}
export const textOf = (x) => !x ? '' : typeof x === 'string' ? x : Array.isArray(x) ? x.map(textOf).filter(Boolean).join(', ') : x.name ? textOf(x.name) : String(Object.values(x)[0] ?? '');
export async function thumb(blob) {
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 300 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, img.naturalWidth * k); c.height = Math.max(1, img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return ''; } finally { URL.revokeObjectURL(url); }
}
