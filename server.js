// Server HTTP versi uji. Hanya mendengar di 127.0.0.1; HTTPS ditangani Caddy.
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const bukaDb = require('./db'), bukaInti = require('./inti'), bukaLuar = require('./sambungan');
const WEB = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.css': ['app.css', 'text/css; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/halaman.js': ['halaman.js', 'text/javascript; charset=utf-8'], '/aset/logo-navipal.png': ['aset/logo-navipal.png', 'image/png'], '/aset/PlusJakartaSans-Variable.woff2': ['aset/PlusJakartaSans-Variable.woff2', 'font/woff2'] };
const P = 'Pemilik', A = 'Admin', G = 'Gudang', L = 'Layanan pelanggan', K = 'Konten';
function buat({ berkas, env = process.env, jam, ambil } = {}) {
  const db = bukaDb(berkas), luar = bukaLuar(env, ambil), X = bukaInti(db, luar, jam), gagal = new Map(), now = jam || Date.now;
  // [metode, pola, peran yang boleh, fungsi]. Peran diperiksa di sini, bukan di peramban.
  const R = [
    ['GET', '/api/saya', [P, A, G, L, K], c => ({ ...c.u, mode: luar.mode })],
    ['GET', '/api/tugas', [P, A, G, L, K], c => X.tugas(c.u.peran)],
    ['GET', '/api/beranda', [P, A], c => X.beranda(+(c.q.get('hari') || 14))],
    ['GET', '/api/produk', [P, A, G, L, K], () => db.all('SELECT sku,nama,jenis,harga,stok,dipesan,batas,stok-dipesan AS tersedia,MAX(0,stok-dipesan-cadangan) AS tampil,cadangan,varian,induk FROM produk ORDER BY COALESCE(induk,id),id')],
    ['POST', '/api/produk/:id/stok', [P, A, G], c => ({ stok: X.ubahStok(c.id, c.b.selisih, c.u.nama) })],
    ['GET', '/api/pesanan', [P, A, G, L], () => X.daftarPesanan()],
    ['POST', '/api/pesanan', [P, A, L], c => X.buatPesanan({ kanal: 'wa', pembeli: c.b.pembeli, telepon: c.b.telepon ? String(c.b.telepon).replace(/\D/g, '') : null, barang: c.b.barang }, c.u.nama)],
    ['POST', '/api/pesanan/:id/tagih', [P, A, L], c => X.tagih(c.id, c.b.cara || 'qris', c.u.nama)],
    ['POST', '/api/pesanan/:id/kirim', [P, A, G], c => X.kirimBarang(c.id, c.b.tujuan, c.u.nama)],
    ['POST', '/api/pesanan/:id/lepas-resi', [P, A], c => X.lepasResi(c.id, c.b.resi, c.u.nama)],
    ['POST', '/api/pesanan/:id/batal', [P, A, L], c => X.batalkan(c.id, c.b.alasan, c.u.nama)],
    ['GET', '/api/retur', [P, A, G, L], () => db.all('SELECT r.*,o.nomor,p.sku,p.nama FROM retur r JOIN pesanan o ON o.id=r.pesanan JOIN produk p ON p.id=r.produk ORDER BY r.id DESC')],
    ['POST', '/api/retur', [P, A, L], c => ({ id: X.buatRetur(c.b, c.u.nama) })],
    ['POST', '/api/retur/:id/terima', [P, A, G], c => X.langkahRetur(+c.id, 'terima', c.b, c.u.nama)],
    ...['setujui', 'tolak', 'refund'].map(a => ['POST', '/api/retur/:id/' + a, [P, A], c => X.langkahRetur(+c.id, a, c.b, c.u.nama)]),
    ['GET', '/api/chat', [P, A, L], () => db.all('SELECT m.*,(SELECT o.pembeli FROM pesanan o WHERE o.telepon=m.telepon ORDER BY o.id DESC LIMIT 1) pembeli FROM pesan m ORDER BY m.id DESC LIMIT 200')],
    ['POST', '/api/chat', [P, A, L], c => X.balas(String(c.b.telepon), c.b.isi, c.u.nama)],
    ['GET', '/api/siaran', [P, A, K], () => db.all('SELECT * FROM siaran ORDER BY id DESC')],
    ['POST', '/api/siaran', [P, A, K], c => ({ id: X.buatSiaran(c.b.isi, c.b.tujuan, c.u.nama) })],
    ['POST', '/api/siaran/:id/setujui', [P], c => X.setujuiSiaran(+c.id, c.u.nama)],
    ['GET', '/api/laporan', [P, A], () => X.laporan()],
    ['GET', '/api/pemetaan', [P, A, G], () => db.all('SELECT m.*,p.sku,p.nama FROM pemetaan m JOIN produk p ON p.id=m.produk ORDER BY p.id,m.kanal')],
    ['POST', '/api/pemetaan', [P, A], c => X.petakan(c.b, c.u.nama)],
    ['GET', '/api/masalah', [P, A, G], () => X.masalah()],
    ['POST', '/api/tertahan/:id/coba', [P, A, G], c => X.cobaLagi(+c.id, c.u.nama)],
    ['POST', '/api/sinkron/:id/ulang', [P, A, G], c => X.ulangiSinkron(+c.id, c.u.nama)],
    ['POST', '/api/sinkron', [P, A, G], () => X.jalankanSinkron()],
    ['POST', '/api/cek-ulang', [P, A], c => X.cekUlang(c.u.nama)],
    ['POST', '/api/impor/csv', [P, A], c => X.imporCsv(c.b, c.u.nama), 5e6],
    ['GET', '/api/untung', [P, A], c => X.untung(+(c.q.get('hari') || 30))],
    ['POST', '/api/modal', [P, A], c => X.ubahBanyakModal(c.b.isi, c.b.semua, c.u.nama)],
    ['GET', '/api/impor', [P, A], () => X.daftarImpor()],
    ['POST', '/api/impor/konfirmasi/:id', [P, A], c => X.putuskan(+c.id, c.b, c.u.nama)],
    ['POST', '/api/produk/:id/varian', [P, A], c => X.tambahVarian(c.id, c.b, c.u.nama)],
    ['POST', '/api/produk/:id/cadangan', [P, A, G], c => X.ubahCadangan(c.id, c.b.jumlah, c.u.nama)],
    ['GET', '/api/catatan', [P, A], () => db.all('SELECT * FROM catatan ORDER BY id DESC LIMIT 200')],
    ['GET', '/api/tim', [P], () => db.all('SELECT id,nama,peran,aktif FROM pengguna')],
    ['POST', '/api/tim', [P], c => X.tambahPengguna(c.b.nama, c.b.sandi, c.b.peran, c.u.nama)],
    ['POST', '/api/tim/:id', [P], c => X.ubahPengguna(+c.id, c.b, c.u.nama)],
    // Tombol simulasi: hanya ada bila sambungannya masih tiruan lokal.
    ...(luar.mode.bayar === 'lokal' ? [['POST', '/api/simulasi/bayar/:id', [P, A], async c => { const o = db.get('SELECT * FROM pesanan WHERE nomor=?', c.id); if (!o) throw new X.Tolak('Pesanan tidak ditemukan', 404); const b = { order_id: o.nomor, status_code: '200', gross_amount: o.total + '.00', transaction_status: 'settlement' }; b.signature_key = luar.bayar.tanda(b); await X.kabarBayar(b); }]] : []),
    // Pesanan buatan masuk ke marketplace tiruan dulu. hilang=true meniru kabar yang tidak pernah sampai.
    ['POST', '/api/simulasi/toko', [P, A], c => { if (!luar.toko.tiruan[c.b.kanal]) throw new X.Tolak('Pilih marketplace'); const d = { id: 'SIM-' + String(c.b.luar || '').slice(0, 40), versi: c.b.versi ?? now(), status: c.b.status || 'baru', pembeli: 'Pembeli simulasi', barang: (Array.isArray(c.b.barang) ? c.b.barang : []).map(b => ({ skuLuar: String(b?.sku), jumlah: b?.jumlah })) }; luar.toko.tiruan[c.b.kanal].pesanan.push(d); return { hasil: c.b.hilang ? 'kabar hilang' : X.terimaToko(c.b.kanal, d) }; }]
  ].map(([m, p, r, f, maks]) => ({ maks, m, re: new RegExp('^' + p.replace(':id', '([\\w-]{1,60})') + '$'), r, f }));
  const baca = (q, maks = 2e5) => new Promise((ok, no) => { let n = 0; const l = []; q.on('data', d => { n += d.length; if (n > maks) { no(new X.Tolak('Isi terlalu besar', 413)); q.destroy(); } else l.push(d); }); q.on('end', () => ok(Buffer.concat(l).toString())); q.on('error', no); });
  const urai = t => { try { const j = JSON.parse(t || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { } throw new X.Tolak('Isi permintaan tidak bisa dibaca'); };
  const token = q => /(?:^|;\s*)sesi=([\w-]+)/.exec(q.headers.cookie || '')?.[1];
  const aman = env.HTTPS === '1' ? '; Secure' : '';
  const jalur = env.JALUR || '/'; if (!/^\/([\w-]+\/)*$/.test(jalur)) throw new Error('JALUR harus diawali dan diakhiri garis miring'); // mis. /uji/ bila berbagi domain
  async function tangani(q, s) {
    const u = new URL(q.url, 'http://x'), jawab = (k, j, h = {}) => { s.writeHead(k, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h }); s.end(JSON.stringify(j ?? { ok: true })); };
    s.setHeader('x-content-type-options', 'nosniff'); s.setHeader('x-frame-options', 'DENY'); s.setHeader('referrer-policy', 'no-referrer'); s.setHeader('x-robots-tag', 'noindex'); s.setHeader('content-security-policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (q.method === 'GET' && WEB[u.pathname]) { const [f, t] = WEB[u.pathname]; s.writeHead(200, { 'content-type': t, 'cache-control': f.startsWith('aset/') ? 'max-age=86400' : 'no-cache' }); return s.end(fs.readFileSync(path.join(__dirname, 'web', f))); }
    if (u.pathname === '/webhook/wa' && q.method === 'GET') { if (!luar.wa.verif(u.searchParams)) return jawab(403, { salah: 'Ditolak' }); s.writeHead(200, { 'content-type': 'text/plain' }); return s.end(u.searchParams.get('hub.challenge') || ''); }
    if (q.method === 'POST' && u.pathname.startsWith('/webhook/')) {
      const t = await baca(q);
      if (u.pathname === '/webhook/bayar') await X.kabarBayar(urai(t)); else if (u.pathname === '/webhook/kirim') await X.kabarKirim(q.headers, urai(t)); else if (u.pathname === '/webhook/wa') await X.kabarWa(q.headers, t); else if (u.pathname === '/webhook/shopee' || u.pathname === '/webhook/tiktok') await X.kabarToko(u.pathname.slice(9), q.headers); else return jawab(404, { salah: 'Tidak ada' });
      return jawab(200);
    }
    if (q.method === 'POST' && !/^application\/json/.test(q.headers['content-type'] || '')) return jawab(415, { salah: 'Harus JSON' });
    if (q.method === 'POST' && u.pathname === '/api/masuk') {
      const b = urai(await baca(q)), k = String(b.nama || '').slice(0, 60), g = (gagal.get(k) || []).filter(x => x > now() - 6e5); if (g.length >= 5) return jawab(429, { salah: 'Terlalu banyak percobaan. Coba lagi 10 menit lagi.' });
      try { const t = X.masuk(b.nama, b.sandi); gagal.delete(k); return jawab(200, { ok: true }, { 'set-cookie': `sesi=${t}; HttpOnly; SameSite=Strict; Path=${jalur}; Max-Age=43200${aman}` }); } catch (e) { if (gagal.size > 5000) gagal.clear(); gagal.set(k, [...g, now()]); throw e; }
    }
    if (q.method === 'POST' && u.pathname === '/api/keluar') { const t = token(q); if (t) X.keluar(t); return jawab(200, null, { 'set-cookie': `sesi=; HttpOnly; SameSite=Strict; Path=${jalur}; Max-Age=0${aman}` }); }
    if (!u.pathname.startsWith('/api/')) return jawab(404, { salah: 'Tidak ada' });
    const org = X.siapa(token(q)); if (!org) return jawab(401, { salah: 'Silakan masuk dulu' });
    for (const r of R) { const m = r.m === q.method && r.re.exec(u.pathname); if (!m) continue; if (!r.r.includes(org.peran)) return jawab(403, { salah: `Peran ${org.peran} tidak punya akses` }); return jawab(200, await r.f({ u: org, q: u.searchParams, id: m[1], b: q.method === 'POST' ? urai(await baca(q, r.maks)) : {} })); }
    jawab(404, { salah: 'Tidak ada' });
  }
  const srv = http.createServer((q, s) => tangani(q, s).catch(e => { const k = e instanceof X.Tolak ? e.kode : 500; if (k === 500) console.error('Galat', e.message); if (!s.headersSent) { s.writeHead(k, { 'content-type': 'application/json; charset=utf-8' }); s.end(JSON.stringify({ salah: k === 500 ? 'Terjadi galat di server' : e.message })); } }));
  return { srv, X, db, luar };
}
module.exports = buat;
if (require.main === module) {
  const a = buat({ berkas: process.env.OMNI_DB || path.join(__dirname, 'data', 'omni-uji.db') });
  a.X.isiContoh(require('./produk-contoh.json'));
  const port = +(process.env.PORT || 0); a.srv.listen(port, '127.0.0.1', () => console.log('Versi uji omni di 127.0.0.1:' + a.srv.address().port, a.luar.mode));
  setInterval(() => a.X.bersihkanKedaluwarsa().catch(e => console.error('Galat', e.message)), 6e5).unref();
  const ulang = (f, ms) => { let jalan = false; setInterval(async () => { if (jalan) return; jalan = true; try { await f(); } catch (e) { console.error('Galat', e.message); } finally { jalan = false; } }, ms).unref(); };
  ulang(() => a.X.jalankanSinkron(), 3e4); ulang(() => a.X.cekUlang(), 9e5);
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => a.srv.close(() => { a.db.tutup(); process.exit(0); }));
}
