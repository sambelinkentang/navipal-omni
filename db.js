// Basis data SQLite (bawaan Node). CHECK di tabel menjaga stok tidak pernah minus walau kode di atasnya keliru.
'use strict';
const { DatabaseSync } = require('node:sqlite');
const SKEMA = `
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS pengguna(id INTEGER PRIMARY KEY, nama TEXT UNIQUE NOT NULL, sandi TEXT NOT NULL, peran TEXT NOT NULL CHECK(peran IN('Pemilik','Admin','Gudang','Layanan pelanggan','Konten')), aktif INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sesi(token TEXT PRIMARY KEY, pengguna INTEGER NOT NULL REFERENCES pengguna(id), habis INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS produk(id INTEGER PRIMARY KEY, sku TEXT UNIQUE NOT NULL, nama TEXT NOT NULL, jenis TEXT NOT NULL, harga INTEGER NOT NULL CHECK(harga>0), stok INTEGER NOT NULL CHECK(stok>=0), dipesan INTEGER NOT NULL DEFAULT 0 CHECK(dipesan>=0), batas INTEGER NOT NULL DEFAULT 10, toko TEXT NOT NULL DEFAULT '[]', cadangan INTEGER NOT NULL DEFAULT 0 CHECK(cadangan>=0), induk INTEGER REFERENCES produk(id), varian TEXT, CHECK(dipesan<=stok));
CREATE TABLE IF NOT EXISTS pesanan(id INTEGER PRIMARY KEY, nomor TEXT UNIQUE NOT NULL, kanal TEXT NOT NULL, luar TEXT, pembeli TEXT NOT NULL, telepon TEXT, total INTEGER NOT NULL, status TEXT NOT NULL, bayar TEXT NOT NULL, tagihan TEXT, resi TEXT, kirim_id TEXT, mulai_resi INTEGER, dibuat INTEGER NOT NULL, UNIQUE(kanal,luar));
CREATE TABLE IF NOT EXISTS barang(pesanan INTEGER NOT NULL REFERENCES pesanan(id), produk INTEGER NOT NULL REFERENCES produk(id), jumlah INTEGER NOT NULL CHECK(jumlah>0), harga INTEGER NOT NULL, PRIMARY KEY(pesanan,produk));
CREATE TABLE IF NOT EXISTS retur(id INTEGER PRIMARY KEY, pesanan INTEGER NOT NULL REFERENCES pesanan(id), produk INTEGER NOT NULL REFERENCES produk(id), jumlah INTEGER NOT NULL CHECK(jumlah>0), nilai INTEGER NOT NULL, alasan TEXT NOT NULL, status TEXT NOT NULL, catatan TEXT);
CREATE TABLE IF NOT EXISTS kejadian(sumber TEXT NOT NULL, kunci TEXT NOT NULL, waktu INTEGER NOT NULL, PRIMARY KEY(sumber,kunci));
CREATE TABLE IF NOT EXISTS pesan(id INTEGER PRIMARY KEY, telepon TEXT NOT NULL, arah TEXT NOT NULL CHECK(arah IN('masuk','keluar')), isi TEXT NOT NULL, status TEXT NOT NULL, waktu INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS siaran(id INTEGER PRIMARY KEY, isi TEXT NOT NULL, tujuan TEXT NOT NULL, status TEXT NOT NULL, pembuat TEXT NOT NULL, penyetuju TEXT);
CREATE TABLE IF NOT EXISTS pemetaan(id INTEGER PRIMARY KEY, kanal TEXT NOT NULL, sku_luar TEXT NOT NULL, produk INTEGER NOT NULL REFERENCES produk(id), jumlah INTEGER, status TEXT NOT NULL DEFAULT 'menunggu', alasan TEXT, coba INTEGER NOT NULL DEFAULT 0, berikut INTEGER NOT NULL DEFAULT 0, waktu INTEGER NOT NULL DEFAULT 0, UNIQUE(kanal,sku_luar));
CREATE TABLE IF NOT EXISTS tertahan(id INTEGER PRIMARY KEY, kanal TEXT NOT NULL, luar TEXT NOT NULL, isi TEXT NOT NULL, alasan TEXT NOT NULL, waktu INTEGER NOT NULL, UNIQUE(kanal,luar));
CREATE TABLE IF NOT EXISTS versi(kanal TEXT NOT NULL, luar TEXT NOT NULL, versi INTEGER NOT NULL, PRIMARY KEY(kanal,luar));
CREATE INDEX IF NOT EXISTS pemetaan_produk ON pemetaan(produk);
CREATE TABLE IF NOT EXISTS konfirmasi(id INTEGER PRIMARY KEY, kanal TEXT NOT NULL, jenis TEXT NOT NULL, kunci TEXT NOT NULL, isi TEXT NOT NULL, alasan TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN('menunggu','selesai')), waktu INTEGER NOT NULL, UNIQUE(kanal,jenis,kunci));
CREATE TABLE IF NOT EXISTS modal_barang(pesanan INTEGER NOT NULL REFERENCES pesanan(id), produk INTEGER NOT NULL REFERENCES produk(id), modal INTEGER NOT NULL CHECK(modal>=0), PRIMARY KEY(pesanan,produk));
CREATE TABLE IF NOT EXISTS settlement(kanal TEXT NOT NULL, luar TEXT NOT NULL, fee INTEGER NOT NULL, voucher INTEGER NOT NULL, payout INTEGER NOT NULL, waktu INTEGER NOT NULL, PRIMARY KEY(kanal,luar));
CREATE TABLE IF NOT EXISTS catatan(id INTEGER PRIMARY KEY, waktu INTEGER NOT NULL, siapa TEXT NOT NULL, apa TEXT NOT NULL);`;
module.exports = berkas => {
  const d = new DatabaseSync(berkas); d.exec(SKEMA);
  // Kolom yang ditambahkan belakangan. Basis data lama dilengkapi di tempat, isinya tetap.
  for (const [t, k, j] of [['pesanan', 'rincian', 'TEXT'], ['pemetaan', 'harga', 'INTEGER'], ['produk', 'modal', 'INTEGER']]) if (!d.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === k)) d.exec(`ALTER TABLE ${t} ADD COLUMN ${k} ${j}`);
  const st = new Map(), p = q => { if (!st.has(q)) st.set(q, d.prepare(q)); return st.get(q); };
  let dalam = false;
  return {
    get: (q, ...a) => p(q).get(...a), all: (q, ...a) => p(q).all(...a), run: (q, ...a) => p(q).run(...a),
    tx(f) { if (dalam) return f(); dalam = true; d.exec('BEGIN IMMEDIATE'); try { const r = f(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } finally { dalam = false; } },
    // Di dalam tx: satu baris impor bisa dibatalkan tanpa membatalkan baris lain.
    titik(f) { d.exec('SAVEPOINT baris'); try { const r = f(); d.exec('RELEASE baris'); return r; } catch (e) { d.exec('ROLLBACK TO baris'); d.exec('RELEASE baris'); throw e; } },
    tutup: () => d.close()
  };
};
