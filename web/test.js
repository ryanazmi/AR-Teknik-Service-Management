const assert = require('node:assert'), L = require('./logic.js'), eq = assert.deepStrictEqual;

eq(L.addMonths('2027-01-31', 1), '2027-02-28');
eq(L.addMonths('2026-11-30', 3), '2027-02-28');
eq(L.addMonths('2027-01-15', -1), '2026-12-15');
eq(L.monthRange('2028-02-10'), ['2028-02-01', '2028-02-29']);
eq(L.waNumber('0812-3456'), '628123456');
eq(L.waNumber('+62 812 3456'), '628123456');
eq(L.rp(-1500000), '-Rp 1.500.000');

const db = L.fresh();
db.customers.push({ id: L.newId(db), name: 'Budi', phone: '', address: '', units: '', note: '' });
const job = { id: L.newId(db), customerId: 101, units: '', date: '2027-01-31', time: '09:00', items: [{ name: 'Cuci AC', qty: 2, price: 75000 }], note: '', months: 1, done: null };
db.jobs.push(job);
eq(['2027-01-30', '2027-01-31', '2027-01-24', '2027-01-23', '2027-02-01'].map(d => L.jobStatus(job, d, '08:00')), ['7 hari', 'hari ini', '7 hari', 'terjadwal', 'terlambat']);
eq(L.jobStatus(job, '2027-01-31', '09:01'), 'terlambat');
eq(L.reminderAt(db, job), new Date(2027, 0, 31, 8, 0));
db.settings.lead = 1440;
eq(L.reminderAt(db, job), new Date(2027, 0, 30, 9, 0));

// Bayar sebagian: sisanya piutang, jadwal berikutnya dari tanggal pengerjaan.
const next = L.completeJob(db, job, { date: '2027-01-31', time: '10:00', amount: 100000, wallet: 1 }, { months: 1 });
eq([L.jobDue(db, job), next.date, next.done, L.jobDue(db, next)], [50000, '2027-02-28', null, 150000]);
next.items[0].qty = 5;
eq(L.jobTotal(job), 150000);
assert(L.nota(db, job).includes('Sisa: Rp 50.000'));
L.payJob(db, job, { date: '2027-02-01', time: '10:00', amount: 50000, wallet: 2 });
assert(L.nota(db, job).includes('LUNAS'));

// Transfer dan pinjaman mengubah dompet, bukan laba.
db.tx.push({ id: L.newId(db), type: 'transfer', amount: 30000, date: '2027-02-02', time: '10:00', wallet: 1, to: 2, category: 'Transfer', note: '' });
db.loans.push({ id: L.newId(db), dir: 'give', name: 'Andi', amount: 40000, date: '2027-02-03', due: '', note: '' });
const loan = db.loans[0];
db.tx.push({ id: L.newId(db), type: 'out', amount: 40000, date: '2027-02-03', time: '10:00', wallet: 1, category: 'Pinjaman', note: 'Andi', loanId: loan.id, start: true });
db.tx.push({ id: L.newId(db), type: 'in', amount: 15000, date: '2027-02-04', time: '10:00', wallet: 1, category: 'Pinjaman', note: 'Andi', loanId: loan.id });
eq([L.walletBalance(db, 1), L.walletBalance(db, 2), L.loanDue(db, loan)], [45000, 80000, 25000]);
// Riwayat dompet harus menjelaskan seluruh saldonya.
for (const w of db.wallets) eq(w.opening + L.sum(L.walletHistory(db, w.id), t => L.walletChange(t, w.id)), L.walletBalance(db, w.id));
eq(L.walletHistory(db, 2).map(t => L.walletChange(t, 2)), [30000, 50000]);
eq(L.walletHistory(db, 1).map(t => L.walletChange(t, 1)), [15000, -40000, -30000, 100000]);
eq(L.totals(db, '2027-01-01', '2027-02-28'), { income: 150000, expense: 0, net: 150000 });
eq(L.byCategory(db, '2027-02-01', '2027-02-28', 'in'), [['Servis AC', 50000]]);

