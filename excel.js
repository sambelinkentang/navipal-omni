// Pembaca .xlsx tanpa paket tambahan: zip dan XML seperlunya. Hasilnya isi sel sebagai teks, sama dengan hasil baca CSV.
'use strict';
const { inflateRawSync } = require('node:zlib');
const MAKS_ISI = 40e6, MAKS_BARIS = 20000, MAKS_KOLOM = 300;
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const huruf = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (a, k) => { if (k[0] !== '#') return ENT[k] ?? a; const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1); return n <= 0x10ffff ? String.fromCodePoint(n) : ''; }).replace(/_x([\dA-F]{4})_/g, (a, h) => String.fromCharCode(parseInt(h, 16)));
const atr = (tag, n) => { const m = new RegExp(`\\s${n}="([^"]*)"`).exec(tag); return m ? huruf(m[1]) : null; };

module.exports = (buf, Tolak) => {
  const rusak = () => new Tolak('Berkas Excel ini rusak atau tidak lengkap. Unduh ulang dari toko');
  if (buf.length > 3 && buf.readUInt32BE(0) === 0xd0cf11e0) throw new Tolak('Ini Excel format lama (.xls) atau berpassword. Buka lalu simpan sebagai .xlsx tanpa password');
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw new Tolak('Ini bukan berkas Excel .xlsx');
  let sisa = MAKS_ISI; const isi = new Map();
  try {
    let p = buf.length - 22; while (p >= 0 && buf.readUInt32LE(p) !== 0x06054b50) p--; if (p < 0) throw rusak();
    let n = buf.readUInt16LE(p + 10), o = buf.readUInt32LE(p + 16);
    while (n--) {
      if (buf.readUInt32LE(o) !== 0x02014b50) throw rusak(); const pn = buf.readUInt16LE(o + 28);
      isi.set(buf.toString('utf8', o + 46, o + 46 + pn), { acak: buf.readUInt16LE(o + 8) & 1, cara: buf.readUInt16LE(o + 10), besar: buf.readUInt32LE(o + 20), di: buf.readUInt32LE(o + 42) });
      o += 46 + pn + buf.readUInt16LE(o + 30) + buf.readUInt16LE(o + 32);
    }
  } catch (e) { throw e instanceof Tolak ? e : rusak(); }
  const buka = nama => {
    const f = isi.get(nama.replace(/^\//, '')); if (!f) return null; if (f.acak) throw new Tolak('Berkas Excel ini berpassword. Simpan tanpa password dulu');
    try {
      const a = f.di + 30 + buf.readUInt16LE(f.di + 26) + buf.readUInt16LE(f.di + 28), d = buf.subarray(a, a + f.besar), h = f.cara === 0 ? d : inflateRawSync(d, { maxOutputLength: Math.max(1, sisa) });
      if ((sisa -= h.length) < 0) throw new Tolak('Isi berkas Excel terlalu besar', 413); return h.toString('utf8').replace(/<(\/?)\w+:(?=\w)/g, '<$1'); // awalan seperti <x:row> dibuang
    } catch (e) { throw e instanceof Tolak ? e : e.code === 'ERR_BUFFER_TOO_LARGE' ? new Tolak('Isi berkas Excel terlalu besar', 413) : rusak(); }
  };
  const buku = buka('xl/workbook.xml'); if (!buku) throw rusak();
  const tuju = new Map([...(buka('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\s[^>]*>/g)].map(([t]) => [atr(t, 'Id'), atr(t, 'Target')]));
  const teksT = x => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(m => huruf(m[1])).join('');
  const bersama = [...(buka('xl/sharedStrings.xml') || '').matchAll(/<si\s*\/>|<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m => teksT(m[1] || ''));
  // Excel menyimpan tanggal sebagai angka. Yang membedakannya hanya format selnya.
  const gaya = buka('xl/styles.xml') || '', buatan = new Map([...gaya.matchAll(/<numFmt\s[^>]*>/g)].map(([t]) => [+atr(t, 'numFmtId'), atr(t, 'formatCode') || '']));
  const tglFormat = id => buatan.has(id) ? /[ymdhs]/i.test(buatan.get(id).replace(/"[^"]*"|\\.|\[[^\]]*\]|_.|\*./g, '').replace(/General/gi, '')) : (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);
  const tgl = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(gaya)?.[0] || '').matchAll(/<xf\s[^>]*>/g)].map(([t]) => tglFormat(+atr(t, 'numFmtId')));
  const awal = /<workbookPr\s[^>]*date1904="(1|true)"/.test(buku) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const angka = (v, s) => {
    const n = Number(v); if (v === '' || !Number.isFinite(n)) return v;
    if (tgl[s]) { const d = new Date(awal + Math.round(n * 86400) * 1000); return Number.isNaN(+d) ? v : d.toISOString().slice(0, 19).replace('T', ' '); }
    if (/^-?\d+$/.test(v)) return v; const b = Math.round(n);
    // Angka di atas 15 digit sudah dibulatkan Excel, jadi dibiarkan dalam bentuk 5.7E+17 supaya ditolak, bukan ditebak.
    if (Math.abs(n - b) < 1e-6) return Number.isSafeInteger(b) ? String(b) : n.toExponential().toUpperCase(); return n.toFixed(4);
  };
  const kolom = r => { let n = 0; for (const c of r) { if (c < 'A' || c > 'Z') break; n = n * 26 + c.charCodeAt(0) - 64; } return n - 1; };
  const lembar = []; let total = 0;
  for (const [t] of buku.matchAll(/<sheet\s[^>]*>/g)) {
    if (/hidden/i.test(atr(t, 'state') || '')) continue; const ke = tuju.get(atr(t, '(?:\\w+:)?id')); if (!ke) continue;
    const x = buka(ke.startsWith('/') ? ke : 'xl/' + ke.replace(/^\.\//, '')); if (!x) continue; const baris = []; let no = 0;
    for (const m of x.matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      no = +(atr(m[1] || '', 'r') || no + 1); const sel = []; let k = -1;
      for (const c of (m[2] || '').matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = c[1] || '', r = atr(a, 'r'); k = r ? kolom(r) : k + 1; if (k < 0 || k >= MAKS_KOLOM) continue;
        const j = atr(a, 't'), v = /<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(c[2] || '')?.[1] ?? '';
        sel[k] = j === 's' ? bersama[+v] ?? '' : j === 'inlineStr' ? teksT(c[2] || '') : j === 'str' || j === 'd' ? huruf(v) : j === 'e' ? '' : j === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : angka(v.trim(), +(atr(a, 's') || 0));
      }
      const rata = Array.from(sel, y => y ?? ''); if (rata.some(y => y.trim())) { baris.push({ no, sel: rata }); if (++total > MAKS_BARIS) throw new Tolak('Berkas Excel ini terlalu panjang. Pecah menjadi beberapa berkas'); }
    }
    if (baris.length) lembar.push({ nama: atr(t, 'name') || '', baris });
  }
  return lembar;
};
