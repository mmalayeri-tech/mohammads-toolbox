/* the library lives only on this device: files in IndexedDB, places and bookmarks in localStorage */
let db;
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open('toolbox-books', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { db = null; no(r.error); };
}));
const run = async (mode, fn) => {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(['meta', 'files'], mode), q = fn(t.objectStore('meta'), t.objectStore('files'));
    t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('storage'));
  });
};
export const allBooks = () => run('readonly', (m) => m.getAll());
export const getMeta = (id) => run('readonly', (m) => m.get(id));
export const getFiles = (id) => run('readonly', (m, f) => f.get(id));
export const addBook = (meta, files) => run('readwrite', (m, f) => { f.put(files, meta.id); m.put(meta); });
export const removeBook = async (id) => {
  await run('readwrite', (m, f) => { f.delete(id); m.delete(id); });
  try { ['pos', 'marks'].forEach((k) => localStorage.removeItem(`mt:book-${k}:${id}`)); } catch {}
};
export const load = (kind, id, d) => { try { return JSON.parse(localStorage.getItem(`mt:book-${kind}:${id}`)) ?? d; } catch { return d; } };
export const save = (kind, id, v) => { try { localStorage.setItem(`mt:book-${kind}:${id}`, JSON.stringify(v)); } catch {} };
