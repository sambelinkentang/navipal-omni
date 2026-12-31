// Simulasi acak backend: ribuan tindakan oleh 5 peran, termasuk kurir dan pembayaran yang gagal. Pakai: node uji-acak.js [langkah] [seed]
'use strict';
const buat = require('./server'), contoh = require('./produk-contoh.json'), L = +process.argv[2] || 3000; let x = +process.argv[3] || 42;
const R = n => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) % n; }, pil = l => l[R(l.length)];
(async () => {
  let jam = Date.UTC(2026, 11, 13); const s = buat({ berkas: ':memory:', env: { RAHASIA_LOKAL: 'r' }, jam: () => jam }), { X, db, luar } = s; X.isiContoh(contoh);
  const bk = luar.kirim.buat; luar.kirim.buat = async (...a) => { await new Promise(r => setImmediate(r)); if (!R(5)) throw Error('kurir gagal'); return bk(...a); };
  const bb = luar.bayar.buat; luar.bayar.buat = async (...a) => { if (!R(6)) throw Error('tagihan gagal'); return bb(...a); };
  for (const p of X.PERAN) X.tambahPengguna(p, 'sandi-uji-panjang', p); await new Promise(r => s.srv.listen(0, '127.0.0.1', r)); const U = 'http://127.0.0.1:' + s.srv.address().port, kue = {};
  const minta = async (p, u, b, h = {}) => (await fetch(U + u, b === undefined ? { headers: { cookie: kue[p] || '' } } : { method: 'POST', headers: { 'content-type': 'application/json', cookie: kue[p] || '', ...h }, body: JSON.stringify(b) })).status;
  const login = async () => { for (const p of X.PERAN) kue[p] = (await fetch(U + '/api/masuk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nama: p, sandi: 'sandi-uji-panjang' }) })).headers.get('set-cookie').split(';')[0]; }; await login();
  const awal = Object.fromEntries(db.all('SELECT id,stok FROM produk').map(p => [p.id, p.stok])), ubah = {}, kode = {}, temu = [];
  const periksa = () => {
    for (const p of db.all('SELECT * FROM produk')) {
      const buka = db.get("SELECT COALESCE(SUM(b.jumlah),0) n FROM barang b JOIN pesanan o ON o.id=b.pesanan WHERE b.produk=? AND o.status IN('Menunggu bayar','Perlu dikirim','Membuat resi')", p.id).n, keluar = db.get("SELECT COALESCE(SUM(b.jumlah),0) n FROM barang b JOIN pesanan o ON o.id=b.pesanan WHERE b.produk=? AND o.status IN('Dikirim','Selesai')", p.id).n, balik = db.get("SELECT COALESCE(SUM(jumlah),0) n FROM retur WHERE produk=? AND catatan='Kembali ke stok'", p.id).n;
      if (p.dipesan !== buka) temu.push(`${p.sku} dipesan ${p.dipesan}, pesanan terbuka ${buka}`); if (p.stok !== awal[p.id] + (ubah[p.sku] || 0) - keluar + balik) temu.push(`${p.sku} stok tidak cocok dengan riwayat`);
      for (const k of db.all('SELECT * FROM pemetaan WHERE produk=?', p.id)) if (k.jumlah !== Math.max(0, p.stok - p.dipesan - p.cadangan)) temu.push(`${p.sku} angka sinkron ${k.kanal} basi`);
    }
    if (db.get("SELECT 1 FROM pesanan WHERE status IN('Dikirim','Selesai') AND bayar!='Lunas'")) temu.push('terkirim tanpa lunas'); if (db.get("SELECT 1 FROM pesanan WHERE status='Dibatalkan' AND bayar='Lunas'")) temu.push('batal tetapi masih lunas');
  };
  for (let i = 0; i < L && !temu.length; i++) {
    const p = pil(X.PERAN), o = db.get('SELECT * FROM pesanan ORDER BY RANDOM() LIMIT 1'), r = db.get('SELECT * FROM retur ORDER BY RANDOM() LIMIT 1'), sku = pil(contoh).sku, n = R(6) - 1;
    const a = [
      () => minta(p, '/api/pesanan', { pembeli: 'Uji', barang: [{ sku, jumlah: n }, { sku: pil(contoh).sku, jumlah: 1 }] }), () => minta(p, '/api/simulasi/toko', { kanal: pil(['shopee', 'tiktok', 'tokopedia']), luar: 'x' + R(400), barang: [{ sku, jumlah: n }] }),
      async () => { const v = R(41) - 20, k = await minta(p, `/api/produk/${sku}/stok`, { selisih: v }); if (k === 200) ubah[sku] = (ubah[sku] || 0) + v; return k; },
      ...(o ? [() => minta(p, `/api/pesanan/${o.nomor}/tagih`, { cara: pil(['qris', 'va', 'x']) }), async () => { const f = pil(['kirim', 'kirim', 'kirim', 'batal']); return (await Promise.all([minta(p, `/api/pesanan/${o.nomor}/${f}`, { alasan: 'uji' }), minta('Admin', `/api/pesanan/${o.nomor}/${pil(['kirim', 'batal'])}`, { alasan: 'uji' })]))[0]; },
        () => { const b = { order_id: o.nomor, status_code: '200', gross_amount: o.total + '.00', transaction_status: pil(['settlement', 'settlement', 'settlement', 'pending', 'expire', 'cancel']) }; b.signature_key = luar.bayar.tanda(b); return minta('', '/webhook/bayar', b); },
        () => minta('', '/webhook/kirim', { order_id: o.kirim_id, status: pil(['delivered', 'picked']) }, { 'x-rahasia': 'r' }), () => minta(p, '/api/retur', { nomor: o.nomor, sku: db.get('SELECT sku FROM barang b JOIN produk p ON p.id=b.produk WHERE pesanan=?', o.id).sku, jumlah: n, alasan: 'uji' })] : []),
      ...(r ? [() => minta(p, `/api/retur/${r.id}/${pil(['setujui', 'tolak', 'terima', 'refund'])}`, { layak: !!R(2), catatan: 'uji' }), () => minta('Admin', `/api/retur/${r.id}/${pil(['setujui', 'terima', 'refund'])}`, { layak: !!R(2) })] : []),
      () => minta(p, '/api/simulasi/toko', { kanal: pil(['shopee', 'tiktok', 'tokopedia']), luar: 'x' + R(400), versi: R(9), status: pil(['baru', 'batal']), hilang: !R(3), barang: [{ sku: pil([sku, sku, 'ASING']), jumlah: 1 + R(40) }] }), () => minta(p, `/api/produk/${sku}/cadangan`, { jumlah: R(20) }),
      async () => { if (R(2)) luar.toko.macet.add('shopee'); else luar.toko.macet.clear(); await Promise.all([X.jalankanSinkron(), minta('Admin', `/api/produk/${sku}/cadangan`, { jumlah: R(20) })]); if (!R(4)) await X.cekUlang(); const t = db.get('SELECT id FROM tertahan ORDER BY RANDOM()'); return t ? minta(p, `/api/tertahan/${t.id}/coba`, {}) : 200; },
      async () => { if (!R(15)) { jam += 5 * 36e5; await X.bersihkanKedaluwarsa(); await login(); } return 200; }
    ]; const k = await pil(a)(); kode[k] = (kode[k] || 0) + 1; if (k >= 500 && k !== 502) temu.push('galat server ' + k); periksa();
  }
  // Penutup: semua gangguan pulih, lalu angka di marketplace harus sama dengan gudang.
  luar.toko.macet.clear(); await X.cekUlang(); for (let i = 0; i < 9; i++) { jam += 36e5; await X.jalankanSinkron(500); } db.run("UPDATE pemetaan SET status='menunggu',coba=0,berikut=0 WHERE status='gagal'"); await X.jalankanSinkron(500);
  for (const m of db.all('SELECT * FROM pemetaan')) if (luar.toko.tiruan[m.kanal].stok[m.sku_luar] !== m.jumlah) temu.push(`${m.kanal} ${m.sku_luar} tidak sama setelah pulih`); periksa();
  console.log('langkah', L, 'jawaban', JSON.stringify(kode)); console.log('pesanan', JSON.stringify(db.all('SELECT status,bayar,COUNT(*) n FROM pesanan GROUP BY 1,2').map(y => `${y.status}/${y.bayar}:${y.n}`)), 'retur', JSON.stringify(db.all('SELECT status,COUNT(*) n FROM retur GROUP BY 1').map(y => y.status + ':' + y.n)));
  console.log(temu.length ? 'TEMUAN ' + temu.join('; ') : 'TEMUAN 0'); s.srv.closeAllConnections(); s.srv.close(); process.exitCode = temu.length ? 1 : 0;
})();
