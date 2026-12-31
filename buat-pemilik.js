// Membuat akun Pemilik pertama. Sandi diketik di terminal, tidak disimpan di riwayat perintah.
// Pakai: node buat-pemilik.js NAMA
'use strict';
const path = require('node:path'), rl = require('node:readline').createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const x = require('./inti')(require('./db')(process.env.OMNI_DB || path.join(__dirname, 'data', 'omni-uji.db')), {});
if (!process.argv[2]) { console.error('Pakai: node buat-pemilik.js NAMA'); process.exit(1); }
rl.question('Sandi (minimal 10 huruf): ', s => { try { x.tambahPengguna(process.argv[2], s, 'Pemilik'); console.log('\nAkun dibuat.'); } catch (e) { console.error('\n' + e.message); process.exitCode = 1; } rl.close(); });
rl._writeToOutput = t => { if (/Sandi/.test(t)) process.stdout.write('Sandi (minimal 10 huruf): '); };
