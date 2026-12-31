/* Navipal Omnichannel, versi uji. Kerangka: gambar, dialog, menu, dan panggilan ke server. Isi halaman ada di halaman.js. */
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const e = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const num = n => Number(n).toLocaleString('id-ID'), rp = n => (n < 0 ? '-Rp' : 'Rp') + num(Math.abs(n)), uang = n => n === null || n === undefined ? 'Belum ada' : rp(n);
const tgl = (w, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(w).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', ...o }), jam = w => new Date(w).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const GBR = {
  dash: '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  box: '<path d="M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.600 3 5.500"/>',
  wa: '<path d="M4 20l1.300-4A8 8 0 1 1 8.300 19zM9 9c0 3.500 2.500 6 6 6"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8zM8.500 8.500h.01"/>',
  pay: '<path d="M3 6h18v12H3zM3 10h18M7 15h3"/>',
  live: '<circle cx="12" cy="12" r="2.500"/><path d="M7.500 16.500a6.300 6.300 0 0 1 0-9M16.500 7.500a6.300 6.300 0 0 1 0 9M4.700 19.300a10.300 10.300 0 0 1 0-14.600M19.300 4.700a10.300 10.300 0 0 1 0 14.600"/>',
  share: '<circle cx="6" cy="12" r="2.500"/><circle cx="17.500" cy="5.500" r="2.500"/><circle cx="17.500" cy="18.500" r="2.500"/><path d="m8.200 10.800 7-4M8.200 13.200l7 4"/>',
  shop: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M10 20v-5h4v5"/>',
  apps: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', next: '<path d="m9 5 7 7-7 7"/>', back: '<path d="m15 5-7 7 7 7"/>',
  pashmina: '<path d="M7 4h10v4c0 2-2 3-5 3S7 10 7 8zM8 10.500 6 20h4l1-9M14 10.800l1.500 7.200h3L16.500 9"/>',
  bergo: '<path d="M12 3c-4 0-6 3-6 7 0 4-1 7-2 9 5 2.500 11 2.500 16 0-1-2-2-5-2-9 0-4-2-7-6-7z"/><ellipse cx="12" cy="9.500" rx="3" ry="3.800"/>',
  segiempat: '<path d="M4 4h16v16H4zM4 20 20 4M7 7h2M15 17h2"/>',
  ciput: '<path d="M5 15c0-6 3-10 7-10s7 4 7 10c-4-2-10-2-14 0zM5 15v3c4-2 10-2 14 0v-3"/>',
  mukena: '<path d="M12 3c-3.500 0-5 2.500-5 5.500L4 16h16l-3-7.500C17 5.500 15.500 3 12 3zM8 16l-1 5h10l-1-5"/><ellipse cx="12" cy="8" rx="2.300" ry="2.800"/>',
  oneset: '<path d="M9 3 5 5.500 4 11h3v3h10v-3h3l-1-5.500L15 3c-1 1.500-5 1.500-6 0zM8 14l-.5 7H11l1-5 1 5h3.500L16 14"/>',
  gamis: '<path d="M9 3 6 5 4 12h3l-2 9h14l-2-9h3l-2-7-3-2c-1 1.500-5 1.500-6 0zM8.500 11h7"/>',
  tunik: '<path d="M9 3 4 6v6h3v7h10v-7h3V6l-5-3-3 5zM12 8v11"/>'
};
Object.assign(GBR, {
  retur: '<path d="M4 9h11a5 5 0 0 1 0 10H8M4 9l4-4M4 9l4 4"/>', lap: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3"/>', tim: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500"/>', masalah: '<path d="M12 4 3 20h18zM12 10v4M12 17v.5"/>',
  untung: '<path d="M4 17l5.500-5.500 4 4L20 9M15 8.500h5v5"/>',
  impor: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M4 19h16"/>', siar: '<path d="M4 10v4h3l8 5V5l-8 5zM18.500 9a4.500 4.500 0 0 1 0 6"/>', jamku: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', keluar: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'
});
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${GBR[n]}</svg>`;
const P = 'Pemilik', A = 'Admin', G = 'Gudang', L = 'Layanan pelanggan', K = 'Konten';
const KANAL = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia', wa: 'WhatsApp' }, TOKO = { shopee: KANAL.shopee, tiktok: KANAL.tiktok, tokopedia: KANAL.tokopedia };
const chn = c => `<span class="ch"><i class="dot c-${KANAL[c] ? c : 'lain'}"></i>${e(KANAL[c] || c)}</span>`;
const ava = n => `<span class="ava" aria-hidden="true">${e(String(n).split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase())}</span>`;
const NADA = { 'Perlu dikirim': 'warn', 'Menunggu bayar': 'warn', 'Membuat resi': 'warn', 'Perlu refund': 'warn', Menunggu: 'warn', 'Menunggu persetujuan': 'warn', Menipis: 'warn', baru: 'warn', Dikirim: 'info', 'Dikirim balik': 'info', Selesai: 'good', Terkirim: 'good', Lunas: 'good', Cocok: 'good', Tersedia: 'good', Aktif: 'good', Habis: 'bad', Dibatalkan: 'bad', Ditolak: 'bad' };
const st = (s, nada) => `<span class="st ${nada ?? NADA[s] ?? ''}">${e(s)}</span>`;
const opts = (a, v) => a.map(([k, n]) => `<option value="${e(k)}"${String(k) === String(v) ? ' selected' : ''}>${e(n)}</option>`).join('');
const F = (nama, isi, bantu = '') => `<label class="f"><span>${nama}</span>${isi}${bantu ? `<small>${bantu}</small>` : ''}</label>`;
const inp = (name, o = '') => `<input name="${name}" ${o} required>`;
// Judul kolom berakhiran > rata kanan. Di layar kecil tiap baris menjadi kartu.
const tabel = (h, l, kosong = 'Belum ada data.') => { const r = h.map(x => x.endsWith('>')), j = h.map(x => x.replace(/>$/, '')); return l.length ? `<div class="tw kt"><table><thead><tr>${j.map((x, i) => `<th${r[i] ? ' class="r"' : ''}>${x}</th>`).join('')}</tr></thead><tbody>${l.map(b => `<tr>${b.map((x, i) => `<td${r[i] ? ' class="r num"' : ''}${i && j[i] ? ` data-k="${j[i]}"` : ''}>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<div class="empty">${kosong}</div>`; };
const kartu = (judul, isi, { ket = '', kanan = '' } = {}) => `<section class="card"><div class="head"><div><h2>${judul}</h2>${ket ? `<p>${ket}</p>` : ''}</div>${kanan}</div>${isi}</section>`;
// Tombol yang langsung memanggil server. tanya = teks konfirmasi sebelum dijalankan.
const tb = (u, t, b = {}, { pri = false, tanya = '' } = {}) => `<button class="btn sm${pri ? ' pri' : ''}" data-u="${e(u)}" data-b="${e(JSON.stringify(b))}" data-tanya="${e(tanya)}">${t}</button>`;
const ta = (a, t, d = {}, kelas = 'btn sm') => `<button class="${kelas}" data-a="${a}"${Object.entries(d).map(([k, v]) => ` data-${k}="${e(v)}"`).join('')}>${t}</button>`;

let saya = null, tugas = {}, D = null, urut = 0, tt;
const S = { hari: 14, tbl: false, fk: '', fs: '', q: '', pq: '', ps: '', pn: 60, chat: null, buka: false, hasil: null };
const HAL = {}, AKSI = {}, KIRIM = {}, SARING = {}; // halaman, tombol, formulir, saringan
const punya = (...p) => p.includes(saya.peran);
const toast = t => { const x = $('#toast'); x.textContent = t; x.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => x.classList.remove('on'), 3600); };
async function api(u, b) {
  let r; try { r = await fetch('api/' + u, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); } catch { throw new Error('Server tidak bisa dihubungi. Periksa koneksi lalu coba lagi'); }
  const j = await r.json().catch(() => ({})); if (r.ok) return j;
  if (r.status === 401 && saya) { saya = null; dlg.close(); tampil(); } throw new Error(j.salah || 'Server sedang bermasalah. Coba lagi');
}
const dlg = $('#dlg');
function dialog(judul, isi, ok, kirim, data = {}) {
  dlg.innerHTML = `<form data-f="${kirim || ''}"${Object.entries(data).map(([k, v]) => ` data-${k}="${e(v)}"`).join('')}><div class="dh"><h2 id="dt">${judul}</h2><button type="button" class="icon-btn" data-a="tutup" aria-label="Tutup">${ic('x')}</button></div><div class="db form">${isi}<p class="salah" role="alert"></p></div><div class="df"><button type="button" class="btn" data-a="tutup">${ok ? 'Batal' : 'Tutup'}</button>${ok ? `<button class="btn pri">${ok}</button>` : ''}</div></form>`;
  if (!dlg.open) dlg.showModal(); (dlg.querySelector('.db input,.db select,.db textarea') || dlg.querySelector('.df .btn:last-child')).focus();
}
const rute = () => { const r = location.hash.slice(1); return HAL[r] && HAL[r].r.includes(saya.peran) ? r : Object.keys(HAL).find(k => HAL[k].r.includes(saya.peran)); };
function menu() {
  const r = rute(); $('#nav').innerHTML = URUT.map(k => { if (!k) return '<hr>'; const h = HAL[k]; if (!h.r.includes(saya.peran)) return ''; const n = h.n ? h.n(tugas) : 0; return `<a href="#${k}"${k === r ? ' aria-current="page"' : ''}>${ic(h.i)}${h.t}${h.segera ? '<span class="segera">Segera</span>' : n ? `<span class="cnt" aria-label="${n} menunggu">${n}</span>` : ''}</a>`; }).join('').replace(/(<hr>)+$/, '');
  $('#org').innerHTML = `${ava(saya.nama)}<div><b>${e(saya.nama)}</b><span>${e(saya.peran)}</span></div><button class="icon-btn" data-a="keluar" aria-label="Keluar" title="Keluar">${ic('keluar')}</button>`;
}
// Ukuran batang dipasang lewat JavaScript karena aturan keamanan halaman melarang gaya di dalam HTML.
const ukur = () => { for (const x of $$('[data-h]', $('#isi'))) x.style.height = `calc(${x.dataset.h}% - 2px)`; for (const x of $$('[data-y]', $('#isi'))) x.style.bottom = x.dataset.y + '%'; for (const x of $$('[data-w]', $('#isi'))) x.style.width = x.dataset.w + '%'; };
const gambar = () => { $('#isi').innerHTML = HAL[rute()].h(D); ukur(); if (rute() === 'whatsapp') { const m = $('.msgs'); if (m) m.scrollTop = m.scrollHeight; } };
async function tampil() {
  document.body.classList.toggle('luar', !saya); hideTip();
  if (!saya) { D = null; tugas = {}; $('#nav').innerHTML = $('#org').innerHTML = ''; document.title = 'Masuk, Navipal Omnichannel'; $('#isi').innerHTML = `<div class="masuk"><form class="card form" data-f="masuk"><div class="brand"><img src="aset/logo-navipal.png" alt="" width="44" height="44"><div><b>Navipal</b><span>Omnichannel</span></div></div><span class="mock-label">Versi uji, data contoh</span>${F('Nama', inp('nama', 'autocomplete="username" autocapitalize="none"'))}${F('Sandi', inp('sandi', 'type="password" autocomplete="current-password"'))}<p class="salah" role="alert"></p><button class="btn pri">Masuk</button></form></div>`; return; }
  const r = rute(), h = HAL[r], ke = ++urut; $('#judul').textContent = h.t; document.title = h.t + ', Navipal Omnichannel'; menu();
  try { const [d, t] = await Promise.all([h.muat ? h.muat() : null, api('tugas')]); if (ke !== urut || !saya) return; D = d; tugas = t; menu(); gambar(); }
  catch (x) { if (ke !== urut || !saya) return; D = null; $('#isi').innerHTML = `<section class="card empty"><p>${e(x.message)}</p><p>${ta('ulang', 'Coba lagi')}</p></section>`; }
}
const jalankan = async (tombol, f) => { if (tombol) tombol.disabled = true; try { await f(); return true; } catch (x) { const s = dlg.open ? $('.salah', dlg) : $('#isi .masuk .salah'); if (s) s.textContent = x.message; else toast(x.message); return false; } finally { if (tombol) tombol.disabled = false; } };
const selesai = async (pesan = 'Tersimpan') => { dlg.close(); await tampil(); toast(pesan); };
Object.assign(AKSI, {
  tutup: () => dlg.close(), ulang: () => tampil(), 'menu-buka': () => { document.body.classList.add('menu'); $('#nav a')?.focus(); }, 'menu-tutup': () => document.body.classList.remove('menu'), 'ke-isi': () => $('#isi').focus(),
  async keluar() { await api('keluar', {}); saya = null; Object.assign(S, { hasil: null, chat: null, q: '', pq: '' }); history.replaceState(null, '', location.pathname); await tampil(); }
});
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a],button[data-u]'); if (!b) { if (ev.target.closest('#nav a')) AKSI['menu-tutup'](); return; }
  if (b.tagName === 'A') ev.preventDefault();
  if (b.dataset.a) { try { await AKSI[b.dataset.a](b.dataset, b); } catch (x) { toast(x.message); } return; }
  if (b.dataset.tanya) return dialog('Pastikan dulu', `<p>${e(b.dataset.tanya)}</p>`, e(b.textContent), 'lanjut', { u: b.dataset.u, b: b.dataset.b });
  await jalankan(b, async () => { await api(b.dataset.u, JSON.parse(b.dataset.b)); await selesai(); });
});
document.addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.target, k = f.dataset.f, t = ev.submitter || $('.btn.pri', f); if (!k) return dlg.close(); const s = $('.salah', f); if (s) s.textContent = '';
  await jalankan(t, () => KIRIM[k](Object.fromEntries(new FormData(f)), f, ev.submitter));
});
document.addEventListener('input', ev => { const k = ev.target.dataset.s; if (k) SARING[k](ev.target.value, ev.target); });
KIRIM.masuk = async d => { await api('masuk', d); saya = await api('saya'); await tampil(); $('#isi').focus({ preventScroll: true }); };
KIRIM.lanjut = async (d, f) => { await api(f.dataset.u, JSON.parse(f.dataset.b)); await selesai(); };
addEventListener('hashchange', () => { if (!saya) return; AKSI['menu-tutup'](); dlg.close(); S.buka = false; S.hasil = null; tampil(); scrollTo(0, 0); $('#isi').focus({ preventScroll: true }); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') AKSI['menu-tutup'](); });
const tip = $('#tip'), hideTip = () => { tip.style.display = 'none'; };
for (const n of ['mouseover', 'focusin']) document.addEventListener(n, ev => { const c = ev.target.closest?.('.col'); if (!c || !D?.hari) return hideTip(); tip.innerHTML = tipIsi(+c.dataset.i); tip.style.display = 'block'; const r = c.getBoundingClientRect(), w = tip.offsetWidth; tip.style.left = Math.max(8, r.right + 10 + w < innerWidth ? r.right + 10 : r.left - w - 10) + 'px'; tip.style.top = Math.max(8, r.top) + 'px'; });
addEventListener('scroll', hideTip, { passive: true });
// Pesanan dan chat bisa masuk kapan saja. Dimuat ulang tiap 30 detik bila tidak sedang dipakai mengetik.
setInterval(() => { if (saya && !document.hidden && !dlg.open && HAL[rute()].segar && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement?.tagName) && !$('#isi input[name=isi]')?.value) tampil(); }, 3e4);
$('.burger').innerHTML = ic('menu');
document.addEventListener('DOMContentLoaded', () => api('saya').then(x => { saya = x; }).catch(() => { }).then(tampil));