// Pengulangan mingguan, melewati pergantian tahun; tanpa pengulangan tidak membuat jadwal.
const weekly = JSON.parse(JSON.stringify(db)), pay = { date: '2026-12-25', time: '10:00', amount: 0, wallet: 1 };
eq([1, 2, 3].map(weeks => L.completeJob(weekly, { ...job, done: null }, pay, { weeks }).date), ['2027-01-01', '2027-01-08', '2027-01-15']);
eq(weekly.jobs.at(-1).weeks, 3);
eq(L.completeJob(weekly, { ...job, done: null }, pay, {}), null);
assert(L.validBackup(weekly));

// Terbaru di atas: tanggal, lalu jam selesai (data lama: jam bayar), lalu yang terakhir dibuat.
const past = (id, done, doneTime) => ({ id, done, doneTime });
eq(L.finishedJobs({
  jobs: [past(1, '2026-12-25', '09:00'), past(2, '2026-12-25', '15:00'), past(3, '2026-12-25'), past(4, null), past(5, '2026-12-31', '08:00'), past(6, '2026-12-25', '15:00'), past(7, '2026-12-25')],
  tx: [{ jobId: 3, time: '12:00' }],
}).map(j => j.id), [5, 6, 2, 3, 1, 7]);
eq(next.doneTime, null);

// Tanggal selesai salah isi 31 Des, dibetulkan ke 25 Des: pembayaran hari itu dan jadwal otomatis ikut pindah.
const fix = JSON.parse(JSON.stringify(db)), ari = { ...job, id: L.newId(fix), done: null };
fix.jobs.push(ari);
const ariNext = L.completeJob(fix, ari, { date: '2026-12-31', time: '10:00', amount: 100000, wallet: 1 }, { weeks: 2 });
L.payJob(fix, ari, { date: '2027-01-05', time: '10:00', amount: 50000, wallet: 1 });
eq(L.changeDone(fix, ari, { date: '2026-12-25', time: '11:00' }), ariNext);
eq([ari.done, ari.doneTime, ariNext.date], ['2026-12-25', '11:00', '2027-01-08']);
eq(fix.tx.filter(t => t.jobId === ari.id).map(t => t.date), ['2026-12-25', '2027-01-05']);
// Jadwal yang sudah digeser sendiri tidak ikut berubah.
ariNext.date = '2027-01-10';
eq(L.changeDone(fix, ari, { date: '2026-12-24', time: '11:00' }), null);
eq(ariNext.date, '2027-01-10');
assert(L.validBackup(fix));

// Tagihan servis: muncul saat belum lunas, tetap tercatat setelah lunas, dan lunas di tempat tidak ikut.
const debt = JSON.parse(JSON.stringify(db)), ids = () => L.customerDebts(debt).map(j => j.id);
debt.jobs = []; debt.tx = [];
const [cash, credit, part] = [1, 2, 3].map(n => { const j = { ...job, id: 900 + n, done: null, credit: undefined }; debt.jobs.push(j); return j; });
debt.seq = 1000;
L.completeJob(debt, cash, { ...pay, amount: 150000 }, {});
eq(L.completeJob(debt, credit, { ...pay, amount: 0 }, { months: 1 }).credit, false);
L.completeJob(debt, part, { ...pay, amount: 50000 }, {});
eq(ids(), [902, 903]);
L.payJob(debt, credit, { ...pay, amount: 150000 });
eq([ids(), L.jobDue(debt, credit)], [[902, 903], 0]);
eq(L.totals(debt, '2026-12-01', '2026-12-31').income, 350000);
// Tagihan dari data lama (belum ada tanda credit) yang dilunasi sekaligus tetap tercatat.
const legacy = { ...job, id: 904, done: '2026-12-25', credit: undefined };
debt.jobs.push(legacy);
L.payJob(debt, legacy, { ...pay, amount: 150000 });
eq([ids(), L.jobDue(debt, legacy)], [[902, 903, 904], 0]);
assert(L.validBackup(debt));

