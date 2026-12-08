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
    // Like Tasker: full paths, newline-separated.
    listFiles: (dir) => Object.keys(state.files).filter((p) => p.startsWith(dir + '/'))
      .map((p) => '/storage/emulated/0/' + p).join('\n'),
  };
  // Like Tasker: the task's existing locals go into the script as JS
  // variables, and come back out when it ends (over any setLocal).
  state.run = (name) => {
    const names = Object.keys(state.locals);
    for (const n of names) ctx[n] = state.locals[n];
    vm.runInNewContext(script(name), ctx);
    for (const n of names) { state.locals[n] = String(ctx[n]); delete ctx[n]; }
    return state;
  };
  return state;
}

const HAVE_2026 = { 'eSolat/SGR01_2026.json': FIXTURE };
// The default azan sounds, already downloaded.
const BASE = { EsZone: 'SGR01', EsZoneName: 'x', EsAzan: 'on', SILENT: 'off',
  EsBunyiAzanOk: 'alafasy-hejaz-2010.mp3', EsBunyiSubuhOk: 'alafasy-hejaz-2010_subuh.mp3' };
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

// %WIFII when not connected, in the format seen on the user's phone
// (2026-12-08): names without quotes, one block per access point.
const ap = (name, sig) => `${name}\nMac: 00:00:00:00:00:${String(sig).padStart(2, '0')}\nCap: [ESS]\nSig: ${sig}\nChl: 11\n`;
const WIFI_SCAN = '>>> SCAN <<<\n\n' + [ap('OFFICE_GUEST', 6), ap('OFFICE_STAFF', 6), ap('Kedai Kopi, Wifi', 2),
  ap('OFFICE_STAFF', 8), ap('OFFICE_STAFF_6G', 7), ap('Masjid', 4)].join('\n');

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
const PX = { '⠀': 24, ' ': 9, ':': 6.5, '1': 16.5, '▸': 20 };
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
    const mark = tok.startsWith('▸') ? PX['▸'] : 0;
    const word = mark ? tok.slice(1) : tok;
    const w = mark + (NAME_PX[word] ?? [...word].reduce((a, d) => a + (PX[d] ?? 21), 0));
    starts.push(x + w / 2);   // centre of the column
    x += w;
  }
  return { starts, width: x };
}
function checkColumns(top, bottom, label) {
  const a = layout(top), b = layout(bottom);
  assert.equal(a.starts.length, 5, label);
  assert.equal(b.starts.length, 5, label);
  assert.doesNotMatch(top + '\n' + bottom, /^ /m, 'a leading space gets trimmed');
  a.starts.forEach((x, i) => assert.ok(Math.abs(x - b.starts[i]) <= 5, `${label} column ${i} centre: ${x} vs ${b.starts[i]}`));
  // even grid: every step between column centres is the same (within 15 px; pads come in 24 and 9 px steps)
  for (const r of [a, b]) {
    const steps = r.starts.slice(1).map((x, i) => x - r.starts[i]);
    assert.ok(Math.max(...steps) - Math.min(...steps) <= 15, `${label}: uneven columns ${steps}`);
  }
  assert.ok(Math.max(a.width, b.width) <= 680, `${label}: row too wide (${a.width}, ${b.width})`);
}

