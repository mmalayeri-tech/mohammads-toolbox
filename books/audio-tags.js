/* title, author, cover and chapters from MP4 audio (m4b, m4a, m4r) and MP3 files */
const read = async (f, a, b) => new DataView(await f.slice(a, b).arrayBuffer());
const str = (d, a, n, enc = 'utf-8') => new TextDecoder(enc).decode(new Uint8Array(d.buffer, d.byteOffset + a, Math.max(0, Math.min(n, d.byteLength - a))));
const type4 = (d, a) => str(d, a, 4, 'latin1');
function* boxes(d, a, end) {
  while (a + 8 <= end) {
    let n = d.getUint32(a), h = 8; const t = type4(d, a + 4);
    if (n === 1) { n = Number(d.getBigUint64(a + 8)); h = 16; } else if (n === 0) n = end - a;
    if (n < h || a + n > end) return;
    yield { t, a: a + h, end: a + n }; a += n;
  }
}
const find = (d, box, ...path) => { let b = box; for (const p of path) { b = [...boxes(d, b.a + (b.t === 'meta' ? 4 : 0), b.end)].find((x) => x.t === p); if (!b) return null; } return b; };

async function mp4(f) {
  let at = 0, d = null;
  while (at + 16 <= f.size) {
    const h = await read(f, at, at + 16); let n = h.getUint32(0);
    if (n === 1) n = Number(h.getBigUint64(8)); else if (n === 0) n = f.size - at;
    if (n < 8) break;
    if (type4(h, 4) === 'moov') { if (n < 2e8) d = await read(f, at, at + n); break; }
    at += n;
  }
  if (!d) return {};
  const moov = [...boxes(d, 0, d.byteLength)][0], out = { chapters: [] };
  const mv = find(d, moov, 'mvhd');
  if (mv) { const v = d.getUint8(mv.a); out.duration = v ? Number(d.getBigUint64(mv.a + 24)) / d.getUint32(mv.a + 20) : d.getUint32(mv.a + 16) / d.getUint32(mv.a + 12); }
  const ilst = find(d, moov, 'udta', 'meta', 'ilst');
  if (ilst) for (const it of boxes(d, ilst.a, ilst.end)) {
    const data = find(d, it, 'data'); if (!data) continue;
    const s = () => str(d, data.a + 8, data.end - data.a - 8).trim();
    if (it.t === '©nam') out.title = s(); else if (it.t === '©ART') out.author = s(); else if (it.t === '©alb') out.album = s();
    else if (it.t === 'covr') out.cover = new Blob([new Uint8Array(d.buffer, data.a + 8, data.end - data.a - 8)]);
  }
  const traks = [...boxes(d, moov.a, moov.end)].filter((b) => b.t === 'trak').map((b) => {
    const tk = find(d, b, 'tkhd'), hd = find(d, b, 'mdia', 'hdlr'), ch = find(d, b, 'tref', 'chap');
    return { b, id: d.getUint32(tk.a + (d.getUint8(tk.a) ? 20 : 12)), kind: hd && type4(d, hd.a + 8), chap: ch && Array.from({ length: (ch.end - ch.a) / 4 }, (_, i) => d.getUint32(ch.a + i * 4)) };
  });
  const ids = traks.flatMap((t) => t.chap || []), text = traks.find((t) => ids.includes(t.id) && ['text', 'sbtl'].includes(t.kind));
  if (text) out.chapters = await textTrack(f, d, text.b).catch(() => []);
  const chpl = !out.chapters.length && find(d, moov, 'udta', 'chpl');
  if (chpl) {
    let p = chpl.a + 4 + (d.getUint8(chpl.a) ? 4 : 0), n = d.getUint8(p++);
    while (n-- && p + 9 <= chpl.end) { const len = d.getUint8(p + 8); out.chapters.push({ start: Number(d.getBigUint64(p)) / 1e7, title: str(d, p + 9, len) }); p += 9 + len; }
  }
  return out;
}
async function textTrack(f, d, trak) {
  const mh = find(d, trak, 'mdia', 'mdhd'), st = find(d, trak, 'mdia', 'minf', 'stbl'), scale = d.getUint32(mh.a + (d.getUint8(mh.a) ? 20 : 12));
  const [stts, stsz, stsc] = ['stts', 'stsz', 'stsc'].map((t) => find(d, st, t)), co = find(d, st, 'stco') || find(d, st, 'co64');
  const times = []; let t = 0;
  for (let i = 0, n = d.getUint32(stts.a + 4); i < n; i++) for (let k = d.getUint32(stts.a + 8 + i * 8), s = d.getUint32(stts.a + 12 + i * 8); k > 0 && times.length < 5000; k--) { times.push(t / scale); t += s; }
  const fixed = d.getUint32(stsz.a + 4), size = (i) => fixed || d.getUint32(stsz.a + 12 + i * 4);
  const runs = Array.from({ length: d.getUint32(stsc.a + 4) }, (_, i) => [d.getUint32(stsc.a + 8 + i * 12), d.getUint32(stsc.a + 12 + i * 12)]);
  const out = [];
  for (let c = 0, s = 0, n = d.getUint32(co.a + 4); c < n && s < times.length; c++) {
    let off = co.t === 'co64' ? Number(d.getBigUint64(co.a + 8 + c * 8)) : d.getUint32(co.a + 8 + c * 4);
    const per = runs.filter((r) => r[0] <= c + 1).pop()[1];
    for (let k = 0; k < per && s < times.length; k++, s++) {
      const b = await read(f, off, off + size(s)), len = b.byteLength > 1 ? b.getUint16(0) : 0, utf16 = len > 1 && [0xfeff, 0xfffe].includes(b.getUint16(2));
      out.push({ start: times[s], title: utf16 ? str(b, 4, len - 2, b.getUint16(2) === 0xfeff ? 'utf-16be' : 'utf-16le') : str(b, 2, len) });
      off += size(s);
    }
  }
  return out;
}
async function mp3(f) {
  const h = await read(f, 0, 10);
  if (h.byteLength < 10 || str(h, 0, 3, 'latin1') !== 'ID3' || h.getUint8(3) < 3) return {};
  const safe = (d, a) => d.getUint8(a) << 21 | d.getUint8(a + 1) << 14 | d.getUint8(a + 2) << 7 | d.getUint8(a + 3);
  const v = h.getUint8(3), d = await read(f, 10, 10 + safe(h, 6)), out = { chapters: [] };
  const text = (a, n) => str(d, a + 1, n - 1, ['windows-1252', 'utf-16', 'utf-16be', 'utf-8'][d.getUint8(a)] || 'utf-8').split('\0')[0].trim();
  const frames = function* (a, end) { while (a + 10 < end) { const id = type4(d, a), n = v === 4 ? safe(d, a + 4) : d.getUint32(a + 4); if (!/^[A-Z0-9]{4}$/.test(id) || n < 1 || a + 10 + n > end) return; yield [id, a + 10, n]; a += 10 + n; } };
  for (const [id, a, n] of frames(0, d.byteLength)) {
    if (id === 'TIT2') out.title = text(a, n); else if (id === 'TPE1') out.author = text(a, n); else if (id === 'TALB') out.album = text(a, n); else if (id === 'TRCK') out.no = parseInt(text(a, n), 10) || 0;
    else if (id === 'APIC') {
      let p = a + 1; while (p < a + n && d.getUint8(p)) p++; p += 2;
      const wide = [1, 2].includes(d.getUint8(a));
      if (wide) { while (p + 1 < a + n && d.getUint16(p)) p += 2; p += 2; } else { while (p < a + n && d.getUint8(p)) p++; p++; }
      if (p < a + n) out.cover = new Blob([new Uint8Array(d.buffer, p, a + n - p)]);
    } else if (id === 'CHAP') {
      let p = a; while (p < a + n && d.getUint8(p)) p++; p++;
      const c = { start: d.getUint32(p) / 1000, title: '' };
      for (const [i2, a2, n2] of frames(p + 16, a + n)) if (i2 === 'TIT2') c.title = text(a2, n2);
      out.chapters.push(c);
    }
  }
  out.chapters.sort((x, y) => x.start - y.start);
  return out;
}
export async function readTags(f, ext) {
  try { return await (['m4b', 'm4a', 'm4r', 'mp4'].includes(ext) ? mp4(f) : ext === 'mp3' ? mp3(f) : {}); } catch (e) { console.warn(e); return {}; }
}
