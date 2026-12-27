// Perhitungan murni tanpa DOM, supaya bisa dites dengan `node test.js`.
// Tanggal disimpan sebagai teks lokal "YYYY-MM-DD", uang sebagai rupiah bulat.
const L = (() => {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  // 31 Januari + 1 bulan = 28 Februari, bukan 3 Maret.
  const addMonths = (s, n) => {
    const [y, m, d] = s.split('-').map(Number);
    const last = new Date(y, m + n, 0).getDate();
    return iso(new Date(y, m - 1 + n, Math.min(d, last)));
  };
  const monthRange = s => [s.slice(0, 7) + '-01', addDays(addMonths(s.slice(0, 7) + '-01', 1), -1)];
  const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
  const rp = n => (n < 0 ? '-' : '') + 'Rp ' + Math.abs(n).toLocaleString('id-ID');
  const digits = s => Number(String(s).replace(/\D/g, '').slice(0, 12));
  const waNumber = p => String(p).replace(/\D/g, '').replace(/^0/, '62');

  const fresh = () => ({
    v: 1, seq: 100,
    settings: { business: 'ARTeknik', phone: '', color: '#1769C2', lead: 60 },
    wallets: ['Uang Tunai', 'BCA', 'BRI', 'Mandiri', 'Dana', 'Gopay', 'OVO'].map((name, i) => ({ id: i + 1, name, opening: 0 })),
    services: ['Cuci AC', 'Isi freon', 'Bongkar pasang AC', 'Perbaikan AC', 'Pengecekan'].map((name, i) => ({ id: i + 20, name, price: 0 })),
    customers: [], jobs: [], tx: [], loans: [],
  });
  const newId = db => ++db.seq;
  const find = (list, id) => list.find(x => x.id === Number(id));

  /** Perubahan saldo dompet [id] akibat satu transaksi. */
  const walletChange = (t, id) =>
    t.type === 'transfer' ? (t.to === id ? t.amount : 0) - (t.wallet === id ? t.amount : 0)
      : t.wallet !== id ? 0 : t.type === 'in' ? t.amount : -t.amount;
  const walletBalance = (db, id) => find(db.wallets, id).opening + sum(db.tx, t => walletChange(t, id));
  const newest = list => [...list].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.id - a.id);
  const walletHistory = (db, id) => newest(db.tx.filter(t => t.wallet === id || t.to === id));

  const inRange = (db, from, to) => db.tx.filter(t => t.date >= from && t.date <= to);
  // Transfer dan pinjaman memindahkan uang, bukan pendapatan atau biaya.
  const real = t => t.type !== 'transfer' && !t.loanId;
  const totals = (db, from, to) => {
    const list = inRange(db, from, to).filter(real);
    const income = sum(list.filter(t => t.type === 'in'), t => t.amount);
    const expense = sum(list.filter(t => t.type === 'out'), t => t.amount);
    return { income, expense, net: income - expense };
  };
  const byCategory = (db, from, to, type) => {
    const out = {};
    inRange(db, from, to).filter(t => real(t) && t.type === type).forEach(t => { out[t.category] = (out[t.category] || 0) + t.amount; });
    return Object.entries(out).sort((a, b) => b[1] - a[1]);
  };

  const jobTotal = j => sum(j.items, i => i.qty * i.price);
  const jobPaid = (db, j) => sum(db.tx.filter(t => t.jobId === j.id), t => t.amount);
  const jobDue = (db, j) => Math.max(0, jobTotal(j) - jobPaid(db, j));
  const jobStatus = (j, today, time) => {
    if (j.done) return 'selesai';
    if (j.date < today || (j.date === today && j.time < time)) return 'terlambat';
    if (j.date === today) return 'hari ini';
    return j.date <= addDays(today, 7) ? '7 hari' : 'terjadwal';
  };

  const addPayment = (db, j, { date, time, amount, wallet }) => db.tx.push({
    id: newId(db), type: 'in', amount, date, time, wallet, category: 'Servis AC', note: find(db.customers, j.customerId).name, jobId: j.id,
  });
  /** Pembayaran setelah servis selesai, artinya pelanggan sempat berhutang. */
  const payJob = (db, j, pay) => { j.credit = true; addPayment(db, j, pay); };
  const nextDate = (date, { months = 0, weeks = 0 }) => addDays(addMonths(date, months), weeks * 7);
  /** Menutup servis, mencatat pembayaran, dan membuat jadwal berikutnya dihitung dari tanggal pengerjaan. */
  const completeJob = (db, j, pay, { months = 0, weeks = 0 }) => {
    j.done = pay.date;
    j.doneTime = pay.time;
    j.credit = pay.amount < jobTotal(j);
    if (pay.amount > 0) addPayment(db, j, pay);
    if (!months && !weeks) return null;
    const next = { ...j, id: newId(db), date: nextDate(pay.date, { months, weeks }), done: null, doneTime: null, credit: false, warranty: null, months, weeks, items: j.items.map(i => ({ ...i })) };
    db.jobs.push(next);
    return next;
  };

  /**
   * Memperbaiki tanggal selesai yang salah isi. Pembayaran di tanggal lama ikut pindah, begitu juga jadwal
   * berikutnya selama tanggalnya masih hasil hitungan otomatis. Mengembalikan jadwal yang dipindah, bila ada.
   */
  const changeDone = (db, j, { date, time }) => {
    const old = j.done;
    j.done = date;
    j.doneTime = time;
    if (date === old) return null;
    db.tx.forEach(t => { if (t.jobId === j.id && t.date === old) t.date = date; });
    const next = db.jobs.find(n => !n.done && n.id > j.id && n.customerId === j.customerId && (n.months || n.weeks) && n.date === nextDate(old, n));
    if (next) next.date = nextDate(date, next);
    return next || null;
  };

  /** Hari terakhir garansi, dihitung dari tanggal selesai supaya ikut benar bila tanggalnya diperbaiki. */
  const warrantyEnd = j => j.done && j.warranty ? nextDate(j.done, j.warranty) : null;
  const warrantyDays = (j, today) => Math.round((parse(warrantyEnd(j)) - parse(today)) / 864e5);
  /** Servis bergaransi milik satu pelanggan, yang paling lama berlaku di atas. */
  const warranties = (db, customerId) => db.jobs.filter(j => j.customerId === customerId && warrantyEnd(j)).sort((a, b) => warrantyEnd(b).localeCompare(warrantyEnd(a)) || b.id - a.id);

  /** Data lama belum menyimpan jam selesai, jadi memakai jam pembayaran pertamanya. */
  const doneTime = (db, j) => j.doneTime || db.tx.find(t => t.jobId === j.id)?.time || '';
  /** Servis selesai dari yang terbaru. */
  const finishedJobs = db => {
    const at = j => j.done + doneTime(db, j);
    return db.jobs.filter(j => j.done).sort((a, b) => at(b).localeCompare(at(a)) || b.id - a.id);
  };

  /**
   * Servis yang pernah dihutang pelanggan, termasuk yang sudah lunas. Dihitung dari data servis, bukan disalin ke
   * daftar pinjaman, supaya uangnya tidak tercatat dua kali. Data lama tanpa tanda credit dikenali dari cicilannya.
   */
  const customerDebts = db => db.jobs.filter(j => j.done && (j.credit || jobDue(db, j) > 0 || db.tx.filter(t => t.jobId === j.id).length > 1));

  const loanPaid = (db, l) => sum(db.tx.filter(t => t.loanId === l.id && !t.start), t => t.amount);
  const loanDue = (db, l) => l.amount - loanPaid(db, l);

  const reminderAt = (db, j) => {
    const d = parse(j.date);
    const [h, m] = j.time.split(':').map(Number);
    d.setHours(h, m - db.settings.lead);
    return d;
  };

  const localTime = d => `${iso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  /** Daftar pengingat yang akan datang untuk dipasang di Android. */
  const reminders = (db, now) => {
    const jobs = db.jobs.filter(j => !j.done).map(j => {
      const start = new Date(`${j.date}T${j.time}`), early = reminderAt(db, j);
      // Jadwal mendadak, yang waktu pengingatnya sudah lewat, diingatkan tepat saat mulai.
      return { id: j.id, when: early > now ? early : start, title: `Servis AC: ${find(db.customers, j.customerId).name}`,
        text: `${dateText(j.date)} ${j.time} · ${j.items.map(i => i.name).join(', ')}`, page: `servis/${j.id}` };
    });
    const loans = db.loans.filter(l => l.due && loanDue(db, l) > 0).map(l => ({ id: l.id, when: new Date(`${l.due}T08:00`), title: `Jatuh tempo: ${l.name}`,
      text: `${l.dir === 'give' ? 'Tagih' : 'Bayar'} ${rp(loanDue(db, l))}`, page: `pinjaman/${l.id}` }));
    // Android membatasi 500 alarm per aplikasi. Sisanya terpasang saat aplikasi dibuka berikutnya.
    return [...jobs, ...loans].filter(r => r.when > now).sort((a, b) => a.when - b.when).slice(0, 200)
      .map(({ when, ...r }) => ({ ...r, at: localTime(when) }));
  };

  const nota = (db, j) => {
    const c = find(db.customers, j.customerId), paid = jobPaid(db, j), due = jobDue(db, j);
    return [
      `*${db.settings.business}*`, `Nota servis AC no. ${j.id}`, '',
      `Pelanggan: ${c.name}`, `Tanggal: ${dateText(j.done || j.date)}`, ...(j.units ? [`Unit: ${j.units}`] : []), '',
      ...j.items.map(i => `- ${i.name} ${i.qty} x ${rp(i.price)} = ${rp(i.qty * i.price)}`), '',
      `Total: ${rp(jobTotal(j))}`, `Dibayar: ${rp(paid)}`, due ? `Sisa: ${rp(due)}` : 'LUNAS', '', 'Terima kasih.',
    ].join('\n');
  };
  const invoiceNo = j => 'INV-' + String(j.id).padStart(4, '0');
  /** PDF satu halaman selebar A4 berisi satu gambar JPEG. Masukan dan hasilnya teks biner, satu karakter per byte. */
  const pdf = (jpeg, w, h) => {
    const height = Math.round(595 * h / w), stream = (dict, data) => `<<${dict}/Length ${data.length}>>\nstream\n${data}\nendstream`;
    const parts = [
      '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 ${height}]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>`,
      stream('', `595 0 0 ${height} 0 0 cm /I Do`),
      stream(`/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, jpeg),
    ];
    let out = '%PDF-1.4\n';
    const at = parts.map((p, i) => { const start = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return start; });
    return `${out}xref\n0 6\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${out.length}\n%%EOF`;
  };
  const dateText = (s, opt = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) => parse(s).toLocaleDateString('id-ID', opt);

  /** Berkas cadangan berasal dari luar, jadi bentuk dan hubungan antar datanya diperiksa sebelum menimpa data. */
  const validBackup = d => {
    const str = x => typeof x === 'string', amt = x => Number.isSafeInteger(x) && x >= 0;
    const day = x => str(x) && /^\d{4}-\d\d-\d\d$/.test(x) && iso(parse(x)) === x, clock = x => str(x) && /^\d\d:\d\d$/.test(x);
    const opt = (x, f) => x === undefined || x === null || f(x);
    try {
      const has = (list, id) => list.some(x => x.id === id), s = d.settings;
      const lists = [d.wallets, d.services, d.customers, d.jobs, d.tx, d.loans], ids = lists.flat().map(x => x.id);
      return d.v === 1 && lists.every(Array.isArray) && ids.every(i => Number.isInteger(i) && i <= d.seq) && new Set(ids).size === ids.length &&
        Number.isInteger(d.seq) && str(s.business) && str(s.phone) && /^#[0-9A-F]{6}$/i.test(s.color) && amt(s.lead) &&
        d.wallets.length > 0 && d.wallets.every(w => str(w.name) && Number.isSafeInteger(w.opening)) &&
        d.services.every(x => str(x.name) && amt(x.price)) &&
        d.customers.every(c => str(c.name) && str(c.phone) && str(c.address) && str(c.units) && str(c.note)) &&
        d.jobs.every(j => has(d.customers, j.customerId) && day(j.date) && clock(j.time) && str(j.units) && str(j.note) && amt(j.months) && opt(j.weeks, amt) &&
          opt(j.done, day) && opt(j.doneTime, clock) && opt(j.warranty, w => amt(w.months) && amt(w.weeks)) && Array.isArray(j.items) && j.items.every(i => str(i.name) && amt(i.qty) && amt(i.price))) &&
        d.loans.every(l => ['give', 'get'].includes(l.dir) && str(l.name) && str(l.note) && amt(l.amount) && day(l.date) && opt(l.due || null, day)) &&
        d.tx.every(t => ['in', 'out', 'transfer'].includes(t.type) && amt(t.amount) && day(t.date) && clock(t.time) && str(t.category) && str(t.note) &&
          (t.wallet === 0 ? !!t.loanId : has(d.wallets, t.wallet)) && (t.type !== 'transfer' || has(d.wallets, t.to)) &&
          opt(t.jobId, x => has(d.jobs, x)) && opt(t.loanId, x => has(d.loans, x)));
    } catch { return false; }
  };

  // Awalan ' mencegah Excel menjalankan teks catatan sebagai rumus.
  const csv = rows => '\ufeff' + rows.map(r => r.map(v => typeof v === 'number' ? v : `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`).join(';')).join('\r\n');

  const demo = today => {
    const db = fresh(), id = () => newId(db);
    db.services.forEach((s, i) => { s.price = [75000, 250000, 450000, 150000, 50000][i]; });
    db.wallets[0].opening = 3000000;
    const cust = [['Contoh: Ibu Sari', '1 unit Daikin 1 PK, kamar'], ['Contoh: Pak Budi', '2 unit Panasonic 1/2 PK'], ['Contoh: Kantor Maju', '6 unit split 2 PK']]
      .map(([name, units], i) => { const c = { id: id(), name, phone: '', address: `Jl. Contoh No. ${i + 1}`, units, note: '' }; db.customers.push(c); return c; });
    const job = (c, date, time, items) => { const j = { id: id(), customerId: c.id, units: c.units, date, time, items, note: '', months: 3, done: null }; db.jobs.push(j); return j; };
    const cuci = qty => [{ name: 'Cuci AC', qty, price: 75000 }];
    for (let i = 5; i >= 0; i--) {
      const date = i ? addMonths(today, -i) : today;
      const j = job(cust[2], date, '09:00', [...cuci(6), { name: 'Isi freon', qty: 1 + i % 3, price: 250000 }]);
      completeJob(db, j, { date, time: '11:00', amount: jobTotal(j), wallet: 2 }, {});
      db.tx.push({ id: id(), type: 'out', amount: 180000 + i * 35000, date, time: '08:00', wallet: 1, category: 'Sparepart & freon', note: 'Freon R32' });
      db.tx.push({ id: id(), type: 'out', amount: 50000, date, time: '07:30', wallet: 1, category: 'Transport', note: 'Bensin' });
    }
    const half = job(cust[1], addDays(today, -2), '10:00', cuci(2));
    completeJob(db, half, { date: addDays(today, -2), time: '12:00', amount: 100000, wallet: 1 }, { months: 3 });
    job(cust[0], addDays(today, -1), '13:00', cuci(1));
    job(cust[0], today, '23:30', [{ name: 'Pengecekan', qty: 1, price: 50000 }]);
    job(cust[2], addDays(today, 4), '09:00', cuci(6));
    return db;
  };

  return { iso, parse, addDays, addMonths, monthRange, sum, rp, digits, waNumber, fresh, newId, find, walletChange, walletBalance, newest, walletHistory, inRange, real, totals, byCategory,
    jobTotal, jobPaid, jobDue, jobStatus, payJob, completeJob, changeDone, warrantyEnd, warrantyDays, warranties, doneTime, finishedJobs, customerDebts, loanPaid, loanDue, reminderAt, reminders, nota, invoiceNo, pdf, dateText, validBackup, csv, demo };
})();
if (typeof module !== 'undefined') module.exports = L;
