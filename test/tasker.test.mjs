// Runs the bundled JavaScriptlets (dist/js/*.js) against a fake Tasker runtime
// and real e-Solat API data.
//
//   python3 build.py && TZ=Asia/Kuala_Lumpur node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = fs.readFileSync(path.join(ROOT, 'test/fixtures/SGR01_2026.json'), 'utf8');
const script = (name) => fs.readFileSync(path.join(ROOT, 'dist/js', name + '.js'), 'utf8');

// A minimal fake of Tasker's JavaScript API.
function tasker({ now, globals = {}, locals = {}, files = {} }) {
  const state = { globals: { ...globals }, locals: { ...locals }, files: { ...files }, tasks: [] };
  const ctx = {
    __ES_NOW__: now,
    global: (n) => (n in state.globals ? state.globals[n] : undefined),
    setGlobal: (n, v) => { state.globals[n] = String(v); },
    local: (n) => (n in state.locals ? state.locals[n] : undefined),
    setLocal: (n, v) => { state.locals[n] = String(v); },
    readFile: (p) => { if (!(p in state.files)) throw new Error('no file ' + p); return state.files[p]; },
    writeFile: (p, t) => { state.files[p] = t; },
    performTask: (name, prio, par1) => { state.tasks.push(par1 ? [name, par1] : [name]); },
  };
  state.run = (name) => { vm.runInNewContext(script(name), ctx); return state; };
  return state;
}

const HAVE_2026 = { 'eSolat/SGR01_2026.json': FIXTURE };
const BASE = { EsZone: 'SGR01', EsZoneName: 'x', EsAzan: 'on', SILENT: 'off' };
const taskNames = (s) => s.tasks.map((t) => t[0]);

// Turn the 2026 fixture into a synthetic 366-day 2028 file.
function leapYearFile() {
  const d = JSON.parse(FIXTURE);
  const ms = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'];
  const out = [];
  for (let t = new Date(2028, 0, 1); t.getFullYear() === 2028; t.setDate(t.getDate() + 1)) {
    const src = d.prayerTime[Math.min(out.length, 364)];
    out.push({ ...src, date: String(t.getDate()).padStart(2, '0') + '-' + ms[t.getMonth()] + '-2028' });
  }
  return JSON.stringify({ ...d, prayerTime: out });
}

// ---------------------------------------------------------------- prepare.js
test('prepare: no zone -> open zone picker', () => {
  const s = tasker({ now: '2026-12-07T08:00:00' }).run('prepare');
  assert.equal(s.locals.need_zone, '1');
});

test('prepare: migrates the old %zoneSolat', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { zoneSolat: 'WLY01' } }).run('prepare');
  assert.equal(s.globals.EsZone, 'WLY01');
  assert.equal(s.globals.EsZoneName, 'Kuala Lumpur, Putrajaya');
  assert.equal(s.locals.need_zone, '0');
  assert.equal(s.locals.need_dl, '1');
});

test('prepare: unknown zone code is dropped', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { EsZone: 'KTN03' } }).run('prepare');
  assert.equal(s.locals.need_zone, '1');
});

test('prepare: valid file for this year -> no download', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: BASE, files: HAVE_2026 }).run('prepare');
  assert.equal(s.locals.need_dl, '0');
});

test('prepare: 1 January needs the new year file', () => {
  const s = tasker({ now: '2027-01-01T00:01:00', globals: BASE, files: HAVE_2026 }).run('prepare');
  assert.equal(s.locals.need_dl, '1');
});

test('prepare: Muat Semula forces a download', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { ...BASE, EsForce: '1' }, files: HAVE_2026 }).run('prepare');
  assert.equal(s.locals.need_dl, '1');
});

test('prepare: unset Tasker variable returned as raw %name counts as empty', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { EsZone: '%EsZone' } }).run('prepare');
  assert.equal(s.locals.need_zone, '1');
});

