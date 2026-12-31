// Membuat database demo berisi 30 hari data CONTOH, untuk presentasi. Akun dari database lama ikut disalin.
// Pakai: node buat-demo.js DATABASE_LAMA DATABASE_BARU   (database lama hanya dibaca, database baru tidak boleh sudah ada)
'use strict';
const fs = require('node:fs'), { DatabaseSync } = require('node:sqlite'), buat = require('./server');
const [, , lama, baru] = process.argv; if (!lama || !baru) { console.error('Pakai: node buat-demo.js DATABASE_LAMA DATABASE_BARU'); process.exit(1); }
if (fs.existsSync(baru)) { console.error('Database baru sudah ada, tidak ditimpa'); process.exit(1); }
const akun = (() => { const d = new DatabaseSync(lama, { readOnly: true }); try { return d.prepare('SELECT nama,sandi,peran,aktif FROM pengguna').all(); } finally { d.close(); } })();
let b = 20261216; const acak = n => { b = (b + 0x6D2B79F5) >>> 0; let t = b; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) % n; }, pilih = l => l[acak(l.length)];
const H = 864e5, J = 36e5, kini = Date.now(), hariIni = Math.floor((kini + 7 * J) / H) * H - 7 * J; let w = kini - 30 * H;
(async () => {
  const { X, db } = buat({ berkas: baru, env: {}, jam: () => w }), P = require('./produk-contoh.json'); X.isiContoh(P); for (const a of akun) db.run('INSERT INTO pengguna(nama,sandi,peran,aktif) VALUES(?,?,?,?)', a.nama, a.sandi, a.peran, a.aktif);
  const jual = P.filter(p => p.stok > 12), S = 'data contoh', telp = i => '62000000' + String(1000 + i); let no = 0;
  X.ubahBanyakModal(P.map(p => ({ sku: p.sku, modal: Math.round(p.harga * (45 + acak(14)) / 100 / 1000) * 1000 })), false, S);
  const umur = [];
  for (let h = 29; h >= 0; h--) {
    const tgl = new Date(hariIni - h * H + 7 * J), ramai = tgl.getUTCDate() === 12 ? 9 : 2 + acak(3) + (h < 10 ? 1 : 0), batas = h ? 22 : Math.max(1, Math.floor((kini - hariIni) / J));
    const jam = Array.from({ length: h ? ramai : Math.min(ramai, batas) }, () => h ? 8 * J + acak(13 * 60) * 6e4 : acak(batas * 60) * 6e4).sort((a, c) => a - c);
    for (const j of jam) {
      w = hariIni - h * H + j; const kanal = pilih(['shopee', 'shopee', 'shopee', 'tiktok', 'tiktok', 'tokopedia', 'wa']), bisa = jual.filter(p => (kanal === 'wa' || p.toko.includes(kanal)) && db.get('SELECT stok-dipesan s FROM produk WHERE sku=?', p.sku).s > 4); if (!bisa.length) continue;
      const l = [...new Set(Array.from({ length: 1 + (acak(3) === 0) }, () => pilih(bisa).sku))].map(sku => ({ sku, jumlah: acak(5) ? 1 : 2 })), i = ++no, o = X.buatPesanan({ kanal, luar: kanal === 'wa' ? null : `CONTOH-${kanal.slice(0, 2).toUpperCase()}-${1000 + i}`, pembeli: `Pelanggan contoh ${i}`, barang: l, lunas: true }, S);
      umur.push({ o, h, kanal, waktu: w });
    }
  }
  let retur = 0;
  for (const { o, h, kanal, waktu } of umur) {
    if (h < 1 || (h === 1 && acak(2))) continue; if (acak(16) === 0) { w = waktu + J; X.batalkan(o.nomor, 'Contoh: pembeli salah pilih', S); db.run("UPDATE pesanan SET bayar=? WHERE nomor=?", kanal === 'wa' ? 'Perlu refund' : 'Diurus marketplace', o.nomor); continue; }
    w = waktu + 4 * J; await X.kirimBarang(o.nomor, null, S); if (h < 4) continue; w = waktu + 3 * H; db.run("UPDATE pesanan SET status='Selesai' WHERE nomor=?", o.nomor);
    if (kanal === 'wa' && retur < 2) { const br = db.get('SELECT p.sku FROM barang b JOIN produk p ON p.id=b.produk WHERE b.pesanan=?', o.id), id = X.buatRetur({ nomor: o.nomor, sku: br.sku, jumlah: 1, alasan: retur ? 'Contoh: warna tidak sesuai' : 'Contoh: ukuran kekecilan' }, S); if (!retur++) { X.langkahRetur(id, 'setujui', {}, S); X.langkahRetur(id, 'terima', { layak: true }, S); X.langkahRetur(id, 'refund', {}, S); } }
    if (kanal !== 'wa' && h > 8) { const fee = Math.round(o.total * (kanal === 'shopee' ? 0.1 : 0.09)), voucher = acak(5) ? 0 : 5000; db.run('INSERT INTO settlement VALUES(?,?,?,?,?,?)', kanal, o.luar, fee, voucher, o.total - fee - voucher, waktu + 7 * H); }
  }
  w = kini - 2 * J; const p0 = jual[0], p1 = jual[1];
  X.buatPesanan({ kanal: 'wa', pembeli: 'Pelanggan contoh WA', telepon: telp(1), barang: [{ sku: p0.sku, jumlah: 1 }] }, S);
  db.run("UPDATE pesanan SET telepon=? WHERE id=(SELECT MAX(id) FROM pesanan WHERE kanal='wa' AND telepon IS NULL AND status='Dikirim')", telp(2));
  const chat = (i, arah, isi, menit, status) => db.run('INSERT INTO pesan(telepon,arah,isi,status,waktu) VALUES(?,?,?,?,?)', telp(i), arah, isi, status, kini - menit * 6e4);
  db.run('DELETE FROM pesan'); // pemberitahuan otomatis selama pembuatan data tidak ikut
  chat(1, 'masuk', 'Kak, pashmina yang ini masih ada?', 130, 'dibalas'); chat(1, 'keluar', 'Masih ada Kak. Mau dibuatkan pesanan?', 126, 'terkirim'); chat(1, 'masuk', 'Boleh Kak, satu ya', 121, 'baru'); chat(2, 'masuk', 'Pesanan saya sudah dikirim belum?', 64, 'baru'); chat(3, 'masuk', 'Untuk seragam keluarga 10 orang bisa?', 25, 'baru');
  X.buatSiaran('Contoh: koleksi baru sudah tersedia. Balas STOP bila tidak ingin menerima info lagi.', [telp(1), telp(2), telp(3)], S);
  X.terimaToko('shopee', { id: 'CONTOH-SH-TERTAHAN', versi: 1, status: 'baru', pembeli: 'Pelanggan contoh', barang: [{ skuLuar: 'SKU-BARU-DI-TOKO', jumlah: 1 }] });
  X.imporCsv({ kanal: 'tiktok', csv: `ID Produk,SKU ID,Nama Produk,Nama Varian,SKU,Harga,Stok\nC-1,CONTOH-TT-1,"${p1.nama.replace(/"/g, '""')}",,${p1.sku},${p1.harga + 5000},${db.get('SELECT stok FROM produk WHERE sku=?', p1.sku).stok}\nC-2,CONTOH-TT-2,Produk contoh tanpa harga,,CONTOH-TANPA-HARGA,,12\n` }, S);
  w = Date.now(); await X.jalankanSinkron(500); const n = q => db.get(q).n;
  console.log(`Demo siap: ${n('SELECT COUNT(*) n FROM pesanan')} pesanan, ${n('SELECT COUNT(*) n FROM produk')} produk, ${akun.length} akun disalin`); db.tutup();
})().catch(e => { console.error('Gagal membuat demo:', e.message); process.exit(1); });
