// Impor CSV atau Excel: katalog, pesanan, dan settlement. Nama kolom mengikuti paket uji 14 Des 2026 (data CONTOH);
// belum dicocokkan dengan berkas ekspor asli dari Seller Center.
'use strict';
const bacaExcel = require('./excel');
const TT = {
  katalog: { luarSku: 'SKU ID', produk: 'ID Produk', nama: 'Nama Produk', varian: 'Nama Varian', sku: 'SKU', harga: 'Harga', stok: 'Stok' },
  pesanan: { id: 'ID Pesanan', status: 'Status', waktu: 'Waktu Bayar', luarSku: 'SKU ID', sku: 'SKU', jumlah: 'Jumlah', nilai: 'Harga Dibayar' }, // nilai satu baris, bukan harga satuan
  settlement: { id: 'ID Pesanan', fee: 'Fee Terpotong', voucher: 'Voucher Penjual', payout: 'Payout Akhir' }
};
const SPEK = {
  shopee: {
    katalog: { produk: 'Kode Produk', nama: 'Nama Produk', varian: 'Nama Variasi', sku: 'SKU', harga: 'Harga', stok: 'Stok' },
    pesanan: { id: 'ID Pesanan', status: 'Status Pesanan', waktu: 'Tanggal Pesanan', nama: 'Nama Produk', varian: 'Nama Variasi', sku: 'SKU', harga: 'Harga', jumlah: 'Jumlah' }
  }, tiktok: TT, tokopedia: TT
};
const MODAL = { sku: 'sku', modal: 'modal' };
const GUDANG = { sku: 'sku', nama: 'nama', harga: 'harga', stok: 'stok' }; // format sederhana milik sendiri
const NAMA = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia' }, MAKS = 5000;
const STATUS = { selesai: 'Selesai', completed: 'Selesai', dibatalkan: 'Dibatalkan', batal: 'Dibatalkan', cancelled: 'Dibatalkan', canceled: 'Dibatalkan', dikirim: 'Dikirim', 'sedang dikirim': 'Dikirim', shipped: 'Dikirim', 'perlu dikirim': 'Perlu dikirim', 'siap dikirim': 'Perlu dikirim', 'to ship': 'Perlu dikirim' };
const rapi = s => s.trim().toLowerCase().replace(/\s+/g, ' ');

