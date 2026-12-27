const KEY = 'arteknik';
// Di APK data disimpan ke berkas lewat MainActivity.kt, di browser ke localStorage.
const native = window.Android;
const store = native ? { get: k => native.load(k), set(k, text) { if (!native.save(k, text)) throw new Error('Gagal menulis'); } }
  : { get: k => localStorage.getItem(k), set: (k, text) => localStorage.setItem(k, text) };
if (native) document.documentElement.classList.add('native');
const $ = (q, el = document) => el.querySelector(q);
const app = $('#app');

// Templat: semua nilai di-escape otomatis, kecuali hasil h`` lain.
const h = (parts, ...values) => ({ html: parts.reduce((out, p, i) => out + show(values[i - 1]) + p) });
const show = v => v == null || v === false ? '' : Array.isArray(v) ? v.map(show).join('')
  : v.html !== undefined ? v.html : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const ICONS = {
  home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', tool: 'M14.7 6.3a4 4 0 0 0 5 5L11 20a2.8 2.8 0 0 1-4-4l8.7-8.7M14.7 6.3l2.8-2.8a5.5 5.5 0 0 1 3.2 5.2',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M18 14.5a7 7 0 0 1 4 6.5', wallet: 'M3 6h16a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2zM3 6l12-3v3M16 13h2',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', plus: 'M12 5v14M5 12h14', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  in: 'M12 4v16M5 13l7 7 7-7', out: 'M12 20V4M5 11l7-7 7 7', swap: 'M4 8h15l-4-4M20 16H5l4 4', x: 'M6 6l12 12M18 6L6 18', eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 4l16 16', doc: 'M6 3h8l4 4v14H6zM9 11h6M9 15h6',
};
const icon = n => h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

let db = load(), dial = false;
// Pilihan tampilan yang tidak perlu disimpan.
const ui = { finance: 'tx', mode: 'month', day: today(), jobs: 'aktif', from: L.monthRange(today())[0], to: today(), report: 'month', search: '', wallet: '' };

function today() { return L.iso(new Date()); }
function clock() { return new Date().toTimeString().slice(0, 5); }
function load() {
  const text = store.get(KEY);
  if (!text) return L.fresh();
  try { const d = JSON.parse(text); if (L.validBackup(d)) return d; } catch { /* ditangani di bawah */ }
  // Data rusak disimpan terpisah, bukan ditimpa.
  store.set(KEY + '-rusak', text);
  setTimeout(() => toast('Data tersimpan rusak. Pulihkan dari berkas cadangan.'));
  return L.fresh();
}
// shortcut: seluruh data ditulis ulang tiap simpan, ganti ke SQLite bila catatan mencapai puluhan ribu
function save() {
  try { store.set(KEY, JSON.stringify(db)); }
  catch { db = load(); toast('Gagal menyimpan, memori penuh.'); return false; }
  syncReminders();
  return true;
}
function syncReminders() { native?.setReminders(JSON.stringify(L.reminders(db, new Date()))); }
function toast(text) {
  $('.toast')?.remove();
  app.insertAdjacentHTML('beforeend', h`<div class="toast" role="status">${text}</div>`.html);
  setTimeout(() => $('.toast')?.remove(), 3500);
}
function ask(title, text, ok = 'Hapus') {
  document.body.insertAdjacentHTML('beforeend', h`<dialog><h2>${title}</h2><p>${text}</p><form method="dialog" class="actions" style="flex-direction:row">
    <button class="btn soft" value="">Batal</button><button class="btn" value="ok">${ok}</button></form></dialog>`.html);
  const box = document.body.lastElementChild;
  box.showModal();
  return new Promise(done => box.addEventListener('close', () => { box.remove(); done(box.returnValue === 'ok'); }));
}

const TABS = [['beranda', 'Beranda', 'home'], ['servis', 'Servis', 'tool'], ['pelanggan', 'Pelanggan', 'people'], ['keuangan', 'Keuangan', 'wallet'], ['pengaturan', 'Pengaturan', 'gear']];
const STATUS = { terlambat: ['Terlambat', '#B3261E'], 'hari ini': ['Hari ini', '#8F5600'], '7 hari': ['Segera', '#3D2F00', '#FFD43B'], terjadwal: ['Terjadwal', '#1462A8'], selesai: ['Selesai', '#23702A'] };
const CATEGORY = { in: ['Servis AC', 'Penjualan', 'Pendapatan lain'], out: ['Sparepart & freon', 'Transport', 'Alat kerja', 'Upah', 'Makan', 'Biaya lain'] };
const COLORS = ['#1769C2', '#12395B', '#0B6E5F', '#6A3FB5', '#B03A2E'];
const empty = text => h`<div class="empty">${icon('doc')}<p>${text}</p></div>`;
const pill = ([label, color, fill]) => h`<span class="pill" style="--c:${color};${fill && `background:${fill}`}">${label}</span>`;
const options = (list, selected) => list.map(([v, label]) => h`<option value="${v}" ${v === selected && 'selected'}>${label}</option>`);
const money = (name, label, value, extra) => h`<label>${label}<input name="${name}" data-money inputmode="numeric" autocomplete="off" value="${value ? value.toLocaleString('id-ID') : ''}" placeholder="0" ${extra}></label>`;
const dateTime = (date, time, label = 'Tanggal') => h`<div class="two"><label>${label}<input type="date" name="date" value="${date}" required></label><label>Jam<input type="time" name="time" value="${time}" required></label></div>`;
const walletField = (value, label = 'Dompet', name = 'wallet', none) => h`<label>${label}<select name="${name}">${none && h`<option value="0">Tanpa dompet</option>`}${options(db.wallets.map(w => [w.id, w.name]), value)}</select></label>`;
const note = (value, label = 'Catatan (opsional)', name = 'note') => h`<label>${label}<textarea name="${name}">${value}</textarea></label>`;
const three = t => h`<div class="card three">${[['Pemasukan', t.income], ['Pengeluaran', t.expense], ['Laba', t.net]].map(([l, v]) => h`<div><small>${l}</small><b>${L.rp(v)}</b></div>`)}</div>`;
const tabs = (key, list) => h`<div class="tabs">${list.map(([v, label]) => h`<button data-act="ui" data-key="${key}" data-value="${v}" aria-pressed="${ui[key] === v}">${label}</button>`)}</div>`;
// Nilai pilihan: "w2" berarti 2 minggu, "3" berarti 3 bulan, "0" tidak diingatkan.
const REPEAT = [['0', 'Tidak perlu'], ...[1, 2, 3].map(n => [`w${n}`, `${n} minggu lagi`]), ...[1, 2, 3, 4, 6, 12].map(n => [`${n}`, `${n} bulan lagi`])];
const WARRANTY = [['0', 'Tanpa garansi'], ...[1, 2, 3].map(n => [`w${n}`, `${n} minggu`]), ...[1, 2, 3, 6, 12].map(n => [`${n}`, `${n} bulan`])];
const spanCode = s => !s ? '0' : s.weeks ? `w${s.weeks}` : `${s.months}`;
const spanOf = v => v[0] === 'w' ? { months: 0, weeks: Number(v.slice(1)) } : { months: Number(v), weeks: 0 };
const warrantyField = j => h`<label>Garansi servis<select name="warranty">${options(WARRANTY, spanCode(j.warranty))}</select></label>`;
const warrantyOf = f => f.get('warranty') === '0' ? null : spanOf(f.get('warranty'));
function warrantyRow(j) {
  const left = L.warrantyDays(j, today()), active = left >= 0;
  return h`<a class="row" href="#/servis/${j.id}"><span class="grow">${j.items.map(i => i.name).join(', ')}<br><small>${active ? 'Berlaku sampai' : 'Berakhir'} ${L.dateText(L.warrantyEnd(j))}${active && ` · ${left ? `sisa ${left} hari` : 'hari terakhir'}`}</small></span>
    ${pill(active ? ['Aktif', '#23702A'] : ['Habis', '#5C6875'])}</a>`;
}
const activeJobs = () => db.jobs.filter(j => !j.done).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
const statusOf = j => L.jobStatus(j, today(), clock());