// Pixel widths measured on the user's phone (see src/js/run.js).
const PX = { '⠀': 24, ' ': 9, ':': 6.5, '1': 16.5 };
const NAME_PX = { Subuh: 102, Syuruk: 107, Zohor: 97, Asar: 72, Maghrib: 132, Isyak: 77 };
function layout(row) {
  const starts = []; let x = 0;
  for (const tok of row.split(/([⠀ ]+)/)) {
    if (!tok) continue;
    if (/^[⠀ ]/.test(tok)) {
      assert.doesNotMatch(tok, / {2}/, 'two spaces side by side get squeezed');
      for (const c of tok) x += PX[c];
      continue;
    }
    starts.push(x);
    x += NAME_PX[tok] ?? [...tok].reduce((a, d) => a + (PX[d] ?? 21), 0);
  }
  return { starts, width: x };
}
function checkColumns(top, bottom, label) {
  const a = layout(top), b = layout(bottom);
  assert.equal(a.starts.length, 5, label);
  assert.equal(b.starts.length, 5, label);
  a.starts.forEach((x, i) => assert.ok(Math.abs(x - b.starts[i]) <= 5, `${label} column ${i}: ${x} vs ${b.starts[i]}`));
  assert.ok(Math.max(a.width, b.width) <= 680, `${label}: row too wide (${a.width}, ${b.width})`);
}

