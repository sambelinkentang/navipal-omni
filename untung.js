// Harga modal dan untung per pesanan. Modal dicatat saat pesanan dibuat, jadi perubahan modal tidak mengubah untung yang lalu.
'use strict';
module.exports = ({ db, jam, X, Tolak, bulat, catat }) => ({
  catatModal(pesanan, p) { if (p.modal !== null) db.run('INSERT OR IGNORE INTO modal_barang VALUES(?,?,?)', pesanan, p.id, p.modal); },
  // Pesanan yang modalnya belum tercatat selalu dilengkapi. semua=true juga mengganti yang sudah tercatat (untuk salah ketik).
  ubahModal(sku, modal, semua, siapa) {
    bulat(modal, 0, 'Harga modal');
    db.tx(() => {
      const p = db.get('SELECT * FROM produk WHERE sku=?', String(sku)); if (!p) throw new Tolak(`SKU ${sku} tidak ditemukan`, 404);
      db.run('UPDATE produk SET modal=? WHERE id=?', modal, p.id); if (semua === true) db.run('UPDATE modal_barang SET modal=? WHERE produk=?', modal, p.id);
      db.run('INSERT OR IGNORE INTO modal_barang SELECT pesanan,produk,? FROM barang WHERE produk=?', modal, p.id);
      if (p.modal !== modal || semua === true) catat(siapa, `Harga modal ${p.sku}: ${modal}${semua === true ? ', termasuk pesanan lama' : ''}`);
    });
  },
  ubahBanyakModal(isi, semua, siapa) { if (!Array.isArray(isi) || !isi.length || isi.length > 200) throw new Tolak('Isi 1 sampai 200 harga modal'); db.tx(() => { for (const x of isi) X.ubahModal(x?.sku, x?.modal, semua, siapa); }); return { disimpan: isi.length }; },
  untung(hari) {
    if (![7, 14, 30, 90].includes(hari)) throw new Tolak('Rentang tidak dikenal'); const H = 864e5, W = 7 * 36e5, mulai = (Math.floor((jam() + W) / H) - hari + 1) * H - W;
    const l = db.all("SELECT o.id,o.nomor,o.luar,o.kanal,o.pembeli,o.status,o.total,o.dibuat,s.payout FROM pesanan o LEFT JOIN settlement s ON s.kanal=o.kanal AND s.luar=o.luar WHERE o.bayar='Lunas' AND o.status!='Dibatalkan' AND o.dibuat>=? ORDER BY o.dibuat DESC,o.id DESC", mulai).map(o => {
      const b = db.all('SELECT b.produk,b.jumlah,m.modal,p.sku FROM barang b JOIN produk p ON p.id=b.produk LEFT JOIN modal_barang m ON m.pesanan=b.pesanan AND m.produk=b.produk WHERE b.pesanan=?', o.id), r = db.all("SELECT * FROM retur WHERE pesanan=? AND status!='Ditolak'", o.id), selesai = r.filter(x => x.status === 'Selesai');
      const kosong = b.filter(x => x.modal === null).map(x => x.sku), toko = o.kanal !== 'wa', cair = o.payout !== null;
      // Barang retur yang layak jual kembali ke stok, jadi modalnya tidak hilang. Yang rusak tetap dihitung sebagai biaya.
      const modal = kosong.length ? null : b.reduce((n, x) => n + x.modal * x.jumlah, 0) - selesai.filter(x => x.catatan === 'Kembali ke stok').reduce((n, x) => n + x.jumlah * b.find(y => y.produk === x.produk).modal, 0);
      // Dana yang cair adalah angka akhir dari toko. Refund hanya dikurangkan bila belum ada angka itu.
      const refund = cair ? 0 : selesai.reduce((n, x) => n + x.nilai, 0), potongan = cair ? o.total - o.payout : toko ? null : 0, untung = modal === null ? null : o.total - (potongan || 0) - refund - modal;
      const ket = kosong.length ? 'Modal belum diisi' : r.length > selesai.length ? 'Retur berjalan' : cair && selesai.length ? 'Ada retur, cek pencairan' : potongan === null ? 'Sementara, potongan belum ada' : 'Final';
      return { nomor: o.nomor, luar: o.luar, kanal: o.kanal, pembeli: o.pembeli, dibuat: o.dibuat, total: o.total, potongan, refund, modal, untung, kosong, ket };
    });
    const h = l.filter(x => x.untung !== null), jml = k => h.reduce((n, x) => n + (x[k] || 0), 0);
    return { ringkas: { pesanan: l.length, dihitung: h.length, final: h.filter(x => x.ket === 'Final').length, rugi: h.filter(x => x.untung < 0).length, penjualan: jml('total'), potongan: jml('potongan'), refund: jml('refund'), modal: jml('modal'), untung: jml('untung') }, pesanan: l.slice(0, 500), modal: db.all('SELECT sku,nama,harga,modal FROM produk ORDER BY modal IS NOT NULL,COALESCE(induk,id),id') };
  }
});