function jobCard(j) {
  const c = L.find(db.customers, j.customerId), due = j.done && L.jobDue(db, j);
  return h`<a class="card" href="#/servis/${j.id}"><div class="head"><b class="strong">${c.name}</b>${pill(STATUS[statusOf(j)])}</div>
    <div>${j.items.map(i => i.name).join(', ')}</div><small>${L.dateText(j.done || j.date)}${!j.done && ' · ' + j.time} · ${L.rp(L.jobTotal(j))}</small>
    ${due > 0 && h`<div class="strong" style="color:var(--bad)">Belum dibayar ${L.rp(due)}</div>`}</a>`;
}
/** Dengan [walletId], transfer diberi tanda masuk atau keluar dari sisi dompet itu dan tanggalnya ikut tampil. */
function txRow(t, walletId) {
  const [ic, color, sign] = t.type === 'in' ? ['in', '#1477C9', '+'] : t.type === 'out' ? ['out', '#E0672A', '-'] : ['swap', '#5C6875', !walletId ? '' : L.walletChange(t, walletId) > 0 ? '+' : '-'];
  const w = id => id ? L.find(db.wallets, id).name : 'Tanpa dompet';
  const to = t.jobId ? `servis/${t.jobId}` : t.loanId ? `pinjaman/${t.loanId}` : `transaksi/${t.id}`;
  return h`<a class="row" href="#/${to}"><span class="badge" style="--c:${color}">${icon(ic)}</span>
    <span class="grow">${t.category}<br><small>${[walletId && L.dateText(t.date), t.note, t.to ? `${w(t.wallet)} → ${w(t.to)}` : !walletId && w(t.wallet)].filter(Boolean).join(' · ')}</small></span><b>${sign}${L.rp(t.amount)}</b></a>`;
}
const period = () => ui.mode === 'day' ? [ui.day, ui.day] : L.monthRange(ui.day);
const periodBar = () => h`<div class="period"><button class="icon" data-act="shift" data-value="-1" aria-label="Sebelumnya">${icon('back')}</button>
  <span>${ui.mode === 'day' ? L.dateText(ui.day) : L.dateText(ui.day, { month: 'long', year: 'numeric' })}</span>
  <button class="icon" data-act="shift" data-value="1" aria-label="Berikutnya">${icon('next')}</button></div>`;

const FINANCE = {
  tx() {
    const [from, to] = period(), days = {};
    L.newest(L.inRange(db, from, to)).forEach(t => (days[t.date] ||= []).push(t));
    return h`${tabs('mode', [['day', 'Harian'], ['month', 'Bulanan']])}${periodBar()}${three(L.totals(db, from, to))}
      ${Object.entries(days).map(([d, list]) => h`<section class="card"><h2>${L.dateText(d)}</h2>${list.map(t => txRow(t))}</section>`)}
      ${!Object.keys(days).length && empty('Belum ada transaksi')}`;
  },
  wallet() {
    return h`<div class="card hero"><small>Total saldo</small><b>${L.rp(L.sum(db.wallets, w => L.walletBalance(db, w.id)))}</b></div>
      <div class="card">${db.wallets.map(w => {
        const open = ui.wallet === String(w.id), list = open ? L.walletHistory(db, w.id) : [];
        return h`<button class="row" data-act="ui" data-key="wallet" data-value="${open ? '' : w.id}" aria-expanded="${open}"><span class="grow">${w.name}</span><b>${L.rp(L.walletBalance(db, w.id))}</b><span class="chevron">${icon('next')}</span></button>
          ${open && h`<div class="history"><div class="head"><small>${list.length} transaksi</small><a class="btn soft" href="#/dompet/${w.id}">Ubah dompet</a></div>
            ${list.map(t => txRow(t, w.id))}<div class="row"><span class="grow">Saldo awal</span><b>${L.rp(w.opening)}</b></div></div>`}`;
      })}</div>`;
  },
  report() {
    const custom = ui.report === 'custom', [from, to] = custom ? [ui.from, ui.to] : L.monthRange(ui.day), t = L.totals(db, from, to);
    const block = (type, title, color) => {
      const list = L.byCategory(db, from, to, type), top = list[0]?.[1];
      return h`<section class="card"><h2>${title}</h2>${list.map(([name, v]) => h`<div style="--c:${color};padding-top:12px"><div class="head"><span>${name}</span><b class="strong">${L.rp(v)}</b></div>
        <div class="meter"><i style="width:${v / top * 100}%"></i></div></div>`)}${!list.length && h`<p class="muted">Belum ada data</p>`}</section>`;
    };
    if (!custom) ui.mode = 'month';
    return h`${tabs('report', [['month', 'Bulanan'], ['custom', 'Pilih tanggal']])}
      ${custom ? h`<div class="grid"><label>Dari<input type="date" data-range="from" value="${ui.from}"></label><label>Sampai<input type="date" data-range="to" value="${ui.to}"></label></div>` : periodBar()}
      ${three(t)}${block('in', 'Pemasukan per kategori', '#1477C9')}${block('out', 'Pengeluaran per kategori', '#E0672A')}
      <button class="btn soft" data-act="csv" data-from="${from}" data-to="${to}">Unduh laporan (Excel/CSV)</button>`;
  },
  loan() {
    const open = dir => L.sum(db.loans.filter(l => l.dir === dir), l => L.loanDue(db, l)), debts = L.customerDebts(db);
    const rows = [
      ...db.loans.map(l => ({ id: l.id, to: `pinjaman/${l.id}`, name: l.name, date: l.date, due: L.loanDue(db, l), kind: l.dir === 'give' ? 'Saya pinjamkan' : 'Saya pinjam',
        info: l.due ? 'tempo ' + L.dateText(l.due) : L.dateText(l.date), ic: l.dir === 'give' ? 'out' : 'in', color: l.dir === 'give' ? '#E0672A' : '#1477C9' })),
      ...debts.map(j => {
        const paid = L.newest(db.tx.filter(t => t.jobId === j.id))[0];
        return { id: j.id, to: `servis/${j.id}`, name: L.find(db.customers, j.customerId).name, date: j.done, due: L.jobDue(db, j), kind: 'Tagihan servis', info: L.dateText(j.done), paid: paid && L.dateText(paid.date), ic: 'tool', color: '#E0672A' };
      }),
    // Yang belum lunas di atas, lalu yang terbaru.
    ].sort((a, b) => (b.due > 0) - (a.due > 0) || b.date.localeCompare(a.date) || b.id - a.id);
    return h`<div class="grid"><div class="card stat"><small>Piutang saya</small><b style="font-size:18px">${L.rp(open('give') + L.sum(debts, j => L.jobDue(db, j)))}</b></div><div class="card stat"><small>Hutang saya</small><b style="font-size:18px">${L.rp(open('get'))}</b></div></div>
      ${rows.length ? h`<div class="card">${rows.map(r => h`<a class="row" href="#/${r.to}"><span class="badge" style="--c:${r.color}">${icon(r.ic)}</span>
        <span class="grow">${r.name}<br><small>${r.kind} · ${r.due ? r.info : r.paid ? 'Lunas ' + r.paid : 'Lunas'}</small></span><b>${L.rp(r.due)}</b></a>`)}</div>` : empty('Belum ada pinjaman')}`;
  },
};