// -------------------------------------------------------------------- run.js
test('run: normal morning -> next is Zohor, timetable updated, no alert', () => {
  const s = tasker({ now: '2026-12-07T09:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Zohor');
  assert.equal(s.globals.EsNextTime, '12.57');                 // wakes for the 10-minute reminder
  assert.equal(s.globals.EsNextDisplay, '1:07 PM');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
  assert.equal(s.globals.EsTitle, 'Zohor - 1:07 PM');
  assert.equal(s.globals.EsText, 'Upcoming : <b>Zohor - 1:07 PM</b>');
  const rows = s.globals.EsJadualHtml.split('<br>\n');
  assert.doesNotMatch(s.globals.EsJadualHtml, /&nbsp;| {2}/);
  const BLANK = '⠀';
  assert.doesNotMatch(s.globals.EsJadualHtml, /[  - 　]/);
  assert.deepEqual(rows[0].split(/[⠀ ]+/), ['Subuh', 'Zohor', 'Asar', 'Maghrib', 'Isyak']);
  assert.match(rows[1], /^5:5\d[⠀ ]+1:07[⠀ ]+4:\d\d[⠀ ]+7:\d\d[⠀ ]+8:\d\d$/);
  checkColumns(rows[0], rows[1], '2026-12-07');
  assert.equal(rows[2], BLANK);                                // spacer line
  assert.deepEqual(rows.slice(3), [
    'Isnin, 7 Disember 2026', '27 Jamadilakhir 1448',
    'Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam', 'Kiblat: 291° 7′ 23″']);
  assert.equal(s.globals.EsMiladi, 'Isnin, 7 Disember 2026');
  assert.equal(s.globals.EsHijri, '27 Jamadilakhir 1448');
  assert.equal(s.globals.EsKiblat, '291° 7′ 23″');
});

test('run: at Zohor -> notification + azan, next is Asar', () => {
  const s = tasker({ now: '2026-12-07T13:07:03', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(s.tasks, [['eSolat Notifikasi Azan'], ['eSolat Main Azan', 'eSolat/azan.mp3'], ['eSolat Jadual']]);
  assert.equal(s.globals.EsAlertName, 'Zohor');
  assert.equal(s.globals.EsAlertTime, '1:07 PM');
  assert.equal(s.globals.EsNextName, 'Asar');
});

test('run: Subuh uses the Fajr azan', () => {
  const s = tasker({ now: '2026-12-07T05:54:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(s.tasks[1], ['eSolat Main Azan', 'eSolat/azanFajr.mp3']);
});

test('run: same prayer is not alerted twice', () => {
  const s = tasker({ now: '2026-12-07T13:07:00', globals: BASE, files: HAVE_2026 }).run('run');
  s.tasks.length = 0;
  s.run('run');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
});

test('run: Tasker running 2 minutes late still alerts, 3 minutes late does not', () => {
  const late = tasker({ now: '2026-12-07T13:09:59', globals: BASE, files: HAVE_2026 }).run('run');
  assert.ok(taskNames(late).includes('eSolat Notifikasi Azan'));
  const tooLate = tasker({ now: '2026-12-07T13:10:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.ok(!taskNames(tooLate).includes('eSolat Notifikasi Azan'));
});

test('run: Syuruk is not in the table but is still the Upcoming one', () => {
  const s = tasker({ now: '2026-12-07T06:30:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Syuruk');
  assert.match(s.globals.EsText, /^Upcoming : <b>Syuruk - 7:0\d AM<\/b>$/);
  assert.doesNotMatch(s.globals.EsJadualHtml.split('<br>')[0], /Syuruk/);
});

test('run: Syuruk gives no alert', () => {
  const s = tasker({ now: '2026-12-07T07:04:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
  assert.equal(s.globals.EsNextName, 'Zohor');
});

test('run: Friday Zohor stays "Zohor", notification only', () => {
  const s = tasker({ now: '2026-12-04T13:06:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(taskNames(s), ['eSolat Notifikasi Azan', 'eSolat Jadual']);
  assert.equal(s.globals.EsAlertName, 'Zohor');
  const before = tasker({ now: '2026-12-04T10:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(before.globals.EsNextName, 'Zohor');
});

test('run: no azan when phone is silent, %EsAzan=off, or on a quiet WiFi', () => {
  for (const extra of [{ SILENT: 'vibrate' }, { EsAzan: 'off' },
    { EsSenyapWifi: 'Pejabat, OFFICE_STAFF', WIFII: '>>> CONNECTION <<<\n"OFFICE_STAFF"\nMac: x' }]) {
    const s = tasker({ now: '2026-12-07T13:07:00', globals: { ...BASE, ...extra }, files: HAVE_2026 }).run('run');
    assert.deepEqual(taskNames(s), ['eSolat Notifikasi Azan', 'eSolat Jadual'], JSON.stringify(extra));
  }
  // a quiet SSID that is not the current network does not mute
  const s = tasker({ now: '2026-12-07T13:07:00', files: HAVE_2026,
    globals: { ...BASE, EsSenyapWifi: 'Pejabat', WIFII: '>>> CONNECTION <<<\n"Rumah"' } }).run('run');
  assert.ok(taskNames(s).includes('eSolat Main Azan'));
});

test('run: after Isyak -> tomorrow\'s Subuh', () => {
  const s = tasker({ now: '2026-12-07T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Subuh');
  assert.equal(s.globals.EsNextTime, '05.45');          // reminder for 8 Dec Subuh (5:55)
  assert.equal(s.globals.EsNextDisplay, '5:55 AM (esok)');
  assert.match(s.globals.EsTitle, /esok/);
});

test('run: 31 Dec after Isyak, no 2027 file yet -> falls back, no crash', () => {
  const s = tasker({ now: '2026-12-31T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Subuh');
  assert.equal(s.globals.EsNextTime, '05.56');          // today's Subuh 6:06, minus the reminder
});

test('run: 31 Dec after Isyak with the 2027 file -> 1 Jan 2027 times', () => {
  const d = JSON.parse(FIXTURE);
  const jan1 = { ...d.prayerTime[0], date: '01-Jan-2027', fajr: '06:07:00' };
  const y2027 = JSON.stringify({ ...d, prayerTime: d.prayerTime.map((e, i) => (i ? { ...e, date: e.date.replace('2026', '2027') } : jan1)) });
  const s = tasker({ now: '2026-12-31T21:00:00', globals: { ...BASE, EsPeringatan: 'off' },
    files: { ...HAVE_2026, 'eSolat/SGR01_2027.json': y2027 } }).run('run');
  assert.equal(s.globals.EsNextTime, '06.07');
  assert.equal(s.globals.EsNextDisplay, '6:07 AM (esok)');
});

test('run: 1 Jan, download failed -> error notification and retry in 30 min', () => {
  const s = tasker({ now: '2027-01-01T00:01:00', globals: BASE, locals: { need_dl: '1' }, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsTitle, 'eSolat: tiada data');
  assert.equal(s.globals.EsNextTime, '00.31');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
});

test('run: valid download is saved under zone_year and used', () => {
  const s = tasker({ now: '2026-12-07T09:00:00', globals: { ...BASE, EsForce: '1' }, locals: { need_dl: '1' },
    files: { 'eSolat/muat_turun.json': FIXTURE } }).run('run');
  assert.ok(s.files['eSolat/SGR01_2026.json']);
  assert.equal(s.globals.EsForce, '');
  assert.equal(s.globals.EsNextName, 'Zohor');
});

test('run: download for the wrong zone or an error page is rejected', () => {
  const wrong = JSON.stringify({ ...JSON.parse(FIXTURE), zone: 'WLY01' });
  for (const body of [wrong, '<html>error</html>', '{"status":"NO_RECORD!","zone":"SGR01","prayerTime":{"data":[]}}']) {
    const s = tasker({ now: '2026-12-07T09:00:00', globals: BASE, locals: { need_dl: '1' },
      files: { ...HAVE_2026, 'eSolat/muat_turun.json': body } }).run('run');
    assert.equal(s.files['eSolat/SGR01_2026.json'], FIXTURE, 'existing file must be kept');
    assert.equal(s.globals.EsNextName, 'Zohor');
  }
});

test('run: every day of the real 2026 file is found (incl. August, "Ogos")', () => {
  for (let t = new Date(2026, 0, 1); t.getFullYear() === 2026; t.setDate(t.getDate() + 1)) {
    const iso = `2026-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}T09:00:00`;
    const s = tasker({ now: iso, globals: BASE, files: HAVE_2026 }).run('run');
    assert.notEqual(s.globals.EsTitle, 'eSolat: tiada data', iso);
    const rows = s.globals.EsJadualHtml.split('<br>\n');
    checkColumns(rows[0], rows[1], iso);
  }
});

test('run: leap year 31 December works (lookup by date, not day number)', () => {
  const s = tasker({ now: '2028-12-31T09:00:00', globals: BASE,
    files: { 'eSolat/SGR01_2028.json': leapYearFile() } }).run('run');
  assert.equal(s.globals.EsNextName, 'Zohor');
  assert.equal(s.globals.EsMiladi, 'Ahad, 31 Disember 2028');
});

// ------------------------------------------------- reminders and Ramadan Imsak
test('run: reminder 10 minutes before Asar, then wakes at Asar itself', () => {
  const s = tasker({ now: '2026-12-07T16:20:00', globals: BASE, files: HAVE_2026 }).run('run');
  const asr = JSON.parse(FIXTURE).prayerTime.find((e) => e.date === '07-Dis-2026').asr;  // e.g. 16:30:00
  assert.equal(asr.slice(0, 5), '16:30', 'fixture changed; fix the times in this test');
  assert.deepEqual(taskNames(s), ['eSolat Peringatan', 'eSolat Jadual']);
  assert.equal(s.globals.EsRemindTitle, 'Asar dalam 10 minit');
  assert.match(s.globals.EsRemindText, /<b>Asar<\/b> \(4:30 PM\) akan masuk dalam 10 minit bagi kawasan <b>Gombak/);
  assert.equal(s.globals.EsNextName, 'Asar');
  assert.equal(s.globals.EsNextTime, '16.30');
  // not twice
  s.tasks.length = 0;
  s.run('run');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
});

test('run: %EsPeringatan sets the minutes; off disables; odd values are clamped', () => {
  const at = (now, v) => tasker({ now, globals: { ...BASE, EsPeringatan: v }, files: HAVE_2026 }).run('run');
  assert.equal(at('2026-12-07T09:00:00', '15').globals.EsNextTime, '12.52');
  assert.equal(at('2026-12-07T09:00:00', 'off').globals.EsNextTime, '13.07');
  assert.equal(at('2026-12-07T09:00:00', '0').globals.EsNextTime, '13.07');
  assert.equal(at('2026-12-07T09:00:00', '1').globals.EsNextTime, '13.02');   // at least 5
  assert.equal(at('2026-12-07T09:00:00', '999').globals.EsNextTime, '12.07'); // at most 60
  assert.equal(at('2026-12-07T09:00:00', 'abc').globals.EsNextTime, '12.57'); // default 10
  assert.deepEqual(taskNames(at('2026-12-07T12:57:00', 'off')), ['eSolat Jadual']);
});

test('run: a reminder that is late by up to 2 minutes still shows the real minutes left', () => {
  const s = tasker({ now: '2026-12-07T12:59:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsRemindTitle, 'Zohor dalam 8 minit');
});

test('run: Syuruk still wakes the task (Upcoming moves to Zohor)', () => {
  const s = tasker({ now: '2026-12-07T06:30:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.match(s.globals.EsNextTime, /^07\.0\d$/);
});

// 2026-03-01 is 11 Ramadan 1447 in the fixture.
const RAMADAN_DAY = JSON.parse(FIXTURE).prayerTime.find((e) => e.date === '01-Mac-2026');
test('fixture: 1 March 2026 is in Ramadan', () => assert.match(RAMADAN_DAY.hijri, /^1447-09-/));

test('run: Ramadan -> Imsak alert instead of the Subuh reminder', () => {
  const im = RAMADAN_DAY.imsak.slice(0, 5);
  const before = tasker({ now: '2026-03-01T04:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(before.globals.EsNextTime, im.replace(':', '.'));
  assert.equal(before.globals.EsNextName, 'Subuh');
  const s = tasker({ now: `2026-03-01T${im}:00`, globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(taskNames(s), ['eSolat Peringatan', 'eSolat Jadual']);
  assert.match(s.globals.EsRemindTitle, /^Imsak - \d:\d\d AM$/);
  assert.match(s.globals.EsRemindText, /imsak.*Subuh pada \d:\d\d AM/);
  assert.equal(s.globals.EsNextTime, RAMADAN_DAY.fajr.slice(0, 5).replace(':', '.'));
  // Imsak on the Hijri line, Kiblat still the last line
  const rows = s.globals.EsJadualHtml.split('<br>\n');
  assert.match(rows[4], /^11 Ramadan 1447 · Imsak 6:07 AM$/);
  assert.match(rows[6], /^Kiblat/);
  // other prayers still get reminders in Ramadan
  const z = tasker({ now: '2026-03-01T09:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.notEqual(z.globals.EsNextTime, RAMADAN_DAY.dhuhr.slice(0, 5).replace(':', '.'));
});

test('run: outside Ramadan no Imsak line', () => {
  const s = tasker({ now: '2026-12-07T09:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.doesNotMatch(s.globals.EsJadualHtml, /Imsak/);
});

// ------------------------------------------------------ next year, tidying up
test('prepare: December without next year\'s file -> fetch it, with the POST body', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: BASE, files: HAVE_2026 }).run('prepare');
  assert.equal(s.locals.need_next, '1');
  assert.equal(s.locals.next_body, 'datestart=2027-01-01&dateend=2027-12-31');
  assert.equal(s.globals.EsPeringatan, '10');
});

test('prepare: no next-year fetch outside December, or once the file is here', () => {
  const nov = tasker({ now: '2026-11-30T08:00:00', globals: BASE, files: HAVE_2026 }).run('prepare');
  assert.equal(nov.locals.need_next, '0');
  const y2027 = FIXTURE.replaceAll('2026', '2027');
  const have = tasker({ now: '2026-12-07T08:00:00', globals: BASE,
    files: { ...HAVE_2026, 'eSolat/SGR01_2027.json': y2027 } }).run('prepare');
  assert.equal(have.locals.need_next, '0');
});

function housekeep({ now, files, locals = {}, globals = BASE }) {
  // Like tasker(), plus listFiles (full paths, as on the phone) and deleteFile.
  const s = tasker({ now, globals, locals, files });
  s.deleted = [];
  s.run = (name) => {
    const ctxScript = fs.readFileSync(path.join(ROOT, 'dist/js', name + '.js'), 'utf8');
    vm.runInNewContext(ctxScript, {
      __ES_NOW__: now,
      global: (n) => s.globals[n], setGlobal: (n, v) => { s.globals[n] = String(v); },
      local: (n) => s.locals[n], setLocal: (n, v) => { s.locals[n] = String(v); },
      readFile: (p) => { if (!(p in s.files)) throw new Error('no file'); return s.files[p]; },
      writeFile: (p, t) => { s.files[p] = t; },
      listFiles: (dir) => Object.keys(s.files).filter((p) => p.startsWith(dir + '/'))
        .map((p) => '/storage/emulated/0/' + p).join('\n'),
      deleteFile: (p) => { s.deleted.push(p); delete s.files[p]; },
    });
    return s;
  };
  return s;
}

test('housekeep: saves a valid next-year download, ignores NO_RECORD', () => {
  const y2027 = FIXTURE.replaceAll('2026', '2027');
  const ok = housekeep({ now: '2026-12-07T08:00:00', locals: { need_next: '1' },
    files: { ...HAVE_2026, 'eSolat/muat_turun_tahun_depan.json': y2027 } }).run('housekeep');
  assert.equal(ok.files['eSolat/SGR01_2027.json'], JSON.stringify(JSON.parse(y2027)));
  const no = housekeep({ now: '2026-12-07T08:00:00', locals: { need_next: '1' },
    files: { ...HAVE_2026, 'eSolat/muat_turun_tahun_depan.json':
      '{"prayerTime":{"data":["No data available for the current request"]},"status":"NO_RECORD!","zone":"SGR01"}' } })
    .run('housekeep');
  assert.ok(!('eSolat/SGR01_2027.json' in no.files));
});

test('housekeep: deletes other zones, past years and old-project files, once a day', () => {
  const files = { ...HAVE_2026, 'eSolat/SGR01_2027.json': 'x', 'eSolat/SGR01_2025.json': 'x', 'eSolat/WLY01_2026.json': 'x',
    'eSolat/data.json': 'x', 'eSolat/controller.js': 'x', 'eSolat/SGR01.json': 'x',
    'eSolat/azan.mp3': 'x', 'eSolat/azanFajr.mp3': 'x', 'eSolat/muat_turun.json': 'x', 'eSolat/notes.txt': 'x' };
  const s = housekeep({ now: '2026-12-07T08:00:00', files }).run('housekeep');
  assert.deepEqual(s.deleted.sort(), ['eSolat/SGR01.json', 'eSolat/SGR01_2025.json', 'eSolat/WLY01_2026.json',
    'eSolat/controller.js', 'eSolat/data.json']);
  assert.ok(s.files['eSolat/SGR01_2026.json'] && s.files['eSolat/SGR01_2027.json'] && s.files['eSolat/azan.mp3']);
  s.files['eSolat/WLY01_2026.json'] = 'x';
  s.deleted.length = 0;
  s.run('housekeep');
  assert.deepEqual(s.deleted, [], 'only once a day');
});

test('housekeep: never deletes anything when this year\'s file is not valid', () => {
  const s = housekeep({ now: '2027-01-01T00:01:00', files: { ...HAVE_2026, 'eSolat/WLY01_2026.json': 'x' } })
    .run('housekeep');
  assert.deepEqual(s.deleted, []);
});

// --------------------------------------------------------------- zone picker
test('zone picker: states -> zones -> save', () => {
  const s = tasker({ now: '2026-12-07T09:00:00' }).run('zone_states');
  assert.equal(s.locals.state_items.split('|').length, 14);

  s.locals.ld_selected = 'Kelantan';
  s.run('zone_list');
  assert.deepEqual(s.locals.zone_items.split('|').map((z) => z.slice(0, 5)), ['KTN01', 'KTN02']);

  s.locals.ld_selected = s.locals.zone_items.split('|')[1];
  s.run('zone_save');
  assert.equal(s.locals.zone_ok, '1');
  assert.equal(s.globals.EsZone, 'KTN02');
});

test('zone picker: every zone code is unique and belongs to a state', () => {
  const s = tasker({ now: '2026-12-07T09:00:00' }).run('zone_states');
  const states = s.locals.state_items.split('|');
  let total = 0;
  for (const st of states) {
    s.locals.ld_selected = st;
    s.run('zone_list');
    total += s.locals.zone_items.split('|').filter(Boolean).length;
  }
  assert.equal(total, 60);
});

// ---- Kemas Kini ------------------------------------------------------------
const PRJ = (build) => `<TaskerData sr="" dvi="1" tv="6.7.9"><Task>(function () {\nvar ES_BUILD = '${build}';\n})();</Task></TaskerData>`;

test('update: newer build is saved and the user is told to import it', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { EsVersion: '2026-12-07 10:00' },
    files: { 'Download/eSolat.prj.xml': PRJ('2026-12-08 09:30') } }).run('update');
  assert.equal(s.locals.update_msg, 'eSolat versi 2026-12-08 09:30 (kini 2026-12-07 10:00) disimpan di ' +
    'Download/eSolat.prj.xml. Import dalam Tasker untuk kemas kini.');
});

test('update: same build -> already up to date', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { EsVersion: '2026-12-07 10:00' },
    files: { 'Download/eSolat.prj.xml': PRJ('2026-12-07 10:00') } }).run('update');
  assert.equal(s.locals.update_msg, 'eSolat sudah versi terkini (2026-12-07 10:00).');
});

test('update: missing or bad download -> error', () => {
  for (const files of [{}, { 'Download/eSolat.prj.xml': '404: Not Found' }]) {
    const s = tasker({ now: '2026-12-07T08:00:00', files }).run('update');
    assert.match(s.locals.update_msg, /gagal/);
  }
});

test('update: the real built project file carries its build stamp', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const s = tasker({ now: '2026-12-07T08:00:00', files: { 'Download/eSolat.prj.xml': xml } }).run('update');
  assert.match(s.locals.update_msg, /^eSolat versi \d{4}-\d\d-\d\d \d\d:\d\d disimpan/);
});
