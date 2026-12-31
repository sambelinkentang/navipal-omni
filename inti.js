// Aturan bisnis. Perubahan stok selalu di dalam satu transaksi bersama perubahan statusnya.
'use strict';
const pasangImpor = require('./impor'), pasangUntung = require('./untung');
const { randomBytes, scryptSync, timingSafeEqual, createHash } = require('node:crypto');
class Tolak extends Error { constructor(m, kode = 400) { super(m); this.kode = kode; } }
const PERAN = ['Pemilik', 'Admin', 'Gudang', 'Layanan pelanggan', 'Konten'];
const rp = n => 'Rp' + n.toLocaleString('id-ID');
const hash = t => createHash('sha256').update(t).digest('hex');
const sandiBaru = s => { const g = randomBytes(16); return g.toString('hex') + ':' + scryptSync(s, g, 32).toString('hex'); };
const sandiCocok = (s, v) => { const [g, h] = v.split(':'); return timingSafeEqual(scryptSync(s, Buffer.from(g, 'hex'), 32), Buffer.from(h, 'hex')); };
const PALSU = sandiBaru(randomBytes(8).toString('hex'));
const bulat = (v, min, nama) => { if (!Number.isSafeInteger(v) || v < min) throw new Tolak(`${nama} harus bilangan bulat, minimal ${min}`); return v; };
const teks = (v, nama, maks = 200) => { if (typeof v !== 'string' || !v.trim()) throw new Tolak(nama + ' wajib diisi'); if (v.length > maks) throw new Tolak(`${nama} maksimal ${maks} huruf`); return v.trim(); };
module.exports = (db, luar, jam = Date.now) => {
  const catat = (siapa, apa) => db.run('INSERT INTO catatan(waktu,siapa,apa) VALUES(?,?,?)', jam(), siapa, apa);
  const sekali = (sumber, kunci) => db.run('INSERT OR IGNORE INTO kejadian VALUES(?,?,?)', sumber, String(kunci), jam()).changes === 1;
  const ambil = nomor => db.get('SELECT * FROM pesanan WHERE nomor=?', nomor) || (() => { throw new Tolak('Pesanan tidak ditemukan', 404); })();
  const isi = o => db.all('SELECT b.*,p.nama,p.sku FROM barang b JOIN produk p ON p.id=b.produk WHERE b.pesanan=?', o.id);
  // Angka yang ditampilkan di marketplace: stok dikurangi pesanan terbuka dan stok cadangan.
  const dijual = p => Math.max(0, p.stok - p.dipesan - p.cadangan);
  function antreSinkron(id) { const p = db.get('SELECT * FROM produk WHERE id=?', id); db.run("UPDATE pemetaan SET jumlah=?,status='menunggu',alasan=NULL,coba=0,berikut=0,waktu=? WHERE produk=?", dijual(p), jam(), id); }
  const produk = sku => db.get('SELECT * FROM produk WHERE sku=?', String(sku)) || (() => { throw new Tolak('Produk tidak ditemukan', 404); })();
  const TOKO = ['shopee', 'tiktok', 'tokopedia'], cekToko = k => { if (!TOKO.includes(k)) throw new Tolak('Pilih marketplace'); return k; };
  async function kabari(telepon, t) {
    if (!telepon) return;
    let s; try { s = await luar.wa.kirim(telepon, t); } catch (e) { s = 'gagal: ' + e.message; }
    db.run("INSERT INTO pesan(telepon,arah,isi,status,waktu) VALUES(?,'keluar',?,?,?)", telepon, t, s, jam());
  }
  const X = {
    Tolak, PERAN, hash,
    /* ---- pengguna ---- */
    tambahPengguna(nama, sandi, peran, siapa = 'sistem') {
      nama = teks(nama, 'Nama', 40); if (typeof sandi !== 'string' || sandi.length < 10) throw new Tolak('Sandi minimal 10 huruf'); if (!PERAN.includes(peran)) throw new Tolak('Peran tidak dikenal');
      if (db.get('SELECT 1 FROM pengguna WHERE nama=?', nama)) throw new Tolak('Nama sudah dipakai', 409);
      db.run('INSERT INTO pengguna(nama,sandi,peran) VALUES(?,?,?)', nama, sandiBaru(sandi), peran); catat(siapa, `Menambah pengguna ${nama} (${peran})`);
    },
    ubahPengguna(id, { peran, aktif }, oleh) {
      db.tx(() => {
        const u = db.get('SELECT * FROM pengguna WHERE id=?', id); if (!u) throw new Tolak('Pengguna tidak ditemukan', 404);
        if (!PERAN.includes(peran) || typeof aktif !== 'boolean') throw new Tolak('Isian tidak lengkap');
        db.run('UPDATE pengguna SET peran=?,aktif=? WHERE id=?', peran, +aktif, id);
        if (!db.get("SELECT 1 FROM pengguna WHERE peran='Pemilik' AND aktif=1")) throw new Tolak('Harus ada minimal satu Pemilik aktif');
        if (!aktif) db.run('DELETE FROM sesi WHERE pengguna=?', id);
        catat(oleh, `Mengubah ${u.nama}: ${peran}, ${aktif ? 'aktif' : 'nonaktif'}`);
      });
    },
    masuk(nama, sandi) {
      const u = db.get('SELECT * FROM pengguna WHERE nama=?', String(nama || '')), ok = sandiCocok(String(sandi || '').slice(0, 200), u ? u.sandi : PALSU);
      if (!u || !ok || !u.aktif) throw new Tolak('Nama atau sandi salah', 401);
      const t = randomBytes(32).toString('base64url'); db.run('DELETE FROM sesi WHERE habis<?', jam()); db.run('INSERT INTO sesi VALUES(?,?,?)', hash(t), u.id, jam() + 12 * 36e5); catat(u.nama, 'Masuk'); return t;
    },
    siapa: t => t ? db.get('SELECT u.id,u.nama,u.peran FROM sesi s JOIN pengguna u ON u.id=s.pengguna WHERE s.token=? AND s.habis>? AND u.aktif=1', hash(t), jam()) : undefined,
    keluar: t => db.run('DELETE FROM sesi WHERE token=?', hash(t)),
    /* ---- stok ---- */
    ubahStok(sku, selisih, siapa) {
      if (!Number.isSafeInteger(selisih) || !selisih) throw new Tolak('Selisih stok harus bilangan bulat selain 0');
      return db.tx(() => { const p = db.get('SELECT * FROM produk WHERE sku=?', sku); if (!p) throw new Tolak('Produk tidak ditemukan', 404); if (p.stok + selisih < p.dipesan) throw new Tolak(`Stok tidak boleh di bawah jumlah dipesan (${p.dipesan})`, 409); db.run('UPDATE produk SET stok=stok+? WHERE id=?', selisih, p.id); antreSinkron(p.id); catat(siapa, `Stok ${sku} ${selisih > 0 ? '+' : ''}${selisih}`); return p.stok + selisih; });
    },
    tambahVarian(sku, { nama, kode, harga }, siapa) {
      nama = teks(nama, 'Nama varian', 60); kode = teks(kode, 'Kode varian', 20).toUpperCase(); if (!/^[A-Z0-9-]+$/.test(kode)) throw new Tolak('Kode varian hanya huruf, angka, dan tanda hubung');
      return db.tx(() => { const p = produk(sku); if (p.induk) throw new Tolak('Varian tidak bisa punya varian lagi'); const baru = `${p.sku}-${kode}`; if (db.get('SELECT 1 FROM produk WHERE sku=?', baru)) throw new Tolak('Varian itu sudah ada', 409); db.run('INSERT INTO produk(sku,nama,jenis,harga,stok,toko,batas,induk,varian) VALUES(?,?,?,?,0,?,?,?,?)', baru, `${p.nama}, ${nama}`, p.jenis, harga === undefined ? p.harga : bulat(harga, 1, 'Harga'), p.toko, p.batas, p.id, nama); catat(siapa, `Menambah varian ${baru}`); return { sku: baru }; });
    },
    ubahCadangan(sku, n, siapa) { bulat(n, 0, 'Stok cadangan'); db.tx(() => { const p = produk(sku); db.run('UPDATE produk SET cadangan=? WHERE id=?', n, p.id); antreSinkron(p.id); catat(siapa, `Stok cadangan ${sku}: ${n}`); }); },
    /* ---- marketplace ---- */
    petakan({ kanal, skuLuar, sku }, siapa) {
      cekToko(kanal); skuLuar = teks(skuLuar, 'SKU toko', 80);
      db.tx(() => { const p = produk(sku); db.run("INSERT INTO pemetaan(kanal,sku_luar,produk) VALUES(?,?,?) ON CONFLICT(kanal,sku_luar) DO UPDATE SET produk=excluded.produk", kanal, skuLuar, p.id); antreSinkron(p.id); catat(siapa, `SKU ${kanal} ${skuLuar} dihubungkan ke ${sku}`); });
      // Pesanan yang tadinya tertahan karena SKU ini langsung dicoba lagi.
      for (const t of db.all('SELECT * FROM tertahan WHERE kanal=?', kanal)) if (JSON.parse(t.isi).barang.some(b => b.skuLuar === skuLuar)) X.cobaLagi(t.id, siapa);
    },
    // Pesanan marketplace sudah terjadi, jadi tidak boleh hilang: yang belum bisa diproses disimpan di 'tertahan'.
    terimaToko(kanal, d) {
      cekToko(kanal); const luarId = teks(d?.id, 'Nomor pesanan toko', 60), v = bulat(d.versi, 0, 'Versi'); if (!['baru', 'batal'].includes(d.status) || !Array.isArray(d.barang)) throw new Tolak('Isi pesanan toko tidak lengkap');
      return db.tx(() => {
        const lama = db.get('SELECT versi FROM versi WHERE kanal=? AND luar=?', kanal, luarId); if (lama && lama.versi >= v) return 'dilewati'; // kabar ganda atau datang terlambat
        db.run('INSERT INTO versi VALUES(?,?,?) ON CONFLICT(kanal,luar) DO UPDATE SET versi=excluded.versi', kanal, luarId, v);
        const ada = db.get('SELECT * FROM pesanan WHERE kanal=? AND luar=?', kanal, luarId);
        if (d.status === 'batal') {
          db.run('DELETE FROM tertahan WHERE kanal=? AND luar=?', kanal, luarId); if (!ada) return 'dilewati';
          if (['Menunggu bayar', 'Perlu dikirim'].includes(ada.status)) { X._lepas(ada, kanal, 'dibatalkan di marketplace'); db.run("UPDATE pesanan SET bayar='Diurus marketplace' WHERE id=?", ada.id); return 'dibatalkan'; }
          if (ada.status !== 'Dibatalkan') catat(kanal, `${ada.nomor} dibatalkan di marketplace padahal ${ada.status.toLowerCase()}, perlu dicek`); return 'perlu dicek';
        }
        return ada ? 'dilewati' : X._masukkan(kanal, d);
      });
    },
    _masukkan(kanal, d, kurang = () => { }) {
      try {
        if (d.impor) { kurang(X._pesananImpor(kanal, d)); db.run('DELETE FROM tertahan WHERE kanal=? AND luar=?', kanal, d.id); return 'masuk'; }
        const barang = d.barang.map(b => { const m = db.get('SELECT p.sku FROM pemetaan m JOIN produk p ON p.id=m.produk WHERE m.kanal=? AND m.sku_luar=?', kanal, String(b?.skuLuar)); if (!m) throw new Tolak(`SKU toko ${b?.skuLuar} belum dihubungkan`); return { sku: m.sku, jumlah: b.jumlah }; });
        X.buatPesanan({ kanal, luar: d.id, pembeli: d.pembeli || 'Pembeli ' + kanal, barang, lunas: true }, kanal); db.run('DELETE FROM tertahan WHERE kanal=? AND luar=?', kanal, d.id); return 'masuk';
      } catch (e) { if (!(e instanceof Tolak)) throw e; db.run('INSERT INTO tertahan(kanal,luar,isi,alasan,waktu) VALUES(?,?,?,?,?) ON CONFLICT(kanal,luar) DO UPDATE SET alasan=excluded.alasan', kanal, d.id, JSON.stringify(d), e.message, jam()); return 'tertahan'; }
    },
    // Webhook Shopee/TikTok: STUB yang menolak aman tanpa kunci nyata (lihat sambungan.js `toko.sah`). Format
    // payload asli belum diverifikasi, jadi bila suatu saat rahasianya diisi, ini HANYA mencatat kedatangan --
    // belum memproses pesanan/stok sungguhan. Lihat README "Belum terbukti atau belum ada".
    async kabarToko(kanal, h) {
      cekToko(kanal);
      if (!luar.toko.sah(kanal, h)) throw new Tolak('Tidak sah', 401);
      catat(kanal, 'Webhook diterima, belum diproses (format payload asli belum diverifikasi)');
    },
    cobaLagi(id, siapa) { return db.tx(() => { const t = db.get('SELECT * FROM tertahan WHERE id=?', id); if (!t) throw new Tolak('Pesanan ini sudah tidak tertahan', 404); const h = X._masukkan(t.kanal, JSON.parse(t.isi)); if (h === 'masuk') catat(siapa, `Pesanan ${t.kanal} ${t.luar} berhasil diproses`); return { hasil: h, alasan: db.get('SELECT alasan FROM tertahan WHERE id=?', id)?.alasan }; }); },
    async jalankanSinkron(maks = 50) {
      let ok = 0, gagal = 0;
      for (const m of db.all("SELECT * FROM pemetaan WHERE status IN('menunggu','gagal') AND coba<6 AND berikut<=? ORDER BY waktu LIMIT ?", jam(), maks)) {
        let salah = null; try { await luar.toko.setStok(m.kanal, m.sku_luar, m.jumlah); } catch (e) { salah = e.message; }
        // Hanya ditandai bila angkanya belum berubah lagi selagi dikirim.
        if (salah) { gagal++; db.run("UPDATE pemetaan SET status='gagal',alasan=?,coba=coba+1,berikut=? WHERE id=? AND jumlah=? AND waktu=?", salah, jam() + 6e4 * 2 ** m.coba, m.id, m.jumlah, m.waktu); }
        else { ok++; db.run("UPDATE pemetaan SET status='sama',alasan=NULL,coba=0 WHERE id=? AND jumlah=? AND waktu=?", m.id, m.jumlah, m.waktu); }
      }
      return { ok, gagal };
    },
    ulangiSinkron(id, siapa) { if (!db.run("UPDATE pemetaan SET status='menunggu',coba=0,berikut=0 WHERE id=?", id).changes) throw new Tolak('Hubungan SKU tidak ditemukan', 404); catat(siapa, 'Mengulang kirim stok'); },
    // Jaring pengaman bila kabar dari marketplace hilang: tarik daftar pesanan dan bandingkan angka stok.
    async cekUlang(siapa = 'otomatis') {
      const h = { pesananDitemukan: 0, tertahan: 0, stokBeda: 0, gagal: [] };
      for (const k of TOKO) try {
        for (const d of await luar.toko.pesanan(k)) { const r = X.terimaToko(k, d); if (r === 'masuk') h.pesananDitemukan++; if (r === 'tertahan') h.tertahan++; }
        const s = await luar.toko.stok(k); for (const m of db.all("SELECT * FROM pemetaan WHERE kanal=? AND status='sama'", k)) if (s[m.sku_luar] !== m.jumlah) { h.stokBeda++; db.run("UPDATE pemetaan SET status='menunggu',coba=0,berikut=0 WHERE id=?", m.id); }
      } catch (e) { h.gagal.push(`${k}: ${e.message}`); }
      catat(siapa, `Cek ulang: ${h.pesananDitemukan} pesanan ditemukan, ${h.stokBeda} stok berbeda`); return h;
    },
    masalah: () => ({ resi: db.all("SELECT nomor,pembeli,mulai_resi FROM pesanan WHERE status='Membuat resi' AND mulai_resi<?", jam() - 12e4), tertahan: db.all('SELECT * FROM tertahan ORDER BY id').map(t => ({ ...t, isi: JSON.parse(t.isi) })), sinkron: db.all("SELECT m.*,p.sku,p.nama FROM pemetaan m JOIN produk p ON p.id=m.produk WHERE m.status='gagal' ORDER BY m.waktu"), belumTerhubung: db.all('SELECT * FROM produk').flatMap(p => JSON.parse(p.toko).filter(k => !db.get('SELECT 1 FROM pemetaan WHERE produk=? AND kanal=?', p.id, k) && !db.get('SELECT 1 FROM produk WHERE induk=?', p.id)).map(kanal => ({ sku: p.sku, nama: p.nama, kanal }))) }),
    menipis: () => db.all('SELECT sku,nama,stok-dipesan AS tersedia,batas FROM produk WHERE stok-dipesan<=batas ORDER BY tersedia'),
    /* ---- pesanan ---- */
    nomorBaru: kanal => `${{ wa: 'WA', shopee: 'SP', tiktok: 'TT', tokopedia: 'TP' }[kanal]}-${randomBytes(5).toString('hex').toUpperCase()}`,
    buatPesanan({ kanal, luar: idLuar = null, pembeli, telepon = null, barang, lunas = false }, siapa = 'sistem') {
      pembeli = teks(pembeli, 'Nama pembeli', 80); if (!Array.isArray(barang) || !barang.length || barang.length > 50) throw new Tolak('Barang wajib diisi');
      if (!['wa', 'shopee', 'tiktok', 'tokopedia'].includes(kanal)) throw new Tolak('Kanal tidak dikenal');
      return db.tx(() => {
        if (idLuar) { const ada = db.get('SELECT * FROM pesanan WHERE kanal=? AND luar=?', kanal, idLuar); if (ada) return { ...ada, ganda: true }; }
        if (kanal === 'wa' && telepon && db.get("SELECT COUNT(*) n FROM pesanan WHERE telepon=? AND status='Menunggu bayar'", telepon).n >= 3) throw new Tolak('Masih ada 3 pesanan yang belum dibayar', 409);
        const g = new Map(); for (const b of barang) if (!b || typeof b.sku !== 'string') throw new Tolak('Barang tidak lengkap'); else g.set(b.sku, (g.get(b.sku) || 0) + bulat(b.jumlah, 1, 'Jumlah'));
        const l = [...g].map(([sku, jumlah]) => { const p = db.get('SELECT * FROM produk WHERE sku=?', String(sku)); if (!p) throw new Tolak(`Produk ${sku} tidak ditemukan`, 404); if (p.stok - p.dipesan < jumlah) throw new Tolak(`Stok ${p.nama} tersisa ${p.stok - p.dipesan}`, 409); return { p, jumlah }; });
        const total = l.reduce((n, x) => n + x.p.harga * x.jumlah, 0), nomor = X.nomorBaru(kanal);
        const { lastInsertRowid: id } = db.run('INSERT INTO pesanan(nomor,kanal,luar,pembeli,telepon,total,status,bayar,dibuat) VALUES(?,?,?,?,?,?,?,?,?)', nomor, kanal, idLuar, pembeli, telepon, total, lunas ? 'Perlu dikirim' : 'Menunggu bayar', lunas ? 'Lunas' : 'Belum', jam());
        for (const { p, jumlah } of l) { db.run('INSERT INTO barang VALUES(?,?,?,?)', id, p.id, jumlah, p.harga); X.catatModal(id, p); db.run('UPDATE produk SET dipesan=dipesan+? WHERE id=?', jumlah, p.id); antreSinkron(p.id); }
        catat(siapa, `Pesanan ${nomor} masuk, ${rp(total)}`); return ambil(nomor);
      });
    },
    async tagih(nomor, cara, siapa) {
      if (!['qris', 'va'].includes(cara)) throw new Tolak('Cara bayar tidak dikenal');
      const o = ambil(nomor); if (o.status !== 'Menunggu bayar') throw new Tolak('Pesanan ini tidak menunggu pembayaran', 409); if (o.tagihan) return JSON.parse(o.tagihan);
      let t; try { t = await luar.bayar.buat(o, cara); } catch (e) { throw new Tolak(e.message, 502); }
      // Pesanan bisa saja dibatalkan selagi tagihan dibuat; jangan minta pembeli membayar pesanan batal.
      if (!db.run("UPDATE pesanan SET tagihan=? WHERE id=? AND status='Menunggu bayar' AND tagihan IS NULL", JSON.stringify(t), o.id).changes) throw new Tolak('Pesanan sudah berubah, muat ulang', 409); catat(siapa, `Tagihan ${cara} untuk ${nomor}`);
      await kabari(o.telepon, `Pesanan ${nomor}, total ${rp(o.total)}. ${t.qr ? 'Bayar dengan QRIS: ' + t.qr : 'Bayar ke virtual account: ' + t.va}`); return t;
    },
    async kabarBayar(b) {
      if (!luar.bayar.sah(b)) throw new Tolak('Tanda tangan tidak sah', 401);
      const st = b.transaction_status, lunas = st === 'settlement' || (st === 'capture' && (b.fraud_status || 'accept') === 'accept'), gugur = ['expire', 'cancel', 'deny', 'failure'].includes(st);
      const hasil = db.tx(() => {
        const o = ambil(String(b.order_id)); if (Number(b.gross_amount) !== o.total) throw new Tolak('Nilai pembayaran tidak sama dengan pesanan', 409);
        if (!lunas && !gugur) return null; if (!sekali('bayar', `${o.nomor}:${lunas ? 'lunas' : 'gugur'}`)) return null;
        if (lunas && o.bayar === 'Belum') {
          if (o.status === 'Dibatalkan') { db.run("UPDATE pesanan SET bayar='Perlu refund' WHERE id=?", o.id); catat('pembayaran', `${o.nomor} dibayar setelah dibatalkan, perlu refund`); return null; }
          db.run("UPDATE pesanan SET bayar='Lunas',status='Perlu dikirim' WHERE id=?", o.id); catat('pembayaran', `${o.nomor} lunas`); return [o, `Pembayaran ${o.nomor} diterima. Pesanan sedang disiapkan.`];
        }
        if (gugur && o.status === 'Menunggu bayar') { X._lepas(o, 'pembayaran', 'pembayaran tidak selesai'); return [o, `Pesanan ${o.nomor} dibatalkan karena belum dibayar.`]; }
        return null;
      });
      if (hasil) await kabari(hasil[0].telepon, hasil[1]);
    },
    _lepas(o, siapa, alasan) { for (const b of isi(o)) { db.run('UPDATE produk SET dipesan=dipesan-? WHERE id=?', b.jumlah, b.produk); antreSinkron(b.produk); } db.run("UPDATE pesanan SET status='Dibatalkan',bayar=CASE bayar WHEN 'Lunas' THEN 'Perlu refund' ELSE bayar END WHERE id=?", o.id); catat(siapa, `${o.nomor} dibatalkan: ${alasan}`); },
    batalkan(nomor, alasan, siapa) { alasan = teks(alasan, 'Alasan'); db.tx(() => { const o = ambil(nomor); if (!['Menunggu bayar', 'Perlu dikirim'].includes(o.status)) throw new Tolak('Pesanan ini sudah diproses, tidak bisa dibatalkan', 409); X._lepas(o, siapa, alasan); }); },
    async kirimBarang(nomor, tujuan, siapa) {
      // Status dikunci dulu supaya dua klik bersamaan tidak membuat dua resi.
      const o = ambil(nomor); const mulai = jam(); if (db.run("UPDATE pesanan SET status='Membuat resi',mulai_resi=? WHERE id=? AND status='Perlu dikirim'", mulai, o.id).changes !== 1) throw new Tolak('Pesanan ini belum siap atau sudah dikirim', 409);
      const b = isi(o); let k; try { k = await luar.kirim.buat(o, b, tujuan); } catch (e) { db.run("UPDATE pesanan SET status='Perlu dikirim' WHERE id=? AND status='Membuat resi' AND mulai_resi=?", o.id, mulai); throw new Tolak(e.message, 502); }
      X._terkirim(o, mulai, k, siapa);
      await kabari(o.telepon, `Pesanan ${nomor} sudah dikirim. Nomor resi: ${k.resi}`); return k;
    },
    _terkirim(o, mulai, k, siapa) {
      db.tx(() => { if (db.run("UPDATE pesanan SET status='Dikirim',resi=?,kirim_id=? WHERE id=? AND status='Membuat resi' AND mulai_resi=?", k.resi, k.id, o.id, mulai).changes !== 1) throw new Tolak(`Pesanan sudah ditangani orang lain. Cek resi ${k.resi} di kurir`, 409); for (const x of isi(o)) { db.run('UPDATE produk SET stok=stok-?,dipesan=dipesan-? WHERE id=?', x.jumlah, x.jumlah, x.produk); antreSinkron(x.produk); } catat(siapa, `${o.nomor} dikirim, resi ${k.resi}`); });
    },
    // Server sempat mati saat membuat resi: orang memastikan dulu ke kurir, lalu mengisi resinya atau mengulang.
    async lepasResi(nomor, resi, siapa) {
      const o = ambil(nomor); if (o.status !== 'Membuat resi') throw new Tolak('Pesanan ini tidak tertahan', 409); if (jam() - o.mulai_resi < 12e4) throw new Tolak('Resi masih dibuat. Coba lagi 2 menit lagi', 409);
      if (resi) { resi = teks(resi, 'Resi', 60); X._terkirim(o, o.mulai_resi, { resi, id: null }, siapa); await kabari(o.telepon, `Pesanan ${nomor} sudah dikirim. Nomor resi: ${resi}`); }
      else if (db.run("UPDATE pesanan SET status='Perlu dikirim' WHERE id=? AND status='Membuat resi' AND mulai_resi=?", o.id, o.mulai_resi).changes) catat(siapa, `${nomor} dikembalikan ke Perlu dikirim, resi belum ada di kurir`);
    },
    async kabarKirim(h, b) {
      if (!luar.kirim.sah(h)) throw new Tolak('Rahasia webhook tidak sah', 401);
      const o = db.get('SELECT * FROM pesanan WHERE kirim_id=?', String(b.order_id || '')); if (!o) return;
      if (b.courier_waybill_id && b.courier_waybill_id !== o.resi) db.run('UPDATE pesanan SET resi=? WHERE id=?', String(b.courier_waybill_id), o.id);
      if (b.status === 'delivered' && db.run("UPDATE pesanan SET status='Selesai' WHERE id=? AND status='Dikirim'", o.id).changes) { catat('kurir', `${o.nomor} sampai`); await kabari(o.telepon, `Pesanan ${o.nomor} sudah sampai. Terima kasih.`); }
    },
    async bersihkanKedaluwarsa(umur = 24 * 36e5) { const l = db.all("SELECT * FROM pesanan WHERE status='Menunggu bayar' AND dibuat<?", jam() - umur); for (const o of l) { db.tx(() => X._lepas(o, 'otomatis', 'lewat batas bayar')); await kabari(o.telepon, `Pesanan ${o.nomor} dibatalkan karena lewat batas bayar.`); } return l.length; },
    /* ---- retur: orang yang menyetujui dan mengembalikan dana ---- */
    buatRetur({ nomor, sku, jumlah, alasan }, siapa) {
      alasan = teks(alasan, 'Alasan'); bulat(jumlah, 1, 'Jumlah');
      return db.tx(() => { const o = ambil(nomor); if (!['Dikirim', 'Selesai'].includes(o.status)) throw new Tolak('Hanya pesanan terkirim yang bisa diretur', 409); const b = isi(o).find(x => x.sku === sku); if (!b) throw new Tolak('Barang tidak ada di pesanan ini'); const sdh = db.get("SELECT COALESCE(SUM(jumlah),0) n FROM retur WHERE pesanan=? AND produk=? AND status!='Ditolak'", o.id, b.produk).n; if (sdh + jumlah > b.jumlah) throw new Tolak(`Yang bisa diretur tinggal ${b.jumlah - sdh}`, 409); const r = db.run("INSERT INTO retur(pesanan,produk,jumlah,nilai,alasan,status) VALUES(?,?,?,?,?,'Menunggu')", o.id, b.produk, jumlah, b.harga * jumlah, alasan); catat(siapa, `Retur untuk ${nomor}`); return Number(r.lastInsertRowid); });
    },
    langkahRetur(id, aksi, { layak, catatan } = {}, siapa) {
      const A = { setujui: ['Menunggu', 'Dikirim balik'], tolak: ['Menunggu', 'Ditolak'], terima: ['Dikirim balik', 'Perlu refund'], refund: ['Perlu refund', 'Selesai'] }[aksi]; if (!A) throw new Tolak('Aksi tidak dikenal');
      if (aksi !== 'tolak') catatan = null; else catatan = teks(catatan, 'Alasan penolakan'); if (aksi === 'terima' && typeof layak !== 'boolean') throw new Tolak('Kondisi barang wajib dipilih');
      db.tx(() => { const r = db.get('SELECT * FROM retur WHERE id=?', id); if (!r) throw new Tolak('Retur tidak ditemukan', 404); if (r.status !== A[0]) throw new Tolak(`Retur ini berstatus ${r.status}`, 409); if (aksi === 'terima') { catatan = layak ? 'Kembali ke stok' : 'Rusak, tidak masuk stok'; if (layak) { db.run('UPDATE produk SET stok=stok+? WHERE id=?', r.jumlah, r.produk); antreSinkron(r.produk); } } db.run('UPDATE retur SET status=?,catatan=COALESCE(?,catatan) WHERE id=?', A[1], catatan || null, id); catat(siapa, `Retur ${id}: ${A[1]}`); });
    },
    /* ---- WhatsApp ---- */
    async kabarWa(h, mentah) {
      if (!luar.wa.sah(h, mentah)) throw new Tolak('Tanda tangan tidak sah', 401);
      const b = JSON.parse(mentah), l = (b.entry || []).flatMap(e => e.changes || []).flatMap(c => (c.value?.messages || []).map(m => ({ m, nama: c.value.contacts?.[0]?.profile?.name })));
      for (const { m, nama } of l) {
        if (m.type !== 'text') continue; const t = String(m.text?.body || '').slice(0, 1000), dari = String(m.from).replace(/\D/g, '');
        const baru = db.tx(() => { if (!sekali('wa', m.id)) return false; db.run("INSERT INTO pesan(telepon,arah,isi,status,waktu) VALUES(?,'masuk',?,'baru',?)", dari, t, jam()); return true; }); if (!baru) continue;
        const p = /^\s*pesan\s+(\S+)(?:\s+(\d{1,4}))?\s*$/i.exec(t), s = /^\s*status\s+(WA-[0-9A-F]+)\s*$/i.exec(t);
        try {
          if (p) { const o = X.buatPesanan({ kanal: 'wa', luar: m.id, pembeli: (nama || 'Pelanggan WA').slice(0, 80), telepon: dari, barang: [{ sku: p[1].toUpperCase(), jumlah: +(p[2] || 1) }] }, 'WhatsApp'); try { await X.tagih(o.nomor, 'qris', 'otomatis'); } catch (e) { catat('otomatis', `Tagihan ${o.nomor} gagal: ${e.message}`); await kabari(dari, `Pesanan ${o.nomor} tercatat. Tagihan akan dikirim tim kami.`); } }
          else if (s) { const o = db.get('SELECT * FROM pesanan WHERE nomor=? AND telepon=?', s[1].toUpperCase(), dari); await kabari(dari, o ? `Pesanan ${o.nomor}: ${o.status}${o.resi ? ', resi ' + o.resi : ''}` : 'Pesanan itu tidak ditemukan untuk nomor ini.'); }
          // Pesan lain menunggu dibalas orang di inbox.
        } catch (e) { if (!(e instanceof Tolak)) throw e; await kabari(dari, e.message + '.'); }
      }
    },
    balas: async (telepon, t, siapa) => { t = teks(t, 'Pesan', 1000); if (!db.get("SELECT 1 FROM pesan WHERE telepon=? AND arah='masuk'", telepon)) throw new Tolak('Nomor ini belum pernah mengirim pesan', 409); await kabari(telepon, t); db.run("UPDATE pesan SET status='dibalas' WHERE telepon=? AND arah='masuk'", telepon); catat(siapa, 'Membalas chat WhatsApp'); },
    buatSiaran(t, tujuan, siapa) { t = teks(t, 'Isi broadcast', 1000); if (!Array.isArray(tujuan) || !tujuan.length) throw new Tolak('Penerima wajib diisi'); tujuan = [...new Set(tujuan.map(x => String(x).replace(/\D/g, '')))]; if (tujuan.some(x => !/^\d{9,15}$/.test(x))) throw new Tolak('Ada nomor yang tidak sah'); const r = db.run("INSERT INTO siaran(isi,tujuan,status,pembuat) VALUES(?,?,'Menunggu persetujuan',?)", t, JSON.stringify(tujuan), siapa); catat(siapa, 'Membuat broadcast'); return Number(r.lastInsertRowid); },
    async setujuiSiaran(id, siapa) { const s = db.get('SELECT * FROM siaran WHERE id=?', id); if (!s) throw new Tolak('Broadcast tidak ditemukan', 404); if (!db.run("UPDATE siaran SET status='Terkirim',penyetuju=? WHERE id=? AND status='Menunggu persetujuan'", siapa, id).changes) throw new Tolak('Broadcast ini sudah diproses', 409); for (const t of JSON.parse(s.tujuan)) await kabari(t, s.isi); catat(siapa, `Menyetujui broadcast ${id}`); },
    /* ---- laporan ---- */
    laporan() { const a = new Date(jam() + 7 * 36e5); a.setUTCHours(0, 0, 0, 0); const mulai = a.getTime() - 7 * 36e5; return { tanggal: a.toISOString().slice(0, 10), kanal: db.all("SELECT kanal,COUNT(*) pesanan,SUM(total) nilai FROM pesanan WHERE dibuat>=? AND bayar='Lunas' GROUP BY kanal", mulai), perluDikirim: db.get("SELECT COUNT(*) n FROM pesanan WHERE status='Perlu dikirim'").n, returTerbuka: db.get("SELECT COUNT(*) n FROM retur WHERE status NOT IN('Selesai','Ditolak')").n, menipis: X.menipis() }; },
    // Ringkasan N hari terakhir (hari WIB), dibanding N hari sebelumnya. Hanya pesanan lunas yang dihitung.
    beranda(hari) {
      if (![7, 14, 30].includes(hari)) throw new Tolak('Rentang tidak dikenal'); const H = 864e5, W = 7 * 36e5, ini = Math.floor((jam() + W) / H), dari = ini - hari + 1, ms = h => h * H - W;
      const jual = db.all("SELECT (dibuat+25200000)/86400000 AS h,kanal,COUNT(*) pesanan,SUM(total) nilai FROM pesanan WHERE bayar='Lunas' AND dibuat>=? AND dibuat<? GROUP BY h,kanal", ms(dari - hari), ms(ini + 1));
      const lalu = jual.filter(x => x.h < dari), total = l => ({ pesanan: l.reduce((n, x) => n + x.pesanan, 0), nilai: l.reduce((n, x) => n + x.nilai, 0) });
      return {
        hari: Array.from({ length: hari }, (_, i) => new Date((dari + i) * H).toISOString().slice(0, 10)), jual: jual.filter(x => x.h >= dari).map(x => ({ i: x.h - dari, kanal: x.kanal, pesanan: x.pesanan, nilai: x.nilai })), total: total(jual.filter(x => x.h >= dari)), lalu: total(lalu),
        laris: db.all("SELECT p.sku,p.nama,SUM(b.jumlah) jumlah FROM barang b JOIN pesanan o ON o.id=b.pesanan JOIN produk p ON p.id=b.produk WHERE o.bayar='Lunas' AND o.dibuat>=? AND o.dibuat<? GROUP BY p.id ORDER BY jumlah DESC,p.sku LIMIT 5", ms(dari), ms(ini + 1)),
        produk: db.get('SELECT COUNT(*) semua,COALESCE(SUM(stok>0),0) ada FROM produk')
      };
    },
    // Jumlah pekerjaan yang menunggu, hanya yang boleh dibuka perannya.
    tugas(peran) {
      const n = (q, ...a) => db.get('SELECT COUNT(*) n FROM ' + q, ...a).n, boleh = (...p) => p.includes(peran), h = {};
      if (boleh('Pemilik', 'Admin', 'Gudang', 'Layanan pelanggan')) { h.kirim = n("pesanan WHERE status='Perlu dikirim'"); h.retur = n("retur WHERE status NOT IN('Selesai','Ditolak')"); }
      if (boleh('Pemilik', 'Admin', 'Layanan pelanggan')) { h.bayar = n("pesanan WHERE status='Menunggu bayar'"); h.chat = n("pesan WHERE arah='masuk' AND status='baru'"); }
      if (boleh('Pemilik', 'Admin', 'Gudang')) { h.menipis = n('produk WHERE stok-dipesan<=batas'); h.masalah = n('tertahan') + n("pemetaan WHERE status='gagal'") + n("pesanan WHERE status='Membuat resi' AND mulai_resi<?", jam() - 12e4); }
      if (boleh('Pemilik', 'Admin')) h.konfirmasi = n("konfirmasi WHERE status='menunggu'"); if (boleh('Pemilik')) h.siaran = n("siaran WHERE status='Menunggu persetujuan'"); return h;
    },
    daftarPesanan: () => db.all('SELECT * FROM pesanan ORDER BY id DESC LIMIT 200').map(o => ({ ...o, tagihan: o.tagihan && JSON.parse(o.tagihan), barang: isi(o) })),
    isiContoh(l) { db.tx(() => { for (const p of l) db.run('INSERT OR IGNORE INTO produk(sku,nama,jenis,harga,stok,toko) VALUES(?,?,?,?,?,?)', p.sku, p.nama, p.jenis, p.harga, p.stok, JSON.stringify(p.toko)); for (const p of l) for (const k of p.toko) if (!db.get('SELECT 1 FROM pemetaan WHERE kanal=? AND sku_luar=?', k, p.sku)) X.petakan({ kanal: k, skuLuar: p.sku, sku: p.sku }, 'sistem'); }); }
  };
  Object.assign(X, pasangUntung({ db, jam, X, Tolak, bulat, catat }));
  Object.assign(X, pasangImpor({ db, jam, X, Tolak, teks, bulat, catat, antreSinkron, dijual, cekToko }));
  return X;
};