module.exports = ({ db, jam, X, Tolak, teks: teksBiasa, bulat, catat, antreSinkron, dijual, cekToko }) => {
  // Excel membulatkan nomor di atas 15 digit menjadi 5,7E+17. Nomor aslinya sudah hilang, jadi ditolak.
  const teks = (v, nama, n) => { if (/^(ID|SKU)/.test(nama) && /^\d([.,]\d+)?E\+?\d+$/i.test(String(v ?? '').trim())) throw new Tolak(`${nama} sudah rusak oleh Excel (${String(v).trim()}). Unduh ulang berkas aslinya dan jangan disimpan ulang`); return teksBiasa(v, nama, n); };
  // Excel berbahasa Indonesia menyimpan CSV dengan titik koma dan BOM, jadi pemisahnya dibaca dari baris pertama.
  function uraiCsv(t) {
    t = t.replace(/^﻿/, '');
    const polos = t.split(/\r?\n/, 20).map(x => x.replace(/"[^"]*"/g, '')), awal = polos.find(x => /[,;\t]/.test(x)) || '', hitung = c => awal.split(c).length, pisah = [',', ';', '\t'].reduce((a, c) => hitung(c) > hitung(a) ? c : a);
    const baris = []; let sel = [], f = '', kutip = false, no = 1;
    const tutup = () => { sel.push(f); f = ''; if (sel.some(x => x.trim())) baris.push({ no, sel }); sel = []; no++; };
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (kutip) { if (c !== '"') f += c; else if (t[i + 1] === '"') { f += '"'; i++; } else kutip = false; }
      else if (c === '"') kutip = true; else if (c === pisah) { sel.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; tutup(); } else f += c;
    }
    if (kutip) throw new Tolak('Ada tanda kutip yang tidak ditutup di berkas ini'); if (f || sel.length) tutup(); return baris;
  }
  // Kosong menjadi null (perlu konfirmasi), bukan 0. "Rp89.000" dan "89000,00" dibaca 89000.
  function angka(v, nama) {
    let s = String(v ?? '').trim().replace(/^(-?)\s*Rp\.?\s*/i, '$1'); if (!s) return null;
    if (/^-?\d{1,3}([.,])\d{3}(\1\d{3})*([.,]00?)?$/.test(s)) s = s.replace(/[.,]00?$/, '').replace(/[.,]/g, ''); else s = s.replace(/[.,]00?$/, '');
    if (!/^-?\d+$/.test(s) || !Number.isSafeInteger(+s)) throw new Tolak(`${nama} tidak terbaca: ${s.slice(0, 30)}`); return +s;
  }
  const wajibAngka = (v, min, nama) => { const n = angka(v, nama); if (n === null) throw new Tolak(nama + ' kosong'); return bulat(n, min, nama); };
  function tanggal(v) {
    const s = String(v ?? '').trim(); let m = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?$/.exec(s), h = m && [+m[1], +m[2], +m[3]]; if (!m) { m = /^(\d\d)[/-](\d\d)[/-](\d{4})(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?$/.exec(s); h = m && [+m[3], +m[2], +m[1]]; }
    const d = h && new Date(Date.UTC(h[0], h[1] - 1, h[2], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0))); if (!d || d.getUTCDate() !== h[2] || d.getUTCMonth() !== h[1] - 1) throw new Tolak(s ? `Tanggal tidak terbaca: ${s.slice(0, 30)}` : 'Tanggal kosong'); return d.getTime() - 7 * 36e5; // WIB
  }
  // Ekspor toko bisa diawali baris keterangan atau punya beberapa lembar, jadi baris judul dicari di 20 baris pertama tiap lembar.
  const SEMUA = [...Object.values(SPEK).flatMap(k => Object.values(k)), GUDANG, MODAL].map(k => Object.values(k).map(rapi));
  function cariKepala(lembar) {
    let t = { nilai: -1 }; for (const { baris } of lembar) baris.slice(0, 20).forEach((b, i) => { const ada = new Set(b.sel.map(rapi)), nilai = Math.max(...SEMUA.map(k => k.filter(n => ada.has(n)).length / k.length)); if (nilai > t.nilai) t = { nilai, kepala: b, isi: baris.slice(i + 1) }; });
    return t;
  }
  function kenali(kanal, header) {
    const ada = header.map(rapi), hilang = k => Object.values(k).filter(n => !ada.includes(rapi(n))), nilai = k => 1 - hilang(k).length / Object.keys(k).length;
    const calon = [...Object.entries(SPEK[kanal]).map(([jenis, kolom]) => ({ jenis, kolom })), { jenis: 'katalog', kolom: GUDANG, gudang: true }, { jenis: 'modal', kolom: MODAL, gudang: true }].sort((a, b) => nilai(b.kolom) - nilai(a.kolom)), c = calon[0], kurang = hilang(c.kolom);
    if (kurang.length) {
      const lain = Object.keys(SPEK).find(k => k !== kanal && Object.values(SPEK[k]).some(s => !hilang(s).length)); if (lain) throw new Tolak(`Berkas ini berformat ${NAMA[lain]}, bukan ${NAMA[kanal]}. Periksa pilihan toko`);
      if (nilai(c.kolom) < 0.5) throw new Tolak(`Berkas tidak dikenali. Kolom wajib katalog: ${Object.values(SPEK[kanal].katalog).join(', ')}. Yang terbaca: ${header.join(', ').slice(0, 200) || '(kosong)'}`);
      throw new Tolak(`Kolom wajib tidak ada: ${kurang.join(', ')} (berkas ${c.jenis}${c.gudang ? '' : ' ' + NAMA[kanal]})`);
    }
    const dobel = Object.values(c.kolom).find(n => ada.filter(x => x === rapi(n)).length > 1); if (dobel) throw new Tolak(`Kolom ${dobel} ada lebih dari satu`);
    return { ...c, baca: sel => Object.fromEntries(Object.entries(c.kolom).map(([k, n]) => [k, (sel[ada.indexOf(rapi(n))] ?? '').trim()])) };
  }
  /* ---- perlu konfirmasi: yang tidak boleh ditebak program, diputuskan orang ---- */
  // Pertanyaan dengan isi yang sama tidak dibuka lagi setelah dijawab.
  const tanya = (kanal, jenis, kunci, isi, alasan) => { const j = JSON.stringify(isi), a = db.get('SELECT isi FROM konfirmasi WHERE kanal=? AND jenis=? AND kunci=?', kanal, jenis, kunci); if (a?.isi !== j) db.run("INSERT INTO konfirmasi(kanal,jenis,kunci,isi,alasan,status,waktu) VALUES(?,?,?,?,?,'menunggu',?) ON CONFLICT(kanal,jenis,kunci) DO UPDATE SET isi=excluded.isi,alasan=excluded.alasan,status='menunggu',waktu=excluded.waktu", kanal, jenis, kunci, j, alasan, jam()); };
  const beres = (kanal, jenis, kunci) => db.run("UPDATE konfirmasi SET status='selesai' WHERE kanal=? AND jenis=? AND kunci=? AND status='menunggu'", kanal, jenis, kunci);
  const ganda = id => { const l = db.all('SELECT DISTINCT m.kanal,m.harga FROM pemetaan m WHERE m.produk=? ORDER BY m.kanal', id); return new Set(l.map(x => x.kanal)).size > 1 ? l : null; };
  const cariProduk = (kanal, luarSku, sku) => db.get('SELECT p.* FROM pemetaan m JOIN produk p ON p.id=m.produk WHERE m.kanal=? AND m.sku_luar=?', kanal, luarSku) || db.get('SELECT * FROM produk WHERE sku=?', sku);

  function simpanBarang(kanal, r, siapa) {
    const ada = cariProduk(kanal, r.luarSku, r.sku), h = { hasil: ada ? 'diperbarui' : 'dibuat', konflik: [] };
    if (!ada) db.run('INSERT INTO produk(sku,nama,jenis,harga,stok,toko) VALUES(?,?,?,?,?,?)', r.sku, r.nama, 'Impor CSV', r.harga, r.stok, JSON.stringify([kanal]));
    const p = ada || db.get('SELECT * FROM produk WHERE sku=?', r.sku), diTokoLain = ada && (r.ulang || db.get('SELECT 1 FROM pemetaan WHERE produk=? AND kanal!=?', p.id, kanal));
    if (ada) {
      const toko = JSON.parse(p.toko); if (!toko.includes(kanal)) db.run('UPDATE produk SET toko=? WHERE id=?', JSON.stringify([...toko, kanal]), p.id);
      // Harga gudang tidak pernah ditimpa dari berkas.
      if (p.harga !== r.harga) { const i = { sku: p.sku, gudang: p.harga, toko: r.harga }; tanya(kanal, 'harga', r.luarSku, i, 'Harga di toko berbeda dengan gudang'); h.konflik.push({ jenis: 'harga', ...i }); } else beres(kanal, 'harga', r.luarSku);
      if (r.stok === p.stok || (!r.gudang && r.stok === dijual(p))) beres(kanal, 'stok', r.luarSku);
      else if (diTokoLain && !r.gudang) { const i = { sku: p.sku, gudang: p.stok, toko: r.stok }; tanya(kanal, 'stok', r.luarSku, i, 'Stok di toko berbeda dengan gudang, dan barang ini dijual di lebih dari satu tempat'); h.konflik.push({ jenis: 'stok', ...i }); }
      else { X.ubahStok(p.sku, r.stok - p.stok, siapa); h.stokBerubah = { sku: p.sku, dari: p.stok, ke: r.stok }; beres(kanal, 'stok', r.luarSku); }
    }
    if (!db.get('SELECT 1 FROM pemetaan WHERE kanal=? AND sku_luar=?', kanal, r.luarSku)) X.petakan({ kanal, skuLuar: r.luarSku, sku: p.sku }, siapa);
    db.run('UPDATE pemetaan SET harga=? WHERE kanal=? AND sku_luar=?', r.harga, kanal, r.luarSku); beres(kanal, 'lengkapi', r.luarSku);
    const g = ganda(p.id); if (g) h.ganda = { sku: p.sku, toko: g }; return h;
  }
  function katalog(kanal, s, baris, siapa) {
    const h = { bersih: 0, dibuat: 0, diperbarui: 0, perluKonfirmasi: [], konflik: [], skuGanda: [], stokBerubah: [], gagal: [] }, dilihat = new Set(), skuDilihat = new Set();
    for (const { no, sel } of baris) {
      const b = s.baca(sel);
      try {
        db.titik(() => {
          const sku = teks(b.sku, 'SKU', 80), luarSku = s.kolom.luarSku ? teks(b.luarSku, 'SKU ID', 80) : sku, nama = teks(b.varian ? `${b.nama}, ${b.varian}` : b.nama, 'Nama', 200);
          const harga = angka(b.harga, 'Harga'), stok = angka(b.stok, 'Stok'); if (harga !== null) bulat(harga, 1, 'Harga'); if (stok !== null) bulat(stok, 0, 'Stok');
          if (dilihat.has(luarSku)) throw new Tolak('SKU duplikat di berkas ini'); dilihat.add(luarSku);
          const r = { sku, luarSku, nama, harga, stok, gudang: !!s.gudang, ulang: skuDilihat.has(sku) }; skuDilihat.add(sku);
          if (harga === null || stok === null) { const alasan = [harga === null && 'Harga kosong', stok === null && 'Stok kosong'].filter(Boolean).join(', '); tanya(kanal, 'lengkapi', luarSku, r, alasan); h.perluKonfirmasi.push({ baris: no, sku, alasan }); return; }
          const x = simpanBarang(kanal, r, siapa); h[x.hasil]++; h.bersih++; h.konflik.push(...x.konflik.map(k => ({ baris: no, ...k }))); if (x.ganda) h.skuGanda.push(x.ganda); if (x.stokBerubah) h.stokBerubah.push(x.stokBerubah);
        });
      } catch (e) { if (!(e instanceof Tolak)) throw e; h.gagal.push({ baris: no, sku: b.sku, alasan: e.message }); }
    }
    return h;
  }
  function modal(s, baris, siapa) {
    const h = { disimpan: 0, gagal: [] }, dilihat = new Set();
    for (const { no, sel } of baris) { const b = s.baca(sel); try { const sku = teks(b.sku, 'SKU', 80), n = wajibAngka(b.modal, 0, 'Harga modal'); if (dilihat.has(sku)) throw new Tolak('SKU duplikat di berkas ini'); dilihat.add(sku); X.ubahModal(sku, n, false, siapa); h.disimpan++; } catch (e) { if (!(e instanceof Tolak)) throw e; h.gagal.push({ baris: no, sku: b.sku, alasan: e.message }); } }
    return h;
  }
  /* ---- pesanan ---- */
  // Dipanggil dari _masukkan, jadi semua pemeriksaan harus selesai sebelum ada yang ditulis.
  function simpanPesanan(kanal, d) {
    const { status, dibuat, total, potong } = d.impor, batal = status === 'Dibatalkan', terbuka = status === 'Perlu dikirim', g = new Map();
    for (const b of d.barang) { const p = cariProduk(kanal, b.skuLuar, b.sku); if (!p) { if (batal) continue; throw new Tolak(`SKU toko ${b.skuLuar} belum dihubungkan`); } const x = g.get(p.id) || { p, jumlah: 0, nilai: 0 }; x.jumlah += b.jumlah; x.nilai += b.nilai; g.set(p.id, x); }
    if (terbuka && potong) for (const { p, jumlah } of g.values()) if (p.stok - p.dipesan < jumlah) throw new Tolak(`Stok ${p.nama} tersisa ${p.stok - p.dipesan}`, 409);
    const nomor = X.nomorBaru(kanal), { lastInsertRowid: id } = db.run('INSERT INTO pesanan(nomor,kanal,luar,pembeli,total,status,bayar,dibuat,rincian) VALUES(?,?,?,?,?,?,?,?,?)', nomor, kanal, d.id, d.pembeli, total, status, batal ? 'Diurus marketplace' : 'Lunas', dibuat, JSON.stringify(d.barang)), kurang = [];
    for (const { p, jumlah, nilai } of g.values()) {
      db.run('INSERT INTO barang VALUES(?,?,?,?)', id, p.id, jumlah, Math.round(nilai / jumlah)); if (batal) continue; X.catatModal(id, p);
      // Bila stok katalog sudah dikurangi pesanan ini, yang belum dikirim tetap ada di gudang: stok dan dipesan naik bersama.
      if (terbuka) db.run('UPDATE produk SET stok=stok+?,dipesan=dipesan+? WHERE id=?', potong ? 0 : jumlah, jumlah, p.id);
      else if (potong) { const n = Math.min(jumlah, p.stok - p.dipesan); db.run('UPDATE produk SET stok=stok-? WHERE id=?', n, p.id); if (n < jumlah) { kurang.push({ pesanan: d.id, sku: p.sku, jumlah, kurang: jumlah - n }); tanya(kanal, 'stok kurang', `${d.id}|${p.sku}`, { sku: p.sku, pesanan: d.id, jumlah, kurang: jumlah - n }, 'Pesanan sudah terjual, tetapi stok gudang tidak cukup'); } }
      antreSinkron(p.id);
    }
    catat(kanal, `Pesanan ${nomor} (${d.id}) diimpor, ${status.toLowerCase()}`); return kurang;
  }
  // Pesanan sudah ada: hanya status yang maju yang diikuti. Berkas lama tidak memundurkan status.
  function ikutiStatus(o, status) {
    const URUT = ['Perlu dikirim', 'Dikirim', 'Selesai']; if (o.status === status) return 'duplikat';
    if (status === 'Dibatalkan' && o.status === 'Perlu dikirim') { X._lepas(o, o.kanal, 'dibatalkan di marketplace'); db.run("UPDATE pesanan SET bayar='Diurus marketplace' WHERE id=?", o.id); return 'diperbarui'; }
    const dari = URUT.indexOf(o.status), ke = URUT.indexOf(status);
    if (dari >= 0 && ke >= 0) {
      if (ke < dari) return 'duplikat'; if (dari === 0) for (const b of db.all('SELECT * FROM barang WHERE pesanan=?', o.id)) { db.run('UPDATE produk SET stok=stok-?,dipesan=dipesan-? WHERE id=?', b.jumlah, b.jumlah, b.produk); antreSinkron(b.produk); }
      db.run('UPDATE pesanan SET status=? WHERE id=?', status, o.id); catat(o.kanal, `${o.nomor} menjadi ${status.toLowerCase()} dari berkas impor`); return 'diperbarui';
    }
    tanya(o.kanal, 'status beda', o.luar, { pesanan: o.luar, gudang: o.status, toko: status }, 'Status di berkas tidak cocok dengan catatan kita'); return 'perluDicek';
  }
  function pesanan(kanal, s, baris, siapa, potong) {
    const h = { pesananBaru: 0, selesai: 0, dibatalkan: 0, belumSelesai: 0, duplikat: 0, diperbarui: 0, perluDicek: 0, tertahan: [], stokKurang: [], gagal: [] }, g = new Map();
    for (const { no, sel } of baris) { const b = s.baca(sel); if (!b.id) h.gagal.push({ baris: no, sku: b.sku, alasan: 'ID Pesanan wajib diisi' }); else g.set(b.id, [...(g.get(b.id) || []), { no, ...b }]); }
    for (const [id, l] of g) try {
      db.titik(() => {
        teks(id, 'ID Pesanan', 60); const status = STATUS[rapi(l[0].status)]; if (!status) throw new Tolak(/belum.*bayar|unpaid/i.test(l[0].status) ? 'Belum dibayar. Impor lagi setelah dibayar' : `Status tidak dikenal: ${l[0].status.slice(0, 40) || '(kosong)'}`); if (l.some(b => STATUS[rapi(b.status)] !== status)) throw new Tolak('Status berbeda-beda dalam satu pesanan');
        const ada = db.get('SELECT * FROM pesanan WHERE kanal=? AND luar=?', kanal, id); if (ada) { h[ikutiStatus(ada, status)]++; return; }
        const barang = l.map(b => { const sku = b.sku || b.luarSku; teks(sku, 'SKU', 80); const jumlah = wajibAngka(b.jumlah, 1, 'Jumlah'), nilai = s.kolom.nilai ? wajibAngka(b.nilai, 0, s.kolom.nilai) : wajibAngka(b.harga, 0, 'Harga') * jumlah; return { skuLuar: b.luarSku || sku, sku, nama: [b.nama, b.varian].filter(Boolean).join(', '), jumlah, nilai }; });
        const d = { id, versi: 0, status: 'baru', pembeli: 'Pembeli ' + NAMA[kanal], barang, impor: { status, dibuat: status === 'Dibatalkan' && !l[0].waktu ? jam() : tanggal(l[0].waktu), total: barang.reduce((n, b) => n + b.nilai, 0), potong } };
        db.run('DELETE FROM tertahan WHERE kanal=? AND luar=?', kanal, id); // isi dari berkas lebih baru
        if (X._masukkan(kanal, d, k => h.stokKurang.push(...k)) === 'tertahan') h.tertahan.push({ pesanan: id, alasan: db.get('SELECT alasan FROM tertahan WHERE kanal=? AND luar=?', kanal, id).alasan });
        else { h.pesananBaru++; h[{ Selesai: 'selesai', Dibatalkan: 'dibatalkan' }[status] || 'belumSelesai']++; }
      });
    } catch (e) { if (!(e instanceof Tolak)) throw e; h.gagal.push({ baris: l[0].no, pesanan: id, alasan: e.message }); }
    return h;
  }
  /* ---- settlement ---- */
  const simpanSettlement = (kanal, id, r) => db.run('INSERT INTO settlement VALUES(?,?,?,?,?,?) ON CONFLICT(kanal,luar) DO UPDATE SET fee=excluded.fee,voucher=excluded.voucher,payout=excluded.payout,waktu=excluded.waktu', kanal, id, r.fee, r.voucher, r.payout, jam());
  function settlement(kanal, s, baris) {
    const h = { tercatat: 0, duplikat: 0, berbeda: [], tanpaPesanan: [], gagal: [] }, dilihat = new Set();
    for (const { no, sel } of baris) {
      const b = s.baca(sel);
      try {
        const id = teks(b.id, 'ID Pesanan', 60), r = { fee: wajibAngka(b.fee, 0, 'Fee Terpotong'), voucher: wajibAngka(b.voucher, 0, 'Voucher Penjual'), payout: wajibAngka(b.payout, -Number.MAX_SAFE_INTEGER, 'Payout Akhir') };
        if (dilihat.has(id)) throw new Tolak('ID Pesanan ini ada lebih dari satu di berkas'); dilihat.add(id);
        const lama = db.get('SELECT fee,voucher,payout FROM settlement WHERE kanal=? AND luar=?', kanal, id);
        if (lama && ['fee', 'voucher', 'payout'].every(k => lama[k] === r[k])) { h.duplikat++; continue; }
        if (lama) { tanya(kanal, 'settlement beda', id, { pesanan: id, lama: { ...lama }, baru: r }, 'Settlement berbeda dari yang sudah tercatat'); h.berbeda.push({ baris: no, pesanan: id }); continue; }
        simpanSettlement(kanal, id, r); h.tercatat++; if (!db.get('SELECT 1 FROM pesanan WHERE kanal=? AND luar=?', kanal, id)) h.tanpaPesanan.push(id);
      } catch (e) { if (!(e instanceof Tolak)) throw e; h.gagal.push({ baris: no, pesanan: b.id, alasan: e.message }); }
    }
    return h;
  }
  const BATAL = Symbol('periksa');
  return {
    _pesananImpor: simpanPesanan,
    // coba=true: dihitung penuh lalu dibatalkan, supaya orang bisa melihat hasilnya sebelum mengimpor.
    imporCsv({ kanal, csv, excel, coba = false, stokSudahDikurangi = false }, siapa) {
      cekToko(kanal); const { kepala, isi: baris } = cariKepala(excel ? bacaExcel(Buffer.from(String(excel), 'base64'), Tolak) : [{ baris: uraiCsv(String(csv || '')) }]); if (!kepala) throw new Tolak('Berkas ini kosong');
      const s = kenali(kanal, kepala.sel); if (baris.length > MAKS) throw new Tolak(`Maksimal ${MAKS} baris per berkas`); let h;
      try {
        db.tx(() => {
          h = { kanal, jenis: s.jenis, coba: coba === true, totalBaris: baris.length, ...(s.jenis === 'katalog' ? katalog(kanal, s, baris, siapa) : s.jenis === 'modal' ? modal(s, baris, siapa) : s.jenis === 'pesanan' ? pesanan(kanal, s, baris, siapa, stokSudahDikurangi !== true) : settlement(kanal, s, baris)) };
          catat(siapa, `Impor ${s.jenis} ${kanal}: ${baris.length} baris, ${h.gagal.length} ditolak`); if (coba === true) throw BATAL;
        });
      } catch (e) { if (e !== BATAL) throw e; }
      return h;
    },
    daftarImpor() {
      const uang = db.all("SELECT o.kanal,o.luar,o.status,o.total,s.fee,s.voucher,s.payout FROM pesanan o LEFT JOIN settlement s ON s.kanal=o.kanal AND s.luar=o.luar WHERE o.kanal!='wa' AND o.luar IS NOT NULL AND (o.rincian IS NOT NULL OR s.luar IS NOT NULL) UNION ALL SELECT s.kanal,s.luar,NULL,NULL,s.fee,s.voucher,s.payout FROM settlement s WHERE NOT EXISTS(SELECT 1 FROM pesanan o WHERE o.kanal=s.kanal AND o.luar=s.luar) ORDER BY 1,2 LIMIT 500");
      return {
        konfirmasi: db.all("SELECT * FROM konfirmasi WHERE status='menunggu' ORDER BY id").map(k => ({ ...k, isi: JSON.parse(k.isi) })),
        skuGanda: db.all('SELECT id,sku,nama,harga,stok FROM produk WHERE id IN(SELECT produk FROM pemetaan GROUP BY produk HAVING COUNT(DISTINCT kanal)>1 AND COUNT(harga)>0) ORDER BY sku').map(({ id, ...p }) => ({ ...p, toko: ganda(id) })),
        settlement: uang.map(u => { const selisih = u.payout === null || u.total === null ? null : u.payout - (u.total - u.fee - u.voucher); return { ...u, selisih, ket: u.status === null ? 'Pesanannya belum diimpor' : u.payout === null ? (u.status === 'Dibatalkan' ? 'Dibatalkan, tidak ada settlement' : 'Belum ada settlement') : u.status === 'Dibatalkan' ? 'Dibatalkan tetapi ada settlement, perlu dicek' : selisih ? 'Ada selisih' : 'Cocok' }; })
      };
    },
    putuskan(id, b, siapa) {
      return db.tx(() => {
        const k = db.get("SELECT * FROM konfirmasi WHERE id=? AND status='menunggu'", id); if (!k) throw new Tolak('Sudah diputuskan atau tidak ditemukan', 404); const i = JSON.parse(k.isi), pilih = (...l) => { if (!l.includes(b.pilih)) throw new Tolak('Pilih salah satu'); return b.pilih; };
        if (k.jenis === 'lengkapi') simpanBarang(k.kanal, { ...i, harga: i.harga ?? bulat(b.harga, 1, 'Harga'), stok: i.stok ?? bulat(b.stok, 0, 'Stok') }, siapa);
        else if (k.jenis === 'harga') { if (pilih('gudang', 'toko') === 'toko') db.run('UPDATE produk SET harga=? WHERE sku=?', i.toko, i.sku); }
        else if (k.jenis === 'stok') { if (pilih('gudang', 'toko') === 'toko') { const s = i.toko - db.get('SELECT stok FROM produk WHERE sku=?', i.sku).stok; if (s) X.ubahStok(i.sku, s, siapa); } }
        else if (k.jenis === 'settlement beda') { if (pilih('lama', 'baru') === 'baru') simpanSettlement(k.kanal, i.pesanan, i.baru); }
        db.run("UPDATE konfirmasi SET status='selesai' WHERE id=?", id); catat(siapa, `Konfirmasi ${k.jenis} ${k.kanal} ${k.kunci}${b.pilih ? ': pakai ' + b.pilih : ''}`);
      });
    }
  };
};