// Pengingat: lebih awal sesuai setelan, tepat saat mulai bila mendadak, yang lewat atau selesai tidak ikut.
const rem = L.fresh(), at = (id, date, time, done = null) => ({ ...job, id, date, time, done });
rem.customers = db.customers;
rem.jobs = [at(200, '2026-12-26', '09:00'), at(201, '2026-12-25', '14:30'), at(202, '2026-12-25', '10:00'), at(203, '2026-12-26', '09:00', '2026-12-25')];
rem.loans = [{ id: 204, dir: 'give', name: 'Deni', amount: 100000, date: '2026-12-01', due: '2026-12-31', note: '' }];
const list = L.reminders(rem, new Date(2026, 11, 25, 14, 0));
eq(list.map(r => [r.id, r.at, r.page]), [[201, '2026-12-25T14:30', 'servis/201'], [200, '2026-12-26T08:00', 'servis/200'], [204, '2026-12-31T08:00', 'pinjaman/204']]);
eq(list[2].text, 'Tagih ' + L.rp(100000));

// PDF: tiap posisi di tabel xref harus tepat di awal objeknya, kalau tidak pembaca PDF menolaknya.
const file = L.pdf('\xff\xd8jpeg\xff\xd9', 1240, 1754), xref = Number(file.match(/startxref\n(\d+)/)[1]);
eq(file.slice(xref, xref + 4), 'xref');
eq([...file.matchAll(/(\d{10}) 00000 n/g)].map(m => file.slice(Number(m[1]), Number(m[1]) + 7)), [1, 2, 3, 4, 5].map(n => n + ' 0 obj'));
assert(file.includes('/Length 8>>\nstream\n\xff\xd8jpeg\xff\xd9\nendstream') && file.includes('[0 0 595 842]'));
eq(L.invoiceNo({ id: 131 }), 'INV-0131');

// Garansi: berlaku sampai hari terakhirnya, ikut tanggal selesai, dan tidak terbawa ke jadwal berikutnya.
const war = JSON.parse(JSON.stringify(db)), served = { ...job, id: 101000, done: null, warranty: { months: 1, weeks: 0 } };
war.seq = 101000; war.jobs = [served]; war.tx = [];
eq([L.warrantyEnd(served), L.warranties(war, 101)], [null, []]);
const after = L.completeJob(war, served, { ...pay, date: '2026-12-31' }, { months: 3 });
eq([L.warrantyEnd(served), L.warrantyEnd(after), after.warranty], ['2027-01-31', null, null]);
eq(['2027-01-30', '2027-01-31', '2027-02-01'].map(d => L.warrantyDays(served, d)), [1, 0, -1]);
L.changeDone(war, served, { date: '2026-12-25', time: '10:00' });
eq(L.warrantyEnd(served), '2027-01-25');
const longer = { ...served, id: 101000 - 1, warranty: { months: 0, weeks: 6 } };
war.jobs.push(longer, { ...served, id: 101000 - 2, customerId: 5 });
eq(L.warranties(war, 101).map(j => j.id), [100999, 101000]);
war.jobs.pop();
assert(L.validBackup(war));
longer.warranty = { months: '1' };
assert(!L.validBackup(war));

const copy = () => JSON.parse(JSON.stringify(db));
assert(L.validBackup(copy()) && L.validBackup(L.fresh()) && L.validBackup(L.demo('2026-12-31')));
for (const breakIt of [d => delete d.tx, d => { d.tx[0].amount = '1'; }, d => { d.tx[0].wallet = 99; }, d => { d.jobs[0].customerId = 5; }, d => { d.jobs[0].date = '2027-02-31'; },
  d => { d.customers[0].id = '"><img>'; }, d => { d.settings.color = 'red;}'; }, d => { d.seq = 1; }, d => { d.customers = []; }]) {
  const d = copy(); breakIt(d); assert(!L.validBackup(d), String(breakIt));
}
assert(!L.validBackup(null));
eq(L.csv([['=1+1', 5, 'a"b']]), '\ufeff"\'=1+1";5;"a""b"');
console.log('Semua tes logika lolos');
