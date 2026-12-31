// Sambungan ke luar. Mode 'lokal' = tiruan tanpa jaringan. Mode 'sandbox' hanya menuju alamat uji resmi.
// Kunci dibaca dari variabel lingkungan dan tidak pernah dicetak.
'use strict';
const { createHash, createHmac, timingSafeEqual } = require('node:crypto');
const sama = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && timingSafeEqual(x, y); };
module.exports = (env = process.env, ambil = fetch) => {
  async function kirim(nama, url, opsi) {
    let r; try { r = await ambil(url, { ...opsi, signal: AbortSignal.timeout(15000), redirect: 'error' }); } catch { throw new Error(nama + ' tidak bisa dihubungi'); }
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${nama} menolak permintaan (${r.status})`); return j;
  }
  const json = (h, b) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
  const M = env.MIDTRANS_SERVER_KEY, B = env.BITESHIP_KEY, W = env.WA_TOKEN;
  if (B && !B.startsWith('biteship_test')) throw new Error('BITESHIP_KEY bukan kunci mode uji. Server tidak dijalankan.');
  const izin = (env.WA_PENERIMA_UJI || '').split(',').map(x => x.replace(/\D/g, '')).filter(Boolean);
  if (izin.length > 5) throw new Error('WA_PENERIMA_UJI maksimal 5 nomor.');
  const rahasia = { bayar: M || env.RAHASIA_LOKAL, kirim: env.BITESHIP_WEBHOOK_RAHASIA || (!B && env.RAHASIA_LOKAL), wa: env.WA_APP_SECRET || (!W && env.RAHASIA_LOKAL), shopee: env.SHOPEE_WEBHOOK_RAHASIA || env.RAHASIA_LOKAL, tiktok: env.TIKTOK_WEBHOOK_RAHASIA || env.RAHASIA_LOKAL };
  return {
    mode: { bayar: M ? 'sandbox' : 'lokal', kirim: B ? 'sandbox' : 'lokal', wa: W ? 'sandbox' : 'lokal' },
    bayar: {
      async buat(o, cara = 'qris') {
        if (!M) return cara === 'qris' ? { cara, qr: 'CONTOH-QRIS-' + o.nomor } : { cara, va: 'CONTOH-VA-' + o.nomor };
        const j = await kirim('Midtrans', 'https://api.sandbox.midtrans.com/v2/charge', json({ authorization: 'Basic ' + Buffer.from(M + ':').toString('base64') }, { payment_type: cara === 'qris' ? 'qris' : 'bank_transfer', transaction_details: { order_id: o.nomor, gross_amount: o.total }, ...(cara === 'qris' ? {} : { bank_transfer: { bank: 'bca' } }) }));
        if (!/^2/.test(j.status_code || '')) throw new Error(`Midtrans menolak tagihan (${j.status_code || 'tanpa kode'})`);
        return cara === 'qris' ? { cara, qr: (j.actions || []).find(a => a.name === 'generate-qr-code')?.url } : { cara, va: j.va_numbers?.[0]?.va_number };
      },
      tanda: b => createHash('sha512').update(`${b.order_id}${b.status_code}${b.gross_amount}${rahasia.bayar}`).digest('hex'),
      sah(b) { return !!rahasia.bayar && sama(b.signature_key, this.tanda(b)); }
    },
    // Marketplace tiruan. Shopee dan TikTok Shop menyusul setelah akun developer ada; bentuk fungsinya tetap.
    toko: (() => { const g = { shopee: { stok: {}, pesanan: [] }, tiktok: { stok: {}, pesanan: [] }, tokopedia: { stok: {}, pesanan: [] } }; return { tiruan: g, macet: new Set(), async setStok(k, s, n) { if (this.macet.has(k)) throw new Error(k + ' tidak menjawab'); g[k].stok[s] = n; }, async pesanan(k) { if (this.macet.has(k)) throw new Error(k + ' tidak menjawab'); return g[k].pesanan.slice(-200); }, async stok(k) { return { ...g[k].stok }; },
      // Webhook Shopee/TikTok: belum ada kunci nyata (pagar BRIEF-IMPOR-CSV-WEBHOOK-STUB), jadi rahasia.shopee/tiktok
      // kosong di server sungguhan -- selalu menolak, sama seperti wa/kirim sebelum kuncinya diisi. Header sama
      // dengan webhook/kirim (`x-rahasia`) karena format tanda tangan asli Shopee/TikTok belum diverifikasi.
      sah(kanal, h) { const r = kanal === 'shopee' ? rahasia.shopee : kanal === 'tiktok' ? rahasia.tiktok : null; return !!r && sama(h['x-rahasia'], r); } }; })(),
    kirim: {
      async buat(o, barang, tujuan) {
        if (!B) return { id: 'LOKAL-' + o.nomor, resi: 'CONTOH-' + o.nomor };
        const asal = { origin_contact_name: 'Gudang uji', origin_contact_phone: env.ASAL_TELEPON, origin_address: env.ASAL_ALAMAT, origin_postal_code: +env.ASAL_KODEPOS };
        const j = await kirim('Biteship', 'https://api.biteship.com/v1/orders', json({ authorization: 'Bearer ' + B }, { ...asal, destination_contact_name: o.pembeli, destination_contact_phone: o.telepon || env.ASAL_TELEPON, destination_address: tujuan?.alamat || env.ASAL_ALAMAT, destination_postal_code: +(tujuan?.kodepos || env.ASAL_KODEPOS), courier_company: env.KURIR || 'jne', courier_type: env.KURIR_JENIS || 'reg', delivery_type: 'now', reference_id: o.nomor, items: barang.map(b => ({ name: b.nama, value: b.harga, quantity: b.jumlah, weight: 200 })) }));
        return { id: j.id, resi: j.courier?.waybill_id || 'Menunggu kurir' };
      },
      sah: h => !!rahasia.kirim && sama(h['x-rahasia'], rahasia.kirim)
    },
    wa: {
      boleh: t => !W || izin.includes(t),
      async kirim(telepon, isi) {
        if (!W) return 'tersimpan (lokal)';
        if (!izin.includes(telepon)) return 'ditahan: bukan nomor uji';
        await kirim('WhatsApp', `https://graph.facebook.com/${env.WA_VERSI || 'v23.0'}/${env.WA_PHONE_ID}/messages`, json({ authorization: 'Bearer ' + W }, { messaging_product: 'whatsapp', to: telepon, type: 'text', text: { body: isi } }));
        return 'terkirim';
      },
      tanda: mentah => 'sha256=' + createHmac('sha256', rahasia.wa || '').update(mentah).digest('hex'),
      sah(h, mentah) { return !!rahasia.wa && sama(h['x-hub-signature-256'], this.tanda(mentah)); },
      verif: q => !!env.WA_VERIFY_TOKEN && q.get('hub.mode') === 'subscribe' && sama(q.get('hub.verify_token'), env.WA_VERIFY_TOKEN)
    }
  };
};