/** Tiap halaman mengembalikan { title, body, tab?, add? }. */
const PAGES = {
  beranda() {
    const now = today(), hidden = db.settings.hideBalance, jobs = activeJobs(), count = s => jobs.filter(j => statusOf(j) === s).length;
    const months = [5, 4, 3, 2, 1, 0].map(n => { const m = L.addMonths(now.slice(0, 7) + '-01', -n); return [m, L.totals(db, ...L.monthRange(m))]; });
    const picked = months.find(([m]) => m.slice(0, 7) === ui.day.slice(0, 7)) || months[5];
    const top = Math.max(1, ...months.flatMap(([, t]) => [t.income, t.expense])), unpaid = db.jobs.filter(j => j.done && L.jobDue(db, j));
    const stat = (label, value, color) => h`<div class="card stat"><small><i class="dot" style="--c:${color}"></i>${label}</small><b>${value}</b></div>`;
    return { title: db.settings.business, tab: 'beranda', body: h`
      ${native && !native.notificationsOn() && h`<div class="card"><p>Notifikasi mati, jadi pengingat servis tidak akan muncul.</p><button class="btn" style="margin-top:10px" data-act="notify">Aktifkan pengingat</button></div>`}
      ${!db.customers.length && !db.tx.length && h`<div class="card"><h2>Selamat datang</h2><p class="muted" style="margin:6px 0 12px">Mulai dengan menambah jadwal servis, atau lihat dulu dengan data contoh.</p>
        <div class="actions"><a class="btn" href="#/servis/baru">Tambah servis</a><button class="btn soft" data-act="demo">Isi data contoh</button></div></div>`}
      <div class="card hero head"><div><small>Total saldo</small><b>${hidden ? 'Rp ••••••' : L.rp(L.sum(db.wallets, w => L.walletBalance(db, w.id)))}</b></div>
        <button class="icon" data-act="hideBalance" aria-label="${hidden ? 'Tampilkan' : 'Sembunyikan'} saldo">${icon(hidden ? 'eyeOff' : 'eye')}</button></div>
      <div class="grid">${stat('Terlambat', count('terlambat'), '#B3261E')}${stat('Servis hari ini', count('hari ini'), '#B26A00')}${stat('7 hari ke depan', count('7 hari'), '#1477C9')}${stat('Pelanggan', db.customers.length, '#12395B')}</div>
      ${unpaid.length > 0 && h`<button class="card head" data-act="ui" data-key="jobs" data-value="tagihan" data-go="servis"><span>Tagihan belum dibayar (${unpaid.length})</span><b class="strong">${L.rp(L.sum(unpaid, j => L.jobDue(db, j)))}</b></button>`}
      <section class="card"><h2>Arus kas 6 bulan</h2><small><i class="dot" style="--c:var(--in)"></i>Pemasukan &nbsp; <i class="dot" style="--c:var(--out)"></i>Pengeluaran</small>
        <div class="chart">${months.map(([m, t]) => h`<button data-act="ui" data-key="day" data-value="${m}" aria-pressed="${m === picked[0]}" aria-label="${L.dateText(m, { month: 'long' })}: pemasukan ${L.rp(t.income)}, pengeluaran ${L.rp(t.expense)}">
          <div class="bars"><i style="--c:var(--in);height:${t.income / top * 100}%"></i><i style="--c:var(--out);height:${t.expense / top * 100}%"></i></div><span>${L.dateText(m, { month: 'short' })}</span></button>`)}</div>
        <div class="three" style="padding-bottom:0">${[['Pemasukan', picked[1].income], ['Pengeluaran', picked[1].expense], ['Laba', picked[1].net]].map(([l, v]) => h`<div><small>${l}</small><b>${L.rp(v)}</b></div>`)}</div></section>
      <h2>Servis terdekat (${jobs.length})</h2>${jobs.map(jobCard)}${!jobs.length && empty('Belum ada jadwal servis')}` };
  },

  servis(id) {
    if (id === 'baru' || location.hash.includes('/ubah')) return jobForm(id === 'baru' ? null : L.find(db.jobs, id));
    if (id) return jobDetail(L.find(db.jobs, id));
    const list = ui.jobs === 'aktif' ? activeJobs() : L.finishedJobs(db).filter(j => ui.jobs === 'selesai' || L.jobDue(db, j));
    return { title: 'Servis AC', tab: 'servis', add: '#/servis/baru', body: h`${tabs('jobs', [['aktif', 'Jadwal'], ['selesai', 'Selesai'], ['tagihan', 'Belum dibayar']])}
      ${list.map(jobCard)}${!list.length && empty(ui.jobs === 'aktif' ? 'Belum ada jadwal servis' : 'Belum ada data')}` };
  },

  selesai(id) {
    const j = L.find(db.jobs, id), due = L.jobDue(db, j);
    return { title: j.done ? 'Ubah info pembayaran' : 'Selesaikan servis', body: h`<form data-form="${j.done ? 'payJob' : 'completeJob'}" data-id="${j.id}">
      <div class="card"><div class="head"><span>${L.find(db.customers, j.customerId).name}</span><b class="strong">${L.rp(due)}</b></div><small>${j.done ? 'Sisa tagihan' : 'Total biaya. Ubah rinciannya lewat tombol Ubah di halaman servis.'}</small></div>
      ${dateTime(today(), clock(), j.done ? 'Tanggal' : 'Tanggal selesai')}${money('amount', j.done ? 'Jumlah dibayar' : 'Dibayar sekarang (kosongkan bila belum)', due)}${walletField(db.wallets[0].id, 'Masuk ke dompet')}
      ${!j.done && h`${warrantyField(j)}<label>Ingatkan servis berikutnya<select name="repeat">${options(REPEAT, spanCode(j))}</select></label>`}<button class="btn">Simpan</button></form>` };
  },

  pelanggan(id) {
    if (id === 'baru' || location.hash.includes('/ubah')) {
      const c = id === 'baru' ? { name: '', phone: '', address: '', units: '', note: '' } : L.find(db.customers, id);
      return { title: c.id ? 'Ubah pelanggan' : 'Pelanggan baru', body: h`<form data-form="customer" data-id="${c.id}"><label>Nama<input name="name" value="${c.name}" required></label>
        <label>No. WhatsApp<input name="phone" type="tel" value="${c.phone}"></label>${note(c.address, 'Alamat', 'address')}${note(c.units, 'Unit AC (merek, PK, lokasi)', 'units')}${note(c.note)}
        <button class="btn">Simpan</button>${c.id && h`<button type="button" class="btn danger" data-act="delCustomer" data-id="${c.id}">Hapus pelanggan</button>`}</form>` };
    }
    if (id) {
      const c = L.find(db.customers, id), covered = L.warranties(db, c.id), jobs = db.jobs.filter(j => j.customerId === c.id).sort((a, b) => b.date.localeCompare(a.date));
      return { title: 'Detail pelanggan', edit: `#/pelanggan/${c.id}/ubah`, body: h`<div class="card"><h2>${c.name}</h2>${[c.phone, c.address, c.units, c.note].filter(Boolean).map(x => h`<p>${x}</p>`)}</div>
        <div class="actions"><a class="btn" href="#/servis/baru/${c.id}">Buat jadwal</a>${contact(c, '')}</div>
        ${covered.length > 0 && h`<div class="card"><h2>Garansi</h2>${covered.map(warrantyRow)}</div>`}
        <h2>Riwayat servis (${jobs.length})</h2>${jobs.map(jobCard)}${!jobs.length && empty('Belum ada servis')}` };
    }
    return { title: 'Pelanggan', tab: 'pelanggan', add: '#/pelanggan/baru', body: h`<label>Cari nama, alamat, atau nomor<input type="search" id="search" value="${ui.search}"></label><div id="found">${customerList()}</div>` };
  },

  keuangan() {
    const f = ui.finance;
    const loan = [['pinjaman/get', 'Saya pinjam', 'in', '#1477C9'], ['pinjaman/give', 'Saya pinjamkan', 'out', '#C6511A']];
    const tx = [['transaksi/transfer', 'Transfer', 'swap', '#5C6875'], ['transaksi/in', 'Pemasukan', 'in', '#1477C9'], ['transaksi/out', 'Pengeluaran', 'out', '#C6511A']];
    return { title: 'Keuangan', tab: 'keuangan', add: f === 'wallet' ? '#/dompet/baru' : f === 'report' ? null : f === 'loan' ? loan : tx,
      body: h`${tabs('finance', [['tx', 'Transaksi'], ['wallet', 'Dompet'], ['report', 'Laporan'], ['loan', 'Pinjaman']])}${FINANCE[f]()}` };
  },

  transaksi(id) {
    const t = ['in', 'out', 'transfer'].includes(id) ? { type: id, date: today(), time: clock(), wallet: db.wallets[0].id, note: '' } : L.find(db.tx, id);
    const names = { in: 'pemasukan', out: 'pengeluaran', transfer: 'transfer' };
    return { title: (t.id ? 'Ubah ' : 'Catat ') + names[t.type], body: h`<form data-form="tx" data-id="${t.id}" data-type="${t.type}">${money('amount', 'Jumlah', t.amount, 'required')}
      ${t.type === 'transfer' ? h`${walletField(t.wallet, 'Dari dompet')}${walletField(t.to || db.wallets[1]?.id, 'Ke dompet', 'to')}`
        : h`<label>Kategori<select name="category">${options(CATEGORY[t.type].map(c => [c, c]), t.category)}</select></label>${walletField(t.wallet)}`}
      ${dateTime(t.date, t.time)}${note(t.note)}<button class="btn">Simpan</button>${t.id && h`<button type="button" class="btn danger" data-act="delTx" data-id="${t.id}">Hapus</button>`}</form>` };
  },

  dompet(id) {
    const w = id === 'baru' ? { name: '', opening: 0 } : L.find(db.wallets, id);
    return { title: w.id ? 'Ubah dompet' : 'Dompet baru', body: h`<form data-form="wallet" data-id="${w.id}"><label>Nama<input name="name" value="${w.name}" required></label>${money('opening', 'Saldo awal', w.opening)}
      <button class="btn">Simpan</button>${w.id && h`<button type="button" class="btn danger" data-act="delWallet" data-id="${w.id}">Hapus dompet</button>`}</form>` };
  },

  pinjaman(id, action) {
    if (['give', 'get'].includes(id)) return { title: id === 'give' ? 'Saya pinjamkan' : 'Saya pinjam', body: h`<form data-form="loan" data-dir="${id}">${money('amount', 'Jumlah', 0, 'required')}
      <label>Nama<input name="name" required></label>${dateTime(today(), clock())}<label>Jatuh tempo (opsional)<input type="date" name="due"></label>${walletField(0, 'Dompet', 'wallet', true)}${note('')}<button class="btn">Simpan</button></form>` };
    const l = L.find(db.loans, id), due = L.loanDue(db, l);
    if (action) return { title: 'Catat pembayaran', body: h`<form data-form="payLoan" data-id="${l.id}">${money('amount', `Jumlah (sisa ${L.rp(due)})`, due, 'required')}${dateTime(today(), clock())}${walletField(0, 'Dompet', 'wallet', true)}<button class="btn">Simpan</button></form>` };
    const pays = db.tx.filter(t => t.loanId === l.id && !t.start);
    return { title: 'Detail pinjaman', body: h`<div class="card"><small>${l.dir === 'give' ? 'Saya pinjamkan ke' : 'Saya pinjam dari'}</small><h2>${l.name}</h2><p>${L.rp(l.amount)} · ${L.dateText(l.date)}</p>
      ${l.due && h`<p>Jatuh tempo ${L.dateText(l.due)}</p>`}${l.note && h`<p>${l.note}</p>`}<p class="strong">${due ? 'Sisa ' + L.rp(due) : 'Lunas'}</p></div>
      ${pays.length > 0 && h`<div class="card"><h2>Pembayaran</h2>${pays.map(payRow)}</div>`}
      ${due > 0 && h`<a class="btn" href="#/pinjaman/${l.id}/bayar">Catat pembayaran</a>`}<button class="btn danger" data-act="delLoan" data-id="${l.id}">Hapus pinjaman</button>` };
  },

  invoice(id) {
    const j = L.find(db.jobs, id), { url } = drawInvoice(db, j);
    return { title: 'Invoice ' + L.invoiceNo(j), body: h`<img class="card invoice" src="${url}" alt="Invoice ${L.invoiceNo(j)}, total ${L.rp(L.jobTotal(j))}, sisa ${L.rp(L.jobDue(db, j))}">
      <div class="actions"><button class="btn" data-act="invoice" data-id="${j.id}" data-type="jpg">${native ? 'Kirim' : 'Unduh'} JPG</button><button class="btn" data-act="invoice" data-id="${j.id}" data-type="pdf">${native ? 'Kirim' : 'Unduh'} PDF</button></div>` };
  },

  pengaturan(page, id) {
    const s = db.settings;
    if (page === 'harga' && id) {
      const x = id === 'baru' ? { name: '', price: 0 } : L.find(db.services, id);
      return { title: x.id ? 'Ubah layanan' : 'Layanan baru', body: h`<form data-form="service" data-id="${x.id}"><label>Nama layanan atau sparepart<input name="name" value="${x.name}" required></label>${money('price', 'Harga', x.price)}
        <button class="btn">Simpan</button>${x.id && h`<button type="button" class="btn danger" data-act="delService" data-id="${x.id}">Hapus</button>`}</form>` };
    }
    if (page === 'harga') return { title: 'Daftar harga', add: '#/pengaturan/harga/baru', body: h`<div class="card">${db.services.map(x => h`<a class="row" href="#/pengaturan/harga/${x.id}"><span class="grow">${x.name}</span><b>${L.rp(x.price)}</b>${icon('next')}</a>`)}</div>` };
    return { title: 'Pengaturan', tab: 'pengaturan', body: h`<form class="card" data-form="settings"><label>Nama usaha (tampil di nota dan invoice)<input name="business" value="${s.business}" required></label>
        <label>No. WhatsApp usaha (tampil di invoice)<input name="phone" type="tel" value="${s.phone}"></label>
        <label>Pengingat servis<select name="lead">${options([[0, 'Tepat saat jadwal'], [60, '1 jam sebelumnya'], [180, '3 jam sebelumnya'], [1440, '1 hari sebelumnya']], s.lead)}</select></label>
        <div role="group" aria-label="Warna tema"><small>Warna tema</small><div class="swatches">${COLORS.map((c, i) => h`<input type="radio" name="color" value="${c}" aria-label="Warna ${i + 1}" style="--c:${c}" ${c === s.color && 'checked'}>`)}</div></div>
        <button class="btn">Simpan</button></form>
      <div class="card"><a class="row" href="#/pengaturan/harga"><span class="grow">Daftar harga layanan</span>${icon('next')}</a></div>
      <div class="card"><h2>Data</h2><p class="muted" style="margin:4px 0 12px">Data hanya ada di perangkat ini. Unduh cadangan secara berkala.</p><div class="actions"><button class="btn soft" data-act="backup">Cadangkan</button><button class="btn soft" data-act="restore">Pulihkan</button></div>
        <input type="file" id="file" accept=".json,application/json" hidden><button class="btn danger" style="width:100%;margin-top:10px" data-act="clear">Hapus semua data</button></div>` };
  },
};