// -------------------------------------------------------------------- run.js
test('run: normal morning -> next is Zohor, timetable updated, no alert', () => {
  const s = tasker({ now: '2026-12-07T09:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Zohor');
  assert.equal(s.globals.EsNextTime, '12.57');                 // wakes for the 10-minute reminder
  assert.equal(s.globals.EsNextDisplay, '1:07 PM');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
  assert.equal(s.globals.EsTitle, 'Menuju Zohor - 1:07 PM');
  assert.equal(s.globals.EsText, 'Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam');
  const rows = s.globals.EsJadualHtml.split('<br>\n');
  assert.doesNotMatch(s.globals.EsJadualHtml, /&nbsp;| {2}/);
  const BLANK = '⠀';
  assert.doesNotMatch(s.globals.EsJadualHtml, /[  - 　]/);
  assert.deepEqual(rows[0].split(/[⠀ ]+/).filter(Boolean), ['Subuh', '▸Zohor', 'Asar', 'Maghrib', 'Isyak']);
  assert.match(rows[1], /^[⠀ ]*5:5\d[⠀ ]+▸1:07[⠀ ]+4:\d\d[⠀ ]+7:\d\d[⠀ ]+8:\d\d$/);
  assert.equal(s.globals.EsNextMs, String(new Date(2026, 11, 7, 13, 7).getTime()));
  checkColumns(rows[0], rows[1], '2026-12-07');
  assert.equal(rows[2], BLANK);                                // spacer line
  assert.deepEqual(rows.slice(3), [
    'Isnin, 7 Disember 2026', '27 Jamadilakhir 1448 · Puasa sunat',   // Monday
    'Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam', 'Kiblat: 291° 7′ 23″']);
  assert.equal(s.globals.EsMiladi, 'Isnin, 7 Disember 2026');
  assert.equal(s.globals.EsHijri, '27 Jamadilakhir 1448');
  assert.equal(s.globals.EsKiblat, '291° 7′ 23″');
});

test('run: at Zohor -> notification + azan, next is Asar', () => {
  const s = tasker({ now: '2026-12-07T13:07:03', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(s.tasks, [['eSolat Notifikasi Azan'], ['eSolat Main Azan', 'eSolat/azan/alafasy-hejaz-2010.mp3'], ['eSolat Jadual']]);
  assert.equal(s.globals.EsAlertName, 'Zohor');
  assert.equal(s.globals.EsAlertTime, '1:07 PM');
  assert.match(s.globals.EsAlertText, /^Telah masuk waktu solat fardhu Zohor bagi kawasan .+ dan kawasan-kawasan yang sewaktu dengannya\. Marilah menunaikan solat\.$/);
  assert.doesNotMatch(s.globals.EsAlertText, /tidak dimainkan/);
  assert.equal(s.globals.EsNextName, 'Asar');
});

test('run: Subuh uses the Fajr azan', () => {
  const s = tasker({ now: '2026-12-07T05:54:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(s.tasks[1], ['eSolat Main Azan', 'eSolat/azan/alafasy-hejaz-2010_subuh.mp3']);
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

test('run: Syuruk is not in the table but is still the next one', () => {
  const s = tasker({ now: '2026-12-07T06:30:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Syuruk');
  assert.match(s.globals.EsTitle, /^Menuju Syuruk - 7:0\d AM$/);
  assert.doesNotMatch(s.globals.EsJadualHtml.split('<br>')[0], /Syuruk/);
});

test('run: Syuruk gives no alert; next is Dhuha', () => {
  const s = tasker({ now: '2026-12-07T07:04:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(taskNames(s), ['eSolat Jadual']);
  assert.equal(s.globals.EsNextName, 'Dhuha');
  assert.equal(s.globals.EsTitle, 'Menuju Dhuha - 7:29 AM');
  assert.equal(s.globals.EsNextMs, String(new Date(2026, 11, 7, 7, 29).getTime()));
  assert.equal(s.globals.EsNextTime, '07.29');
  assert.doesNotMatch(s.globals.EsJadualHtml.split('<br>')[0], /Dhuha|▸/);
});

test('run: Friday Zohor stays "Zohor", notification only', () => {
  const s = tasker({ now: '2026-12-04T13:06:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.deepEqual(taskNames(s), ['eSolat Notifikasi Azan', 'eSolat Jadual']);
  assert.equal(s.globals.EsAlertName, 'Zohor');
  assert.match(s.globals.EsAlertText, /\(Azan tidak dimainkan: solat Jumaat\)$/);
  const before = tasker({ now: '2026-12-04T10:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(before.globals.EsNextName, 'Zohor');
});

test('run: no azan when phone is silent, %EsAzan=off, or on a quiet WiFi', () => {
  for (const [extra, why] of [[{ SILENT: 'vibrate' }, 'mod senyap'], [{ EsAzan: 'off' }, 'azan dimatikan dalam Tetapan'],
    [{ INTERRUPT: 'priority' }, 'mod Jangan Ganggu'], [{ INTERRUPT: 'none' }, 'mod Jangan Ganggu'],
    [{ EsSenyapWifi: 'Pejabat, OFFICE_STAFF', WIFII: '>>> CONNECTION <<<\n"OFFICE_STAFF"\nMac: x' }, 'WiFi senyap OFFICE_STAFF'],
    // not connected: nearby networks from the last scan
    [{ EsSenyapWifi: 'Rumah,OFFICE_STAFF', WIFII: WIFI_SCAN }, 'WiFi senyap OFFICE_STAFF']]) {
    const s = tasker({ now: '2026-12-07T13:07:00', globals: { ...BASE, ...extra }, files: HAVE_2026 }).run('run');
    assert.deepEqual(taskNames(s), ['eSolat Notifikasi Azan', 'eSolat Jadual'], JSON.stringify(extra));
    assert.ok(s.globals.EsAlertText.endsWith(' (Azan tidak dimainkan: ' + why + ')'), JSON.stringify(extra));
  }
  // Do Not Disturb off ("all") does not mute
  const on = tasker({ now: '2026-12-07T13:07:00', globals: { ...BASE, INTERRUPT: 'all' }, files: HAVE_2026 }).run('run');
  assert.ok(taskNames(on).includes('eSolat Main Azan'));
  // a quiet SSID that is not the current network does not mute
  const s = tasker({ now: '2026-12-07T13:07:00', files: HAVE_2026,
    globals: { ...BASE, EsSenyapWifi: 'Pejabat', WIFII: '>>> CONNECTION <<<\n"Rumah"' } }).run('run');
  assert.ok(taskNames(s).includes('eSolat Main Azan'));
  // names match exactly, not as part of another name
  for (const [WIFII, quiet] of [['>>> CONNECTION <<<\n"Pejabat_Tetamu"', 'Pejabat'], [WIFI_SCAN, 'OFFICE,STAFF,Cap: [ESS]']]) {
    const p = tasker({ now: '2026-12-07T13:07:00', files: HAVE_2026,
      globals: { ...BASE, EsSenyapWifi: quiet, WIFII } }).run('run');
    assert.ok(taskNames(p).includes('eSolat Main Azan'), WIFII);
  }
});

test('run: after Isyak -> tomorrow\'s Subuh', () => {
  const s = tasker({ now: '2026-12-07T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Subuh');
  assert.equal(s.globals.EsNextTime, '05.45');          // reminder for 8 Dec Subuh (5:55)
  assert.equal(s.globals.EsNextDisplay, '5:55 AM (esok)');
  assert.match(s.globals.EsTitle, /esok/);
});

test('run: after Isyak the table shows tomorrow; before, today', () => {
  const day = tasker({ now: '2026-12-07T20:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.match(day.globals.EsJadualHtml, /Isnin, 7 Disember 2026/);
  const night = tasker({ now: '2026-12-07T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  const h = night.globals.EsJadualHtml;
  assert.match(h, /Selasa, 8 Disember 2026/);
  assert.doesNotMatch(h, /7 Disember/);
  assert.ok(h.includes(night.globals.EsHijri));
  assert.notEqual(day.globals.EsHijri, night.globals.EsHijri);
  // tomorrow's Subuh (5:55) is the marked time, not today's
  const times = h.split('<br>')[1].split(/[⠀ \n]+/).filter(Boolean);
  assert.equal(times[0], '▸' + night.globals.EsNextDisplay.replace(/ AM.*/, ''));
});

test('run: 31 Dec after Isyak, no 2027 file yet -> falls back, no crash', () => {
  const s = tasker({ now: '2026-12-31T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Subuh');
  assert.equal(s.globals.EsNextTime, '05.56');          // today's Subuh 6:06, minus the reminder
  assert.match(s.globals.EsJadualHtml, /31 Disember 2026/);   // no 2027 data: stays on today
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

test('build: Tetapan goes on to the next list when set_more is 1', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const i = xml.indexOf('<nme>eSolat Tetapan</nme><pri>');
  const acts = xml.slice(i, xml.indexOf('</Task>', i)).split('<Action ').slice(1);
  const goNext = acts.find((a) => a.includes('<label>Senarai seterusnya</label>'));
  const n = Number(/<Int sr="arg1" val="(\d+)"\/>/.exec(goNext)[1]);
  assert.match(acts[n - 1], /<label>Senarai kedua<\/label>/, 'the Goto lands on the second list');
  assert.match(goNext, /<lhs>%set_more<\/lhs>/);
  assert.ok(!xml.includes('tetapan</Str>'), 'the zone picker is not used by Tetapan');
});

test('build: zone picker Batal goes back to states; results in a list dialog, no popups', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const task = (name) => { const i = xml.indexOf(`<nme>${name}</nme><pri>`); return xml.slice(i, xml.indexOf('</Task>', i)); };
  assert.match(task('eSolat Pilih Zon'), /<label>Kembali ke negeri<\/label><Int sr="arg0" val="0"\/><Int sr="arg1" val="1"\/>/);
  assert.doesNotMatch(xml, /<code>550<\/code>/, 'no Popup actions');
  assert.ok(!xml.includes('<nme>eSolat Kemas Kini</nme>'), 'Kemas Kini runs inside Tetapan');
  const tetapan = task('eSolat Tetapan');
  assert.match(tetapan, /<label>Dialog keputusan<\/label>.*<Str sr="arg2" ve="3">%res_title<\/Str><Str sr="arg3" ve="3">%resitems<\/Str>.*<Str sr="arg6" ve="3">Kembali<\/Str>/s);
  assert.match(tetapan, /<lhs>%set_kind<\/lhs><op>2<\/op><rhs>update<\/rhs>/);
  assert.match(tetapan, /<lhs>%set_kind<\/lhs><op>2<\/op><rhs>refresh<\/rhs>/);
  const refresh = task('eSolat Muat Semula');
  assert.match(refresh, /<label>Simpan data baru<\/label>/);
  assert.match(refresh, /<label>Dialog keputusan<\/label>.*<Str sr="arg6" ve="3">Tutup<\/Str>/s);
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

test('run: Syuruk still wakes the task (next moves to Dhuha)', () => {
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

test('housekeep: deletes other zones, past years and old-project files (and old azan MP3s), once a day', () => {
  const files = { ...HAVE_2026, 'eSolat/SGR01_2027.json': 'x', 'eSolat/SGR01_2025.json': 'x', 'eSolat/WLY01_2026.json': 'x',
    'eSolat/data.json': 'x', 'eSolat/controller.js': 'x', 'eSolat/SGR01.json': 'x',
    'eSolat/azan.mp3': 'x', 'eSolat/azanFajr.mp3': 'x', 'eSolat/muat_turun.json': 'x', 'eSolat/notes.txt': 'x' };
  const s = housekeep({ now: '2026-12-07T08:00:00', files }).run('housekeep');
  assert.deepEqual(s.deleted.sort(), ['eSolat/SGR01.json', 'eSolat/SGR01_2025.json', 'eSolat/WLY01_2026.json',
    'eSolat/azan.mp3', 'eSolat/azanFajr.mp3', 'eSolat/controller.js', 'eSolat/data.json']);
  assert.ok(s.files['eSolat/SGR01_2026.json'] && s.files['eSolat/SGR01_2027.json'] && s.files['eSolat/notes.txt']);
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
  assert.equal(s.locals.res_title, 'Versi baru dimuat turun');
  assert.deepEqual(s.locals.res_items.split('|'), ['Versi baru: 2026-12-08 09:30', 'Versi kini: 2026-12-07 10:00',
    'Disimpan di Download/eSolat.prj.xml', 'Import fail itu dalam Tasker untuk kemas kini']);
});

test('update: same build -> already up to date', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { EsVersion: '2026-12-07 10:00' },
    files: { 'Download/eSolat.prj.xml': PRJ('2026-12-07 10:00') } }).run('update');
  assert.equal(s.locals.res_title, 'Sudah versi terkini');
  assert.equal(s.locals.res_items, 'Versi 2026-12-07 10:00');
});

test('update: missing or bad download -> error', () => {
  for (const files of [{}, { 'Download/eSolat.prj.xml': '404: Not Found' }]) {
    const s = tasker({ now: '2026-12-07T08:00:00', files }).run('update');
    assert.equal(s.locals.res_title, 'Kemas Kini gagal');
  }
});

test('update: the real built project file carries its build stamp', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const s = tasker({ now: '2026-12-07T08:00:00', files: { 'Download/eSolat.prj.xml': xml } }).run('update');
  assert.match(s.locals.res_items, /^Versi baru: \d{4}-\d\d-\d\d \d\d:\d\d\|/);
});

// ------------------------------------------------- marker, countdown, warning
test('run: the next prayer is marked in both rows, columns still line up all year', () => {
  const at = { Subuh: '04:00', Zohor: '09:00', Asar: '14:00', Maghrib: '17:30', Isyak: '19:45' };
  for (const [name, hm] of Object.entries(at)) {
    for (let t = new Date(2026, 0, 1); t.getFullYear() === 2026; t.setDate(t.getDate() + 1)) {
      const iso = `2026-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}T${hm}:00`;
      const s = tasker({ now: iso, globals: BASE, files: HAVE_2026 }).run('run');
      assert.equal(s.globals.EsNextName, name, iso);
      const rows = s.globals.EsJadualHtml.split('<br>\n');
      const top = rows[0].split(/[⠀ ]+/).filter(Boolean), bottom = rows[1].split(/[⠀ ]+/).filter(Boolean);
      const i = top.indexOf('▸' + name);
      assert.ok(i >= 0, `${iso}: ${rows[0]}`);
      assert.ok(bottom[i].startsWith('▸'), `${iso}: ${rows[1]}`);
      assert.equal(rows[0].split('▸').length, 2, 'only one mark');
      checkColumns(rows[0], rows[1], iso);
    }
  }
});

test('run: Syuruk next -> no mark (it is not in the table); after Isyak Subuh is marked', () => {
  const s = tasker({ now: '2026-12-07T06:30:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(s.globals.EsNextName, 'Syuruk');
  assert.doesNotMatch(s.globals.EsJadualHtml, /▸/);
  const n = tasker({ now: '2026-12-07T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.match(n.globals.EsJadualHtml, /^[⠀ ]*▸Subuh/);
});

test('run: EsNextMs counts down to tomorrow\'s Subuh after Isyak, and to the retry on error', () => {
  const s = tasker({ now: '2026-12-07T21:00:00', globals: BASE, files: HAVE_2026 }).run('run');
  const d = new Date(Number(s.globals.EsNextMs));
  assert.equal(d.getDate(), 8);
  assert.equal(`${d.getHours()}:${d.getMinutes()}`, s.globals.EsNextDisplay.replace(/ AM.*/, ''));
  const e = tasker({ now: '2027-01-01T00:01:00', globals: BASE, files: HAVE_2026 }).run('run');
  assert.equal(Number(e.globals.EsNextMs), new Date('2027-01-01T00:31:00').getTime());
});

// housekeep with performTask recorded (housekeep() has no performTask).
function hk(now, files) {
  const s = tasker({ now, globals: BASE, files });
  s.run = (name) => {
    vm.runInNewContext(script(name), {
      __ES_NOW__: now,
      global: (n) => s.globals[n], setGlobal: (n, v) => { s.globals[n] = String(v); },
      local: (n) => s.locals[n], setLocal: (n, v) => { s.locals[n] = String(v); },
      readFile: (p) => { if (!(p in s.files)) throw new Error('no file'); return s.files[p]; },
      writeFile: (p, t) => { s.files[p] = t; },
      listFiles: () => '', deleteFile: () => {},
      performTask: (n) => { s.tasks.push(n); },
    });
    return s;
  };
  return s;
}

test('housekeep: from 28 Dec, after 8 am, warns once a day if next year is missing', () => {
  assert.deepEqual(hk('2026-12-27T09:00:00', HAVE_2026).run('housekeep').tasks, [], 'too early in December');
  assert.deepEqual(hk('2026-12-28T07:30:00', HAVE_2026).run('housekeep').tasks, [], 'before 8 am');
  const s = hk('2026-12-28T09:00:00', HAVE_2026).run('housekeep');
  assert.deepEqual(s.tasks, ['eSolat Amaran']);
  assert.equal(s.globals.EsWarnTitle, 'Waktu solat 2027 belum ada');
  assert.match(s.globals.EsWarnText, /SGR01 - Gombak/);
  s.tasks.length = 0;
  s.run('housekeep');
  assert.deepEqual(s.tasks, [], 'once a day');
  const y2027 = FIXTURE.replaceAll('2026', '2027');
  assert.deepEqual(hk('2026-12-30T09:00:00', { ...HAVE_2026, 'eSolat/SGR01_2027.json': y2027 }).run('housekeep').tasks,
    [], 'file is here');
});

// ---------------------------------------------------------------- Tetapan
const WIFI_HOME = '>>> CONNECTION <<<\nWifi\n"Rumah Kita"\nMac: aa:bb\nIP: 192.168.1.2';
function settings(globals, steps) {
  // steps: the items picked in the first and (if shown) second list
  const s = tasker({ now: '2026-12-07T09:00:00', globals: { ...BASE, ...globals } });
  s.run('settings_menu');
  const menu = s.locals.set_items.split('|');
  s.locals.ld_selected = menu.find((m) => m.startsWith(steps[0]));
  s.run('settings_pick');
  let sub = null;
  const subs = [];
  for (let i = 1; s.locals.set_done !== '1'; i++) {   // set_more: another list follows
    sub = s.locals.sub_items.split('|');
    subs.push(sub);
    s.locals.ld_selected = sub.find((m) => m.startsWith(steps[i]));
    s.run('settings_apply');
    if (s.locals.set_more !== '1') break;
  }
  return { s, menu, sub: subs[0] || null, subs };
}

test('settings: menu shows the current values', () => {
  const { menu } = settings({ EsPeringatan: '15', EsSenyapWifi: 'Pejabat,Masjid', EsZone: 'WLY01' }, ['Azan']);
  assert.deepEqual(menu.slice(0, -1), ['Azan: Hidup', 'Bunyi azan: Alafasy Hejaz 2010 / Subuh: Alafasy Hejaz 2010', 'Peringatan: 15 minit sebelum',
    'Dhuha: Hidup', 'Puasa sunat: Semua', 'Jumaat: Hidup', 'WiFi senyap: Pejabat, Masjid',
    'Zon: WLY01 - Kuala Lumpur, Putrajaya', 'Muat Semula data waktu solat']);
  assert.match(menu.at(-1), /^Kemas Kini eSolat \(versi \d{4}-\d\d-\d\d \d\d:\d\d\)$/, 'shows the installed build');
  const off = settings({ EsAzan: 'off', EsPeringatan: 'off' }, ['Azan']).menu;
  assert.deepEqual(off.slice(0, 3), ['Azan: Mati (notifikasi sahaja)', 'Bunyi azan: Alafasy Hejaz 2010 / Subuh: Alafasy Hejaz 2010', 'Peringatan: Mati']);
});

test('settings: Azan offers Hidup and Mati, ticking the current one', () => {
  const { s, sub } = settings({}, ['Azan', 'Mati']);
  assert.deepEqual(sub, ['Hidup ✓', 'Mati (notifikasi sahaja)']);
  assert.equal(s.globals.EsAzan, 'off');
  assert.equal(s.locals.set_show, '1');
  const on = settings({ EsAzan: 'off' }, ['Azan', 'Hidup']);
  assert.deepEqual(on.sub, ['Hidup', 'Mati (notifikasi sahaja) ✓']);
  assert.equal(on.s.globals.EsAzan, 'on');
  const same = settings({}, ['Azan', 'Hidup']);
  assert.equal(same.s.globals.EsAzan, 'on');
  assert.equal(same.s.locals.set_show, '0', 'no message when nothing changed');
});

test('settings: Peringatan list ticks the current value, saves the new one and refreshes', () => {
  const { s, sub } = settings({ EsPeringatan: '10' }, ['Peringatan', '20']);
  assert.deepEqual(sub, ['Mati', '5 minit sebelum', '10 minit sebelum ✓', '15 minit sebelum', '20 minit sebelum',
    '30 minit sebelum']);
  assert.equal(s.globals.EsPeringatan, '20');
  assert.equal(s.locals.set_refresh, '1');
  assert.equal(settings({}, ['Peringatan', 'Mati']).s.globals.EsPeringatan, 'off');
  assert.equal(settings({ EsPeringatan: 'off' }, ['Peringatan', '10 minit']).s.globals.EsPeringatan, '10');
});

test('settings: WiFi senyap adds the connected WiFi and removes names', () => {
  const add = settings({ WIFII: WIFI_HOME, EsSenyapWifi: 'Pejabat' }, ['WiFi', 'Tambah']);
  assert.deepEqual(add.sub, ['Tambah: Rumah Kita', 'Buang: Pejabat']);
  assert.equal(add.s.globals.EsSenyapWifi, 'Pejabat,Rumah Kita');
  const rm = settings({ WIFII: WIFI_HOME, EsSenyapWifi: 'Pejabat,Rumah Kita' }, ['WiFi', 'Buang: Pejabat']);
  assert.deepEqual(rm.sub, ['Buang: Pejabat', 'Buang: Rumah Kita', 'Buang semua'], 'already listed: no Tambah');
  assert.equal(rm.s.globals.EsSenyapWifi, 'Rumah Kita');
  assert.equal(settings({ EsSenyapWifi: 'A,B' }, ['WiFi', 'Buang semua']).s.globals.EsSenyapWifi, '');
  // the same format still mutes the azan in run.js
  const r = tasker({ now: '2026-12-07T13:07:00', files: HAVE_2026,
    globals: { ...BASE, EsSenyapWifi: add.s.globals.EsSenyapWifi, WIFII: WIFI_HOME } }).run('run');
  assert.ok(!taskNames(r).includes('eSolat Main Azan'));
});

test('settings: WiFi senyap offers nearby networks when not connected', () => {
  // each name once, strongest first; "Masjid" is already listed; ", " removed
  const add = settings({ WIFII: WIFI_SCAN, EsSenyapWifi: 'Masjid' }, ['WiFi', 'Tambah: OFFICE_STAFF']);
  assert.deepEqual(add.sub, ['Tambah: OFFICE_STAFF', 'Tambah: OFFICE_STAFF_6G', 'Tambah: OFFICE_GUEST',
    'Tambah: Kedai Kopi Wifi', 'Buang: Masjid']);
  assert.equal(add.s.globals.EsSenyapWifi, 'Masjid,OFFICE_STAFF');
  assert.match(add.s.locals.set_msg, /OFFICE_STAFF berdekatan/);
});

test('settings: WiFi with nothing to add or remove just explains', () => {
  for (const WIFII of ['>>> DISCONNECTED <<<', '>>> CONNECTION <<<\nWifi\n"<unknown ssid>"']) {
    const { s, sub } = settings({ WIFII }, ['WiFi']);
    assert.equal(sub, null);
    assert.equal(s.locals.set_show, '1');
    assert.match(s.locals.set_msg, /Tiada WiFi dikesan/);
  }
});

// The Tetapan task loops: menu -> pick -> (second list -> apply) -> menu.
// Without clearing between passes (the Tasker task does clear, this checks
// the scripts are right even if it didn't).
function settingsLoop(globals, picks) {
  const s = tasker({ now: '2026-12-07T09:00:00', globals: { ...BASE, ...globals } });
  const menus = [], subs = [];
  for (const [first, second] of picks) {
    s.run('settings_menu');
    const menu = s.locals.set_items.split('|');
    menus.push(menu);
    s.locals.ld_selected = menu.find((m) => m.startsWith(first));
    s.run('settings_pick');
    if (s.locals.set_done === '1') { subs.push(null); continue; }
    const sub = s.locals.sub_items.split('|');
    subs.push(sub);
    if (second === 'Batal') { delete s.locals.ld_selected; continue; }
    s.locals.ld_selected = sub.find((m) => m.startsWith(second));
    s.run('settings_apply');
  }
  s.run('settings_menu');
  menus.push(s.locals.set_items.split('|'));
  return { s, menus, subs };
}

test('settings: the menu shows the new value straight after a change', () => {
  const { s, menus } = settingsLoop({}, [['Azan', 'Mati'], ['Azan', 'Hidup'], ['Peringatan', '20']]);
  assert.deepEqual(menus.map((m) => m[0]), ['Azan: Hidup', 'Azan: Mati (notifikasi sahaja)', 'Azan: Hidup', 'Azan: Hidup']);
  assert.equal(menus[3][2], 'Peringatan: 20 minit sebelum');
  assert.equal(s.locals.set_refresh, '1', 'a new reminder time refreshes the main task');
});

test('settings: after Batal, the next second list is the one picked (not the last one)', () => {
  const g = { WIFII: WIFI_SCAN, EsPeringatan: '10' };
  const a = settingsLoop(g, [['WiFi', 'Batal'], ['Peringatan', 'Batal']]);
  assert.match(a.subs[0][0], /^Tambah: /);
  assert.equal(a.subs[1][0], 'Mati');
  assert.equal(a.s.locals.set_kind, 'remind');
  const b = settingsLoop(g, [['Peringatan', 'Batal'], ['WiFi', 'Tambah: OFFICE_STAFF']]);
  assert.match(b.subs[1][0], /^Tambah: /);
  assert.equal(b.s.globals.EsSenyapWifi, 'OFFICE_STAFF');
  assert.equal(b.s.globals.EsPeringatan, '10', 'Peringatan untouched');
});

test('settings: Zon is a state list then a zone list, both in Tetapan', () => {
  const { s, subs } = settings({}, ['Zon', 'Wilayah', 'WLY01']);
  assert.equal(subs.length, 2);
  assert.equal(subs[0].length, 14);
  assert.ok(subs[0].includes('Selangor ✓'), 'current state ticked');
  assert.deepEqual(subs[1], ['WLY01 - Kuala Lumpur, Putrajaya', 'WLY02 - Labuan']);
  assert.equal(s.globals.EsZone, 'WLY01');
  assert.equal(s.globals.EsZoneName, 'Kuala Lumpur, Putrajaya');
  assert.equal(s.locals.set_refresh, '1', 'the main task loads the new zone');
  assert.equal(s.locals.set_close, '0', 'back to the menu');
  assert.equal(s.locals.set_more, '0');
  assert.deepEqual(s.tasks, []);
  s.run('settings_menu');
  assert.ok(s.locals.set_items.includes('Zon: WLY01 - Kuala Lumpur, Putrajaya'));
});

test('settings: Zon ticks the current zone and the state list sets set_more', () => {
  const a = settings({}, ['Zon']);
  assert.equal(a.s.locals.set_kind, 'state');
  const b = settings({}, ['Zon', 'Selangor']);
  assert.ok(b.subs[1].includes('SGR01 - Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam ✓'));
  const same = settings({}, ['Zon', 'Selangor', 'SGR01']);
  assert.equal(same.s.globals.EsZone, 'SGR01');
  assert.equal(same.s.locals.set_refresh, '0', 'same zone: nothing to reload');
});

test('settings: Muat Semula and Kemas Kini run inside Tetapan and come back to the menu', () => {
  for (const [pick, kind] of [['Muat Semula', 'refresh'], ['Kemas Kini', 'update']]) {
    const { s, sub } = settings({}, [pick]);
    assert.equal(sub, null, pick);
    assert.deepEqual(s.tasks, [], pick);
    assert.equal(s.locals.set_kind, kind, pick);
    assert.equal(s.locals.set_close, '0', pick);
  }
});

test('refresh: saves a valid download and reports it; a failed one keeps the saved data', () => {
  const ok = tasker({ now: '2026-12-07T09:00:00', globals: { ...BASE, EsForce: '1' },
    files: { 'eSolat/muat_turun.json': FIXTURE } }).run('refresh');
  assert.equal(ok.locals.res_title, 'Muat Semula berjaya');
  assert.equal(ok.locals.res_items.split('|')[1],
    'Zon SGR01 - Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam');
  assert.equal(ok.files['eSolat/SGR01_2026.json'] !== undefined, true, 'saved');
  assert.ok(!ok.globals.EsForce);
  const kept = tasker({ now: '2026-12-07T09:00:00', globals: BASE, files: HAVE_2026 }).run('refresh');
  assert.equal(kept.locals.res_title, 'Muat Semula gagal');
  assert.match(kept.locals.res_items, /Data sedia ada masih digunakan/);
  const none = tasker({ now: '2027-01-01T09:00:00', globals: BASE, files: HAVE_2026 }).run('refresh');
  assert.match(none.locals.res_items, /^Data waktu solat 2027 tidak dapat dimuat turun\|/);
});

test('run: EsRalat is 1 after a failed load and cleared once the timetable is back', () => {
  const bad = tasker({ now: '2027-01-01T00:01:00', globals: BASE, locals: { need_dl: '1' }, files: HAVE_2026 }).run('run');
  assert.equal(bad.globals.EsRalat, '1');
  const ok = tasker({ now: '2026-12-07T09:00:00', globals: { ...BASE, EsRalat: '1' }, files: HAVE_2026 }).run('run');
  assert.ok(!ok.globals.EsRalat, 'Muat Semula button hidden');
});

test('build: timetable buttons are Tetapan, plus Muat Semula only while EsRalat is 1', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const start = xml.indexOf('<nme>eSolat Jadual</nme>');
  const jadual = xml.slice(start, xml.indexOf('</Task>', start));
  const notes = jadual.split('<Action ').slice(1).filter((a) => a.includes('PrayerTimeTable'));
  assert.equal(notes.length, 2);
  const [err, ok] = notes;
  for (const n of notes) {
    assert.match(n, /<config_notification_action_button1>esolatSettings<\/config_notification_action_button1>/);
    assert.match(n, /<config_notification_action_label1>Tetapan<\/config_notification_action_label1>/);
    assert.match(n, /<Button1UnlockScreen>true<\/Button1UnlockScreen>/);
    assert.match(n, /<config_notification_action_button3>&lt;null&gt;<\/config_notification_action_button3>/);
    assert.match(n, /<lhs>%EsRalat<\/lhs>/);
  }
  assert.match(err, /<config_notification_action_button2>esolatRefresh<\/config_notification_action_button2>/);
  assert.match(err, /<config_notification_action_label2>Muat Semula<\/config_notification_action_label2>/);
  assert.match(ok, /<config_notification_action_button2>&lt;null&gt;<\/config_notification_action_button2>/);
  assert.doesNotMatch(xml, /esolatZone|esolatUpdate|Tukar Zon/);
});

test('build: Tetapan goes back to its first action (the main menu) after a change', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const start = xml.indexOf('<nme>eSolat Tetapan</nme><pri>');     // the task, not the profile
  const task = xml.slice(start, xml.indexOf('</Task>', start));
  const acts = task.split('<Action ').slice(1);
  assert.match(acts[0], /<code>549<\/code><label>Kosongkan<\/label><Str sr="arg0" ve="3">%set_items<\/Str>/);
  const last = acts[acts.length - 1];
  assert.match(last, /<code>135<\/code><label>Menu semula<\/label><Int sr="arg0" val="0"\/><Int sr="arg1" val="1"\/>/);
  assert.ok(!last.includes('<ConditionList'), 'the final Goto always runs');
  assert.match(task, /<label>Kembali ke menu<\/label>/);
});

test('build: timetable notification has the countdown and tap-for-settings', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  const start = xml.indexOf('<nme>eSolat Jadual</nme>');
  const jadual = xml.slice(start, xml.indexOf('</Task>', start));
  assert.match(jadual, /<UseChronometer>true<\/UseChronometer>/);
  assert.match(jadual, /<ChronometerCountDown>true<\/ChronometerCountDown>/);
  assert.match(jadual, /<Time>%EsNextMs<\/Time>/);
  assert.match(jadual, /<config_notification_title>%EsTitle<\/config_notification_title>/);
  assert.match(jadual, /<TitleExpanded>WAKTU SOLAT<\/TitleExpanded>/);
  assert.match(jadual, /<config_notification_action>esolatSettings<\/config_notification_action>/);
  assert.match(xml, /<nme>eSolat Tetapan<\/nme>/);
});

// ------------------------------------------- Dhuha, Jumaat, puasa sunat, bunyi azan
// ISO time of a prayer on a fixture day ("25-Mei-2026"), plus some minutes.
function at(date, key, plus = 0) {
  const e = JSON.parse(FIXTURE).prayerTime.find((p) => p.date === date);
  const [d, , y] = date.split('-');
  const mon = { Jan: 0, Feb: 1, Mac: 2, Apr: 3, Mei: 4, Jun: 5, Jul: 6, Ogo: 7, Sep: 8, Okt: 9, Nov: 10, Dis: 11 }[date.split('-')[1].slice(0, 3)];
  const [h, m] = e[key].split(':').map(Number);
  const t = new Date(Number(y), mon, Number(d), h, m + plus);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}:00`;
}
const runAt = (now, globals = {}, files = {}) =>
  tasker({ now, globals: { ...BASE, ...globals }, files: { ...HAVE_2026, ...files } }).run('run');

test('run: Dhuha gives a quiet notification (no azan), then next is Zohor', () => {
  const s = runAt(at('07-Dis-2026', 'dhuha'));
  assert.deepEqual(taskNames(s), ['eSolat Peringatan', 'eSolat Jadual']);
  assert.equal(s.globals.EsRemindTitle, 'Waktu Dhuha - 7:29 AM');
  assert.match(s.globals.EsRemindText, /sebelum Zohor \(1:07 PM\)/);
  assert.equal(s.globals.EsNextName, 'Zohor');
  const off = runAt(at('07-Dis-2026', 'dhuha'), { EsDhuha: 'off' });
  assert.deepEqual(taskNames(off), ['eSolat Jadual']);
});

test('run: Friday morning at Syuruk -> Jumaat reminder with the Zohor time; not twice; off', () => {
  const s = runAt(at('04-Dis-2026', 'syuruk'));
  assert.deepEqual(taskNames(s), ['eSolat Info', 'eSolat Jadual']);
  assert.equal(s.globals.EsInfoTitle, 'Hari Jumaat');
  assert.match(s.globals.EsInfoText, /al-Kahfi.*Solat Jumaat: <b>1:0\d PM<\/b>/);
  const again = runAt(at('04-Dis-2026', 'syuruk', 1), { EsLastInfo: s.globals.EsLastInfo });
  assert.deepEqual(taskNames(again), ['eSolat Jadual']);
  assert.deepEqual(taskNames(runAt(at('04-Dis-2026', 'syuruk'), { EsJumaat: 'off' })), ['eSolat Jadual']);
  assert.deepEqual(taskNames(runAt(at('03-Dis-2026', 'syuruk'))), ['eSolat Jadual'], 'Thursday: nothing');
});

test('run: at Isyak, tomorrow\'s sunnah fast, alongside the azan; each once', () => {
  // 4 Jan 2026 (Sunday): tomorrow is Monday 15 Rejab
  const s = runAt(at('04-Jan-2026', 'isha'));
  assert.deepEqual(taskNames(s), ['eSolat Notifikasi Azan', 'eSolat Main Azan', 'eSolat Info', 'eSolat Jadual']);
  assert.equal(s.globals.EsInfoTitle, 'Esok: Puasa sunat Ayyamul Bidh & hari Isnin');
  assert.match(s.globals.EsInfoText, /Isnin, 5 Januari 2026.*15 Rejab 1447.*<b>Ayyamul Bidh<\/b> dan <b>hari Isnin<\/b>.*Imsak 5:5\d AM, Subuh 6:0\d AM/);
  // A run a minute later repeats neither the azan nor the fast reminder.
  const again = runAt(at('04-Jan-2026', 'isha', 1), { EsLastAlert: s.globals.EsLastAlert, EsLastInfo: s.globals.EsLastInfo });
  assert.deepEqual(taskNames(again), ['eSolat Jadual']);
  // Modes
  assert.equal(runAt(at('04-Jan-2026', 'isha'), { EsPuasa: 'isnin' }).globals.EsInfoTitle, 'Esok: Puasa sunat hari Isnin');
  assert.equal(runAt(at('04-Jan-2026', 'isha'), { EsPuasa: 'khas' }).globals.EsInfoTitle, 'Esok: Puasa sunat Ayyamul Bidh');
  assert.ok(!taskNames(runAt(at('04-Jan-2026', 'isha'), { EsPuasa: 'off' })).includes('eSolat Info'));
});

test('run: special fasts (Arafah, Asyura, Syawal); none in Ramadan, on Hari Raya or Tasyrik', () => {
  const title = (date) => { const s = runAt(at(date, 'isha')); return taskNames(s).includes('eSolat Info') ? s.globals.EsInfoTitle : null; };
  assert.equal(title('25-Mei-2026'), 'Esok: Puasa sunat Hari Arafah');            // 9 Zulhijjah
  assert.equal(title('25-Jun-2026'), 'Esok: Puasa sunat Asyura');                 // 10 Muharram
  assert.equal(title('21-Mac-2026'), 'Esok: Puasa sunat enam hari bulan Syawal'); // 2 Syawal
  assert.equal(title('26-Mei-2026'), null);                                      // 10 Zulhijjah, Aidiladha
  assert.equal(title('29-Mei-2026'), null);                                      // 13 Zulhijjah, Tasyrik
  assert.equal(title('20-Mac-2026'), null);                                      // 1 Syawal
  assert.equal(title('22-Feb-2026'), null, 'Monday in Ramadan');
});

test('run: the timetable tags a fast day ("Puasa sunat"), and after Isyak, tomorrow', () => {
  const hijriLine = (s) => s.globals.EsJadualHtml.split('<br>\n')[4];
  assert.equal(hijriLine(runAt('2026-12-08T09:00:00')), '28 Jamadilakhir 1448');               // Tuesday
  assert.match(hijriLine(runAt('2026-12-09T21:00:00')), /· Puasa sunat$/);                    // Wednesday night: Thursday
  assert.equal(hijriLine(runAt('2026-12-07T09:00:00', { EsPuasa: 'khas' })), '27 Jamadilakhir 1448');
});

// The sounds in audio/azan (the build lists them in AZAN_LIST).
// The first (by name) is the default.
const HEJAZ = 'alafasy-hejaz-2010.mp3', HEJAZ_SUBUH = 'alafasy-hejaz-2010_subuh.mp3';
const LAMI = 'alafasy-lami-2005.mp3', LAMI_SUBUH = 'alafasy-lami-2005_subuh.mp3';

test('run: plays the chosen azan once it is downloaded; says so if not', () => {
  const g = { ...BASE, EsBunyiAzan: LAMI, EsBunyiSubuh: LAMI_SUBUH, EsBunyiAzanOk: LAMI, EsBunyiSubuhOk: LAMI_SUBUH };
  const run = (key, more) => tasker({ now: at('07-Dis-2026', key), globals: { ...g, ...more }, files: HAVE_2026 }).run('run');
  const play = (key, more) => (run(key, more).tasks.find((t) => t[0] === 'eSolat Main Azan') || [])[1];
  assert.equal(play('dhuhr'), 'eSolat/azan/' + LAMI);
  assert.equal(play('fajr'), 'eSolat/azan/' + LAMI_SUBUH);
  assert.equal(run('fajr').globals.EsAzanPlay, 'eSolat/azan/' + LAMI_SUBUH, 'also left in EsAzanPlay');
  // Not downloaded yet (another file, or none, recorded): the notification, no azan, and why.
  assert.equal(play('dhuhr', { EsBunyiAzanOk: HEJAZ }), undefined);
  assert.match(run('fajr', { EsBunyiSubuhOk: '' }).globals.EsAlertText, /Azan tidak dimainkan: fail azan belum dimuat turun/);
});

test('prepare: the azan sounds are set to file names from the list; empty or unknown -> the first', () => {
  const s = tasker({ now: '2026-12-07T08:00:00', globals: { ...BASE, EsBunyiAzan: 'eSolat/azan/' + LAMI,
    EsBunyiSubuh: 'eSolat/azan/Makkah.mp3' } }).run('prepare');
  assert.equal(s.globals.EsBunyiAzan, LAMI);
  assert.equal(s.globals.EsBunyiSubuh, HEJAZ_SUBUH);
  assert.equal(tasker({ now: '2026-12-07T08:00:00', globals: BASE }).run('prepare').globals.EsBunyiAzan, HEJAZ);
  // dl_azan / dl_subuh: download the ones not recorded as downloaded
  assert.equal(s.locals.dl_azan, '1');
  assert.equal(s.locals.dl_subuh, '0');
  const none = tasker({ now: '2026-12-07T08:00:00', globals: { EsZone: 'SGR01' } }).run('prepare').locals;
  assert.deepEqual([none.dl_azan, none.dl_subuh], ['1', '1'], 'new install');
});

test('Main Azan run by hand (no %par1): plays the chosen azan, or nothing', () => {
  const hand = tasker({ now: '2026-12-07T13:07:00', globals: { ...BASE, EsAzanVol: '11', VOLM: '6' } }).run('azan_vol');
  assert.equal(hand.locals.play, 'eSolat/azan/alafasy-hejaz-2010.mp3');
  assert.equal(hand.locals.vol_set, '11');
  const raw = tasker({ now: '2026-12-07T13:07:00', globals: BASE, locals: { par1: '%par1' } }).run('azan_vol');
  assert.equal(raw.locals.play, 'eSolat/azan/alafasy-hejaz-2010.mp3', 'unexpanded %par1');
  const sent = tasker({ now: '2026-12-07T06:00:00', globals: { ...BASE, EsAzanPlay: 'eSolat/azan/alafasy-hejaz-2010_subuh.mp3' } }).run('azan_vol');
  assert.equal(sent.locals.play, 'eSolat/azan/alafasy-hejaz-2010_subuh.mp3', 'no par1: the file run.js left in EsAzanPlay');
  assert.equal(sent.globals.EsAzanPlay, '', 'used once');
  const notYet = tasker({ now: '2026-12-07T13:07:00', globals: { EsAzanVol: '11', VOLM: '6' } }).run('azan_vol');
  assert.equal(notYet.locals.play, undefined, 'not downloaded: nothing plays');
  assert.equal(notYet.locals.vol_set, undefined, 'and the volume is left alone');
});

test('azan volume: set before playing, put back by Henti Azan or the next run', () => {
  const P1 = { par1: 'eSolat/azan/alafasy-hejaz-2010.mp3' };
  const s = tasker({ now: '2026-12-07T13:07:00', globals: { EsAzanVol: '11', VOLM: '6' }, locals: P1 }).run('azan_vol');
  assert.equal(s.locals.play, P1.par1);
  assert.equal(s.locals.vol_set, '11');
  assert.equal(s.globals.EsVolAsal, '6');
  s.run('azan_vol');                                    // a second azan keeps the phone's own level
  assert.equal(s.globals.EsVolAsal, '6');
  s.run('azan_restore');
  assert.equal(s.locals.vol_set, '6');
  assert.equal(s.globals.EsVolAsal, '');
  // On the phone JS may not see VOLM: the task's own %vol_asal is used.
  const loc = tasker({ now: '2026-12-07T13:07:00', globals: { EsAzanVol: '11' }, locals: { ...P1, vol_asal: '7' } }).run('azan_vol');
  assert.equal(loc.globals.EsVolAsal, '7');
  loc.run('azan_restore');
  assert.equal(loc.locals.vol_set, '7');
  // No setting read: the shell output (with its newline) is used; junk is not.
  const sh = tasker({ now: '2026-12-07T13:07:00', globals: { EsAzanVol: '11' }, locals: { ...P1, vol_asal: '%vol_asal', vol_sh: '4\n' } }).run('azan_vol');
  assert.equal(sh.globals.EsVolAsal, '4');
  const junk = tasker({ now: '2026-12-07T13:07:00', globals: { EsAzanVol: '11' }, locals: { ...P1, vol_sh: 'null' } }).run('azan_vol');
  assert.equal(junk.globals.EsVolAsal ?? '', '');
  const none = tasker({ now: '2026-12-07T13:07:00', globals: { VOLM: '6' }, locals: P1 }).run('azan_vol');
  assert.equal(none.locals.vol_set, undefined, 'Ikut telefon: volume untouched');
  // Not stopped by hand: the main task puts it back once 15 minutes have passed.
  const ms = String(new Date(2026, 11, 7, 13, 7).getTime());
  assert.equal(runAt('2026-12-07T13:15:00', { EsVolAsal: '6', EsVolMs: ms }).locals.vol_set, undefined);
  assert.equal(runAt('2026-12-07T13:30:00', { EsVolAsal: '6', EsVolMs: ms }).locals.vol_set, '6');
});

const settingsF = (globals, steps, files = {}) => {
  const s = tasker({ now: '2026-12-07T09:00:00', globals: { ...BASE, ...globals }, files });
  s.run('settings_menu');
  const menu = s.locals.set_items.split('|');
  s.locals.ld_selected = menu.find((m) => m.startsWith(steps[0]));
  s.run('settings_pick');
  const subs = [];
  for (let i = 1; s.locals.set_done !== '1' && i < steps.length; i++) {
    const sub = s.locals.sub_items.split('|');
    subs.push(sub);
    s.locals.ld_selected = sub.find((m) => m.startsWith(steps[i]));
    s.run('settings_apply');
    if (s.locals.set_more !== '1') break;
  }
  return { s, menu, subs };
};

test('settings: Bunyi azan -> Azan -> a sound from audio/azan, then the task downloads it', () => {
  const { s, subs } = settingsF({}, ['Bunyi azan', 'Azan:', 'Alafasy Lami 2005']);
  assert.deepEqual(subs[0], ['Azan: Alafasy Hejaz 2010', 'Azan Subuh: Alafasy Hejaz 2010', 'Kelantangan: Ikut telefon']);
  assert.deepEqual(subs[1], ['Alafasy Hejaz 2010 ✓', 'Alafasy Lami 2005']);
  assert.equal(s.globals.EsBunyiAzan, LAMI);
  assert.equal(s.locals.set_kind, 'sound_dl');
  assert.equal(s.locals.dl_file, LAMI);
  assert.equal(s.locals.dl_need, '1');
  assert.equal(s.locals.dl_key, 'EsBunyiAzanOk');
  assert.equal(s.locals.set_msg, 'Bunyi azan: Alafasy Lami 2005');
  const menu = settingsF({ EsBunyiAzan: LAMI }, ['Azan']).menu;
  assert.equal(menu[1], 'Bunyi azan: Alafasy Lami 2005 / Subuh: Alafasy Hejaz 2010');
  const sub = settingsF({ EsBunyiSubuh: LAMI_SUBUH }, ['Bunyi azan', 'Azan Subuh', 'Alafasy Hejaz']);
  assert.deepEqual(sub.subs[1], ['Alafasy Hejaz 2010', 'Alafasy Lami 2005 ✓']);
  assert.equal(sub.s.globals.EsBunyiSubuh, HEJAZ_SUBUH);
  assert.equal(sub.s.locals.dl_file, HEJAZ_SUBUH);
  assert.equal(sub.s.locals.dl_need, '0', 'already downloaded');
});

test('sound_dl: records a good download, result in a list dialog; nothing to say if already here', () => {
  const run = (locals) => tasker({ now: '2026-12-07T09:00:00', locals: { dl_file: LAMI, dl_name: 'Alafasy Lami 2005',
    dl_key: 'EsBunyiAzanOk', set_show: '1', ...locals } }).run('sound_dl');
  const ok = run({ dl_need: '1', dl_ok: '1' });
  assert.equal(ok.locals.res_title, 'Bunyi azan dimuat turun');
  assert.equal(ok.locals.set_show, '0');
  assert.equal(ok.globals.EsBunyiAzanOk, LAMI);
  const bad = run({ dl_need: '1', dl_ok: '' });
  assert.equal(bad.locals.res_title, 'Muat turun gagal');
  assert.equal(bad.globals.EsBunyiAzanOk, undefined);
  const here = run({ dl_need: '0' }).locals;
  assert.equal(here.res_title, undefined);
  assert.equal(here.set_show, '1', 'the usual "Bunyi azan: ..." message');
});

test('settings: volume list', () => {
  const v = settingsF({}, ['Bunyi azan', 'Kelantangan', 'Kuat']);
  assert.deepEqual(v.subs[1], ['Ikut telefon ✓', 'Perlahan', 'Sederhana', 'Kuat', 'Maksimum']);
  assert.equal(v.s.globals.EsAzanVol, '11');
});

test('settings: Dhuha, Puasa sunat and Jumaat lists', () => {
  const d = settingsF({}, ['Dhuha', 'Mati']);
  assert.deepEqual(d.subs[0], ['Hidup ✓', 'Mati']);
  assert.equal(d.s.globals.EsDhuha, 'off');
  const p = settingsF({}, ['Puasa sunat', 'Hari khas']);
  assert.deepEqual(p.subs[0], ['Semua ✓', 'Isnin & Khamis sahaja', 'Hari khas sahaja', 'Mati']);
  assert.equal(p.s.globals.EsPuasa, 'khas');
  assert.equal(settingsF({ EsPuasa: 'khas' }, ['Azan']).menu[4], 'Puasa sunat: Hari khas sahaja');
  const j = settingsF({ EsJumaat: 'off' }, ['Jumaat', 'Hidup']);
  assert.deepEqual(j.subs[0], ['Hidup', 'Mati ✓']);
  assert.equal(j.s.globals.EsJumaat, 'on');
});

test('build: no Quick Settings tile; azan volume around Main Azan; Info notification task', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'dist/eSolat.prj.xml'), 'utf8');
  assert.doesNotMatch(xml, /<code>268157305<\/code>/, 'no AutoNotification tile action');
  const task = (name) => xml.split('<Task sr=').slice(1).find((t) => t.includes(`<nme>${name}</nme>`));
  const play = task('eSolat Main Azan');
  assert.ok(play.indexOf('Kelantangan azan') < play.indexOf('Main azan'));
  assert.doesNotMatch(play, /%par1/, 'Music Play uses %play, never a bare %par1');
  assert.match(task('eSolat Henti Azan'), /Kelantangan asal/);
  assert.match(task('eSolat Info'), /eSolatInfo/);
  // The chosen sounds: downloaded from GitHub's audio/azan into eSolat/azan when missing.
  const main = task('eSolat');
  assert.match(main, /audio\/azan\/%EsBunyiAzan/);
  assert.match(main, /audio\/azan\/%EsBunyiSubuh/);
  assert.ok(main.indexOf('%EsBunyiSubuhOk') < main.indexOf('Kira waktu solat'));
  assert.doesNotMatch(main, /<code>342<\/code>/, 'no Test File (a failed test clears its variable)');
  const set = task('eSolat Tetapan');
  assert.ok(set.indexOf('Muat turun bunyi azan') < set.indexOf('Keputusan muat turun'));
  assert.ok(set.indexOf('Keputusan muat turun') < set.indexOf('Dialog keputusan'));
});
