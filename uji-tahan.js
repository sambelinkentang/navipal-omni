// Uji ketahanan: server dimatikan paksa berkali-kali saat dipakai, lalu data diperiksa. Juga mengukur beban.
'use strict';
const { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { createHash } = require('node:crypto');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-')), DB = path.join(dir, 'a.db'), S = 'sandi-uji-panjang'; let salah = 0; const cek = (n, v) => { console.log(v ? 'OK   ' : 'GAGAL', n); if (!v) salah++; };
const nyala = () => new Promise((ok, no) => { const a = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { PATH: process.env.PATH, OMNI_DB: DB, RAHASIA_LOKAL: 'r', PORT: '0' } }); let t = ''; a.stdout.on('data', d => { t += d; const m = /127\.0\.0\.1:(\d+)/.exec(t); if (m) ok({ a, U: 'http://127.0.0.1:' + m[1] }); }); a.on('exit', () => no(Error('server tidak menyala: ' + t))); });
const mati = s => new Promise(r => { s.a.on('exit', r); s.a.kill('SIGKILL'); });
(async () => {
  const d0 = require('./db')(DB); require('./inti')(d0, require('./sambungan')({})).tambahPengguna('bos', S, 'Pemilik'); d0.tutup(); let kue;
  const P = (s, u, b) => fetch(s.U + u, { method: b === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', cookie: kue || '' }, body: b === undefined ? undefined : JSON.stringify(b) });
  const lunas = (s, o) => { const b = { order_id: o.nomor, status_code: '200', gross_amount: o.total + '.00', transaction_status: 'settlement' }; b.signature_key = createHash('sha512').update(b.order_id + b.status_code + b.gross_amount + 'r').digest('hex'); return P(s, '/webhook/bayar', b); };
  let s = await nyala(); kue = (await P(s, '/api/masuk', { nama: 'bos', sandi: S })).headers.get('set-cookie').split(';')[0]; const awal = new Map((await (await P(s, '/api/produk')).json()).map(p => [p.sku, p.stok])), diterima = new Set();
  for (let i = 0; i < 6; i++) {
    const kerja = [...Array(60)].map(async (_, n) => { try { const r = await P(s, '/api/pesanan', { pembeli: 'U', barang: [{ sku: 'CONTOH-0' + (1 + n % 8), jumlah: 1 }] }); if (r.status !== 200) return; const o = await r.json(); diterima.add(o.nomor); if (n % 2) { await lunas(s, o); if (n % 4 === 1) await P(s, `/api/pesanan/${o.nomor}/kirim`, {}); } } catch { } });
    await new Promise(r => setTimeout(r, 30 + i * 35)); await mati(s); await Promise.all(kerja); s = await nyala();
  }
  const d = require('./db')(DB); cek('basis data utuh', d.get('PRAGMA integrity_check').integrity_check === 'ok');
  cek(`semua ${diterima.size} pesanan yang sudah dijawab tetap ada`, diterima.size > 0 && [...diterima].every(n => d.get('SELECT 1 FROM pesanan WHERE nomor=?', n)));
  cek('stok dan dipesan cocok dengan pesanan', d.all('SELECT * FROM produk').every(p => { const n = st => d.get(`SELECT COALESCE(SUM(b.jumlah),0) n FROM barang b JOIN pesanan o ON o.id=b.pesanan WHERE b.produk=? AND o.status IN(${st})`, p.id).n; return p.dipesan === n("'Menunggu bayar','Perlu dikirim','Membuat resi'") && p.stok === awal.get(p.sku) - n("'Dikirim','Selesai'"); }));
  const gantung = d.all("SELECT nomor FROM pesanan WHERE status='Membuat resi'").length; console.log('tertahan di Membuat resi:', gantung); cek('sesi login tetap berlaku sesudah menyala lagi', (await P(s, '/api/saya')).status === 200);
  // Pesanan yang tertahan harus bisa dilihat dan dilepas orang
  d.run("UPDATE pesanan SET status='Membuat resi',mulai_resi=1 WHERE id=(SELECT id FROM pesanan WHERE status='Perlu dikirim' LIMIT 1)"); const g = d.get("SELECT nomor FROM pesanan WHERE status='Membuat resi'"); const m = await (await P(s, '/api/masalah')).json(); cek('pesanan tertahan di Membuat resi muncul di Perlu diperbaiki', (m.resi || []).some(x => x.nomor === g.nomor)); cek('dan bisa dilepas', (await P(s, `/api/pesanan/${m.resi[0].nomor}/lepas-resi`, {})).status === 200);
  const t = [], t0 = Date.now(); await Promise.all([...Array(40)].map(async () => { for (let i = 0; i < 25; i++) { const a = Date.now(), r = await P(s, ['/api/pesanan', '/api/produk', '/api/masalah', '/api/laporan'][i % 4]); await r.arrayBuffer(); t.push(Date.now() - a); if (r.status !== 200) salah++; } })); t.sort((a, b) => a - b); console.log(`beban: 40 pengguna, ${t.length} permintaan, ${Math.round(t.length / (Date.now() - t0) * 1000)}/detik, 95% di bawah ${t[Math.floor(t.length * .95)]} ms`);
  d.tutup(); await mati(s); fs.rmSync(dir, { recursive: true }); console.log(salah ? `GAGAL ${salah}` : 'SEMUA LOLOS'); process.exitCode = +!!salah;
})().catch(e => { console.error('STOP', e.message); process.exit(1); });