const payRow = t => h`<div class="row"><span class="grow">${L.dateText(t.date)}<br><small>${t.wallet ? L.find(db.wallets, t.wallet).name : 'Tanpa dompet'}</small></span><b>${L.rp(t.amount)}</b>
  <button class="icon" data-act="delTx" data-stay="1" data-id="${t.id}" aria-label="Hapus pembayaran">${icon('x')}</button></div>`;
const contact = (c, text) => h`${c.phone && h`<a class="btn soft" target="_blank" rel="noopener" href="https://wa.me/${L.waNumber(c.phone)}?text=${encodeURIComponent(text)}">WhatsApp</a>`}
  ${c.address && h`<a class="btn soft" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}">Peta</a>`}`;
function customerList() {
  const q = ui.search.toLowerCase(), list = db.customers.filter(c => [c.name, c.address, c.phone].some(x => x.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
  return list.length ? h`<div class="card">${list.map(c => h`<a class="row" href="#/pelanggan/${c.id}"><span class="badge" style="--c:#1769C2">${icon('people')}</span><span class="grow">${c.name}<br><small>${c.address || c.phone}</small></span>${icon('next')}</a>`)}</div>`
    : empty(q ? 'Pelanggan tidak ditemukan' : 'Belum ada pelanggan');
}
function jobDetail(j) {
  const c = L.find(db.customers, j.customerId), due = L.jobDue(db, j), pays = db.tx.filter(t => t.jobId === j.id);
  const text = j.done ? L.nota(db, j) : `Halo ${c.name}, kami dari ${db.settings.business}. Mengingatkan jadwal servis AC Anda: ${L.dateText(j.date)} jam ${j.time}. Terima kasih.`;
  return { title: 'Detail servis', edit: `#/servis/${j.id}/ubah`, body: h`<div class="card"><div class="head"><h2>${c.name}</h2>${pill(STATUS[statusOf(j)])}</div>${[c.phone, c.address, j.units, j.note].filter(Boolean).map(x => h`<p>${x}</p>`)}
      <p class="strong">${L.dateText(j.done || j.date)}${!j.done && ' · ' + j.time}</p>${!j.done && h`<small>Pengingat: ${L.dateText(L.iso(L.reminderAt(db, j)))} ${L.reminderAt(db, j).toTimeString().slice(0, 5)}</small>`}</div>
    <div class="card"><h2>Biaya</h2>${j.items.map(i => h`<div class="row"><span class="grow">${i.name}<br><small>${i.qty} x ${L.rp(i.price)}</small></span><b>${L.rp(i.qty * i.price)}</b></div>`)}
      <div class="row"><b class="grow">Total</b><b>${L.rp(L.jobTotal(j))}</b></div>${j.done && h`<div class="row"><span class="grow">Sisa tagihan</span><b>${due ? L.rp(due) : 'Lunas'}</b></div>`}</div>
    ${pays.length > 0 && h`<div class="card"><h2>Pembayaran</h2>${pays.map(payRow)}</div>`}
    ${L.warrantyEnd(j) && h`<div class="card"><h2>Garansi</h2>${warrantyRow(j)}</div>`}
    ${(!j.done || due > 0) && h`<a class="btn" href="#/selesai/${j.id}">${j.done ? 'Ubah info pembayaran' : 'Selesaikan servis'}</a>`}
    ${j.done && h`<a class="btn ${due > 0 && 'soft'}" href="#/invoice/${j.id}">${icon('doc')}Invoice JPG / PDF</a>`}
    <div class="actions">${contact(c, text)}<a class="btn soft" href="#/pelanggan/${c.id}">Pelanggan</a></div><button class="btn danger" data-act="delJob" data-id="${j.id}">Hapus servis</button>` };
}
const itemRow = i => h`<div class="item"><label>Layanan<input name="item" list="services" value="${i.name}" required></label><label>Jml<input name="qty" type="number" min="1" max="999" value="${i.qty}" required></label>
  ${money('price', 'Harga', i.price)}<button type="button" class="icon" data-act="delItem" aria-label="Hapus baris">${icon('x')}</button></div>`;
function jobForm(j) {
  const picked = Number(location.hash.split('/')[3]) || db.customers[0]?.id;
  j ||= { customerId: picked, date: L.addDays(today(), 1), time: '09:00', items: [{ name: '', qty: 1, price: 0 }], units: '', note: '' };
  return { title: j.id ? 'Ubah servis' : 'Jadwal servis baru', body: h`<form data-form="job" data-id="${j.id}">
    <label>Pelanggan<select name="customer">${options(db.customers.map(c => [c.id, c.name]), j.customerId)}<option value="0">+ Pelanggan baru</option></select></label>
    <div id="newCustomer" ${db.customers.length > 0 && 'hidden'}><div class="card" style="display:grid;gap:12px"><label>Nama pelanggan<input name="name"></label><label>No. WhatsApp<input name="phone" type="tel"></label>${note('', 'Alamat', 'address')}</div></div>
    ${j.done ? dateTime(j.done, L.doneTime(db, j) || j.time, 'Tanggal selesai') : dateTime(j.date, j.time)}${j.done && warrantyField(j)}<label>Unit AC<input name="units" value="${j.units}" placeholder="2 unit Daikin 1 PK"></label>
    <div class="card"><h2>Layanan dan sparepart</h2><datalist id="services">${db.services.map(s => h`<option value="${s.name}">`)}</datalist><div id="items">${j.items.map(itemRow)}</div>
      <button type="button" class="btn soft" style="margin-top:12px" data-act="addItem">Tambah baris</button><div class="head" style="padding-top:12px"><span>Total</span><b class="strong" id="total">${L.rp(L.jobTotal(j))}</b></div></div>
    ${note(j.note)}<button class="btn">Simpan</button></form>` };
}

function render() {
  const [name = 'beranda', ...args] = location.hash.slice(2).split('/').filter(Boolean);
  let page;
  // Alamat ke data yang sudah dihapus, misalnya lewat tombol kembali.
  try { page = PAGES[name](...args); } catch (e) { console.error(e); location.replace('#/beranda'); return; }
  const list = Array.isArray(page.add);
  document.documentElement.style.setProperty('--brand', db.settings.color);
  native?.setColor(db.settings.color);
  app.innerHTML = h`<header>${!page.tab && h`<button class="icon" data-act="back" aria-label="Kembali">${icon('back')}</button>`}<h1>${page.title}</h1>${page.edit && h`<a class="icon" style="width:auto;padding:0 14px" href="${page.edit}">Ubah</a>`}</header>
    <main>${page.body}</main>
    ${list && dial && h`<div class="dial">${page.add.map(([to, label, ic, c]) => h`<a href="#/${to}"><span>${label}</span><i style="--c:${c}">${icon(ic)}</i></a>`)}</div>`}
    ${page.add && (list ? h`<button class="fab" data-act="dial" aria-expanded="${dial}" aria-label="Tambah">${icon(dial ? 'x' : 'plus')}</button>` : h`<a class="fab" href="${page.add}" aria-label="Tambah">${icon('plus')}</a>`)}
    ${page.tab && h`<nav>${TABS.map(([id, label, ic]) => h`<a href="#/${id}" data-tab ${id === page.tab && h`aria-current="page"`}>${icon(ic)}${label}</a>`)}</nav>`}`.html;
}
addEventListener('hashchange', () => { dial = false; render(); });

function download(name, text, type) {
  if (native) return native.saveFile(name, text, type);
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Menyimpan lalu kembali ke halaman sebelumnya. */
const done = text => { if (!save()) return; history.length > 1 ? history.back() : location.replace('#/beranda'); setTimeout(() => toast(text), 60); };
const remove = (list, id) => list.splice(list.findIndex(x => x.id === id), 1);

const ACT = {
  back: () => history.back(),
  notify: () => native.askNotifications(),
  dial() { dial = !dial; render(); },
  ui(d) { ui[d.key] = d.value; if (d.go) location.hash = '#/' + d.go; else { const y = $('main').scrollTop; render(); if (['day', 'wallet'].includes(d.key)) $('main').scrollTop = y; } },
  shift(d) { const n = Number(d.value); ui.day = ui.mode === 'day' ? L.addDays(ui.day, n) : L.addMonths(ui.day.slice(0, 7) + '-01', n); render(); },
  hideBalance() { db.settings.hideBalance = !db.settings.hideBalance; if (save()) { const y = $('main').scrollTop; render(); $('main').scrollTop = y; } },
  demo() { db = L.demo(today()); if (save()) render(); },
  addItem() { $('#items').insertAdjacentHTML('beforeend', itemRow({ name: '', qty: 1, price: 0 }).html); },
  delItem(d, el) { if (app.querySelectorAll('.item').length > 1) { el.closest('.item').remove(); total(); } else toast('Minimal satu layanan.'); },
  csv(d) {
    const w = id => id ? L.find(db.wallets, id).name : '';
    const rows = L.inRange(db, d.from, d.to).sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.time, { in: 'Masuk', out: 'Keluar', transfer: 'Transfer' }[t.type], t.category, t.note, w(t.wallet), w(t.to), t.amount]);
    download(`laporan-${d.from}-${d.to}.csv`, L.csv([['Tanggal', 'Jam', 'Jenis', 'Kategori', 'Catatan', 'Dompet', 'Ke dompet', 'Jumlah'], ...rows]), 'text/csv');
  },
  invoice(d) {
    const j = L.find(db.jobs, d.id), { url, w, h: height } = drawInvoice(db, j), jpeg = atob(url.split(',')[1]);
    const isPdf = d.type === 'pdf', bytes = isPdf ? L.pdf(jpeg, w, height) : jpeg;
    const name = `${L.invoiceNo(j)}.${d.type}`, type = isPdf ? 'application/pdf' : 'image/jpeg';
    if (native) native.shareFile(name, btoa(bytes), type); else download(name, Uint8Array.from(bytes, x => x.charCodeAt(0)), type);
  },
  backup() { download(`arteknik-cadangan-${today()}.json`, JSON.stringify(db), 'application/json'); },
  restore() { $('#file').click(); },
  async clear() { if (await ask('Hapus semua data?', 'Pelanggan, servis, dan keuangan akan hilang permanen. Cadangkan dulu bila masih perlu.')) { db = L.fresh(); if (save()) render(); } },
  async delTx(d) {
    if (!await ask('Hapus transaksi?', 'Saldo dompet akan dihitung ulang.')) return;
    remove(db.tx, Number(d.id));
    if (d.stay) { if (save()) render(); } else done('Transaksi dihapus');
  },
  async delJob(d) {
    const id = Number(d.id);
    if (!await ask('Hapus servis?', 'Pembayaran yang sudah diterima tetap tercatat di keuangan.')) return;
    db.tx.forEach(t => { if (t.jobId === id) delete t.jobId; });
    remove(db.jobs, id);
    done('Servis dihapus');
  },
  async delCustomer(d) {
    const id = Number(d.id);
    if (db.jobs.some(j => j.customerId === id)) return toast('Pelanggan ini punya riwayat servis. Hapus servisnya dulu.');
    if (!await ask('Hapus pelanggan?', L.find(db.customers, id).name)) return;
    remove(db.customers, id);
    if (save()) location.replace('#/pelanggan');
  },
  async delWallet(d) {
    const id = Number(d.id);
    if (db.wallets.length === 1) return toast('Minimal harus ada satu dompet.');
    if (db.tx.some(t => t.wallet === id || t.to === id)) return toast('Dompet ini masih dipakai transaksi.');
    if (!await ask('Hapus dompet?', L.find(db.wallets, id).name)) return;
    remove(db.wallets, id); done('Dompet dihapus');
  },
  async delLoan(d) {
    const id = Number(d.id);
    if (!await ask('Hapus pinjaman?', 'Semua pembayarannya ikut dihapus dan saldo dompet dihitung ulang.')) return;
    db.tx = db.tx.filter(t => t.loanId !== id);
    remove(db.loans, id); done('Pinjaman dihapus');
  },
  async delService(d) { if (await ask('Hapus layanan?', 'Servis yang sudah tercatat tidak berubah.')) { remove(db.services, Number(d.id)); done('Layanan dihapus'); } },
};

const text = (f, name) => f.get(name).trim();
const when = f => ({ date: f.get('date'), time: f.get('time') });
const inFuture = f => { const yes = f.get('date') > today(); if (yes) toast('Tanggal selesai tidak boleh lewat dari hari ini.'); return yes; };
/** Menambah data baru, atau memperbarui yang sudah ada bila ada id. */
const put = (list, id, value) => { if (id) return Object.assign(L.find(list, id), value); const x = { id: L.newId(db), ...value }; list.push(x); return x; };
const FORM = {
  tx(f, d) {
    const amount = L.digits(f.get('amount')), wallet = Number(f.get('wallet')), to = Number(f.get('to'));
    if (!amount) return toast('Isi jumlahnya dulu.');
    if (d.type === 'transfer' && wallet === to) return toast('Pilih dua dompet yang berbeda.');
    put(db.tx, d.id, { type: d.type, amount, wallet, ...when(f), note: text(f, 'note'), ...(d.type === 'transfer' ? { to, category: 'Transfer' } : { category: f.get('category') }) });
    ui.day = f.get('date'); done('Transaksi tersimpan');
  },
  customer(f, d) {
    if (!text(f, 'name')) return toast('Isi nama pelanggan.');
    put(db.customers, d.id, Object.fromEntries(['name', 'phone', 'address', 'units', 'note'].map(k => [k, text(f, k)]))); done('Pelanggan tersimpan');
  },
  job(f, d) {
    const names = f.getAll('item'), qty = f.getAll('qty'), price = f.getAll('price'), old = d.id && L.find(db.jobs, d.id);
    const items = names.map((name, i) => ({ name: name.trim(), qty: Number(qty[i]), price: L.digits(price[i]) }));
    if (items.some(i => !i.name)) return toast('Isi nama layanan.');
    if (old?.done && inFuture(f)) return;
    let customerId = Number(f.get('customer'));
    if (!customerId && !text(f, 'name')) return toast('Isi nama pelanggan baru.');
    if (!customerId) customerId = put(db.customers, null, { name: text(f, 'name'), phone: text(f, 'phone'), address: text(f, 'address'), units: text(f, 'units'), note: '' }).id;
    put(db.jobs, d.id, { customerId, items, units: text(f, 'units') || L.find(db.customers, customerId).units, note: text(f, 'note'), ...(old?.done ? { warranty: warrantyOf(f) } : { ...when(f), done: null }), ...(old ? {} : { months: 3 }) });
    const moved = old?.done && L.changeDone(db, old, when(f));
    ui.jobs = old?.done ? ui.jobs : 'aktif'; done(moved ? `Servis tersimpan. Jadwal berikutnya pindah ke ${L.dateText(moved.date)}` : 'Servis tersimpan');
  },
  completeJob(f, d) {
    const j = L.find(db.jobs, d.id), amount = L.digits(f.get('amount'));
    if (inFuture(f)) return;
    if (amount > L.jobDue(db, j)) return toast('Pembayaran melebihi total biaya.');
    j.warranty = warrantyOf(f);
    const next = L.completeJob(db, j, { ...when(f), amount, wallet: Number(f.get('wallet')) }, spanOf(f.get('repeat')));
    done(next ? `Servis selesai. Berikutnya ${L.dateText(next.date)}` : 'Servis selesai');
  },
  payJob(f, d) {
    const j = L.find(db.jobs, d.id), amount = L.digits(f.get('amount'));
    if (!amount || amount > L.jobDue(db, j)) return toast(amount ? 'Pembayaran melebihi sisa tagihan.' : 'Isi jumlahnya dulu.');
    L.payJob(db, j, { ...when(f), amount, wallet: Number(f.get('wallet')) }); done('Pembayaran tersimpan');
  },
  wallet(f, d) {
    if (!text(f, 'name')) return toast('Isi nama dompet.');
    put(db.wallets, d.id, { name: text(f, 'name'), opening: L.digits(f.get('opening')) }); done('Dompet tersimpan');
  },
  loan(f, d) {
    const amount = L.digits(f.get('amount')), name = text(f, 'name');
    if (!amount || !name) return toast('Isi jumlah dan nama.');
    const l = put(db.loans, null, { dir: d.dir, name, amount, date: f.get('date'), due: f.get('due'), note: text(f, 'note') });
    put(db.tx, null, { type: d.dir === 'give' ? 'out' : 'in', amount, ...when(f), wallet: Number(f.get('wallet')), category: 'Pinjaman', note: name, loanId: l.id, start: true });
    done('Pinjaman tersimpan');
  },
  payLoan(f, d) {
    const l = L.find(db.loans, d.id), amount = L.digits(f.get('amount'));
    if (!amount || amount > L.loanDue(db, l)) return toast(amount ? 'Pembayaran melebihi sisa pinjaman.' : 'Isi jumlahnya dulu.');
    put(db.tx, null, { type: l.dir === 'give' ? 'in' : 'out', amount, ...when(f), wallet: Number(f.get('wallet')), category: 'Pinjaman', note: l.name, loanId: l.id });
    done('Pembayaran tersimpan');
  },
  service(f, d) {
    if (!text(f, 'name')) return toast('Isi nama layanan.');
    put(db.services, d.id, { name: text(f, 'name'), price: L.digits(f.get('price')) }); done('Harga tersimpan');
  },
  settings(f) {
    if (!text(f, 'business')) return toast('Isi nama usaha.');
    Object.assign(db.settings, { business: text(f, 'business'), phone: text(f, 'phone'), lead: Number(f.get('lead')), color: f.get('color') });
    if (save()) { render(); toast('Pengaturan tersimpan'); }
  },
};

const total = () => { if ($('#total')) $('#total').textContent = L.rp(L.sum([...app.querySelectorAll('.item')], r => Number($('[name=qty]', r).value) * L.digits($('[name=price]', r).value))); };
app.addEventListener('click', e => {
  const el = e.target.closest('[data-act], [data-tab]');
  if (!el) { if (dial && e.target.closest('.dial') && !e.target.closest('a')) ACT.dial(); return; }
  if (el.dataset.act) return ACT[el.dataset.act](el.dataset, el);
  // Pindah tab mengganti riwayat, jadi tombol kembali di HP langsung keluar.
  e.preventDefault(); location.replace(el.getAttribute('href'));
});
app.addEventListener('submit', e => { e.preventDefault(); FORM[e.target.dataset.form](new FormData(e.target), e.target.dataset); });
app.addEventListener('input', e => {
  const el = e.target;
  if ('money' in el.dataset) { const n = L.digits(el.value); el.value = n ? n.toLocaleString('id-ID') : ''; }
  if (el.id === 'search') { ui.search = el.value; $('#found').innerHTML = show(customerList()); }
  if (el.name === 'item') {
    const s = db.services.find(x => x.name === el.value), price = $('[name=price]', el.closest('.item'));
    if (s?.price) price.value = s.price.toLocaleString('id-ID');
  }
  total();
});
app.addEventListener('change', async e => {
  const el = e.target;
  if (el.name === 'customer') $('#newCustomer').hidden = el.value !== '0';
  if (el.dataset.range && el.value) { ui[el.dataset.range] = el.value; render(); }
  if (el.id === 'file' && el.files[0]) {
    let data = null;
    try { data = JSON.parse(await el.files[0].text()); } catch { /* ditolak di bawah */ }
    el.value = '';
    if (!L.validBackup(data)) return toast('Berkas ini bukan cadangan ARTeknik yang sah.');
    if (await ask('Pulihkan data?', `Data sekarang akan diganti dengan cadangan berisi ${data.customers.length} pelanggan dan ${data.tx.length} transaksi.`, 'Pulihkan')) { db = data; if (save()) { render(); toast('Data dipulihkan'); } }
  }
});
/** Dipanggil Android saat aplikasi tampil lagi. Hanya halaman utama, supaya formulir yang sedang diisi tidak hilang. */
function resumed() { if ($('nav') && !$('dialog', document)) { const y = $('main').scrollTop; render(); $('main').scrollTop = y; } }
/** Dipanggil tombol kembali Android: menutup dialog atau menu tambah lebih dulu. */
function closeOverlay() {
  const box = $('dialog', document);
  if (box) { box.close(''); return true; }
  if (dial) { ACT.dial(); return true; }
  return false;
}
render();
// Invoice yang dibuka langsung bisa tergambar sebelum logonya siap.
logo.onload = () => { if (location.hash.startsWith('#/invoice/')) render(); };
syncReminders();
