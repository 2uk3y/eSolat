(function () {
var ES_BUILD = '2026-12-17 14:12';
var AZAN_LIST = [["Alafasy Hejaz 2010", "alafasy-hejaz-2010.mp3", "alafasy-hejaz-2010_subuh.mp3"], ["Alafasy Lami 2005", "alafasy-lami-2005.mp3", "alafasy-lami-2005_subuh.mp3"]];
// ===== common.js =====
// ---------------------------------------------------------------------------
// eSolat - shared helpers. build.py prepends this file to every JavaScriptlet
// that needs it, and wraps the whole thing in an IIFE so nothing leaks out as a
// Tasker local variable by accident.
//
// RULE: never use the percent character in any .js file. Tasker treats it as a
// variable marker. build.py refuses to build if one is found.
// ---------------------------------------------------------------------------

var ES_DIR = 'eSolat';
var ES_TMP = ES_DIR + '/muat_turun.json';
var ES_NEXT_TMP = ES_DIR + '/muat_turun_tahun_depan.json';
var PCT = String.fromCharCode(37);

// API dates look like "01-Jan-2026" with Malay month names, not all of them
// three letters long (August is "Ogos"), so matching uses the first three.
var API_MONTHS = {
  Jan: 1, Feb: 2, Mac: 3, Apr: 4, Mei: 5, Jun: 6,
  Jul: 7, Ogo: 8, Sep: 9, Okt: 10, Nov: 11, Dis: 12,
  // English fallbacks, in case the API language ever changes
  Mar: 3, May: 5, Aug: 8, Oct: 10, Dec: 12
};

var MONTHS_MS = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai',
  'Ogos', 'September', 'Oktober', 'November', 'Disember'];
var DAYS_MS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
var HIJRI_MONTHS = ['Muharram', 'Safar', "Rabi'ulawal", "Rabi'ulakhir", 'Jamadilawal',
  'Jamadilakhir', 'Rejab', "Sya'ban", 'Ramadan', 'Syawal', 'Zulkaedah', 'Zulhijjah'];

// Read a Tasker variable. Returns '' when unset (Tasker may hand back the raw
// raw variable name for unset variables, so treat that as empty too).
function clean(v) {
  if (v === undefined || v === null) return '';
  v = String(v);
  return v.charAt(0) === PCT ? '' : v;
}
function g(name) { try { return clean(global(name)); } catch (e) { return ''; } }
function l(name) { try { return clean(local(name)); } catch (e) { return ''; } }

// Set a Tasker local variable. Use this, never setLocal() directly.
// Tasker hands a task's existing locals to a JavaScriptlet as JS variables and
// copies them back when it ends, which puts the OLD value back over setLocal()
// for a local that already existed. Seen on the phone 2026-12-08: the Tetapan
// menu, which loops, kept showing old values and the previous second list.
// So the JS copy is set too.
var JS_GLOBAL = (function () { return this; })();
function putLocal(name, value) {
  value = String(value);
  setLocal(name, value);
  try { if (JS_GLOBAL && name in JS_GLOBAL) JS_GLOBAL[name] = value; } catch (e) { /* no JS copy */ }
}

function esNow() {
  // __ES_NOW__ only exists in the Node test harness.
  return (typeof __ES_NOW__ !== 'undefined') ? new Date(__ES_NOW__) : new Date();
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function dataPath(zone, year) { return ES_DIR + '/' + zone + '_' + year + '.json'; }

// "01-Jan-2026" -> "2026-01-01", or null if unrecognised
function apiDateKey(s) {
  var p = String(s || '').split('-');
  if (p.length !== 3) return null;
  var m = API_MONTHS[p[1].slice(0, 3)];
  var d = parseInt(p[0], 10);
  if (!m || !d || !/^\d{4}$/.test(p[2])) return null;
  return p[2] + '-' + pad2(m) + '-' + pad2(d);
}

function readJson(path) {
  try {
    var t = readFile(path);
    return t ? JSON.parse(t) : null;
  } catch (e) {
    return null;
  }
}

// Check a yearly API response and index it by "YYYY-MM-DD".
// Returns the index, or null if the data is not a full year for this zone.
function indexYear(data, zone, year) {
  if (!data || data.status !== 'OK!' || data.zone !== zone) return null;
  if (!Array.isArray(data.prayerTime)) return null;
  var days = {};
  var count = 0;
  var prefix = String(year) + '-';
  for (var i = 0; i < data.prayerTime.length; i++) {
    var e = data.prayerTime[i];
    var key = e && apiDateKey(e.date);
    if (!key || key.indexOf(prefix) !== 0) continue;
    if (!e.fajr || !e.dhuhr || !e.asr || !e.maghrib || !e.isha) continue;
    if (!days[key]) count++;
    days[key] = e;
  }
  return count >= 365 ? days : null;
}

// "13:19:00" -> minutes since midnight
function minutesOf(t) {
  var p = String(t).split(':');
  return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
}
// "13:19:00" -> "1:19"
function fmtShort(t) {
  var p = String(t).split(':');
  var h = parseInt(p[0], 10);
  var h12 = h === 0 ? 12 : (h > 12 ? h - 12 : h);
  return h12 + ':' + p[1];
}
// "13:19:00" -> "1:19 PM"
function fmt12(t) {
  return fmtShort(t) + (parseInt(String(t).split(':')[0], 10) < 12 ? ' AM' : ' PM');
}
// "1448-07-21" -> "21 Rejab 1448"
function fmtHijri(h) {
  var p = String(h || '').split('-');
  if (p.length !== 3) return '';
  return parseInt(p[2], 10) + ' ' + (HIJRI_MONTHS[parseInt(p[1], 10) - 1] || p[1]) + ' ' + p[0];
}
// Date -> "Isnin, 7 Disember 2026"
function fmtMiladi(d) {
  return DAYS_MS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS_MS[d.getMonth()] + ' ' + d.getFullYear();
}
// "291&#176; 7&#8242; 23&#8243;" -> "291° 7′ 23″"
function decodeEntities(s) {
  return String(s || '').replace(/&#(\d+);/g, function (m, c) { return String.fromCharCode(parseInt(c, 10)); });
}

// ---- WiFi senyap -------------------------------------------------------------
// WiFi names in the global EsSenyapWifi, comma-separated.
function quietList() {
  return g('EsSenyapWifi').split(',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s; });
}

// The WiFi names the phone can see, from Tasker's WIFII: the connected network
// when there is one, otherwise the networks from the latest scan (nearby, not
// connected). A connected name is on its own line in quotes. A scan (checked
// on the user's phone, 2026-12-08) lists each access point as
//   PCN_WIFI_STAFF          <- name, no quotes
//   Mac: 2c:e3:8e:2e:bb:27
//   Cap: [...]
//   Sig: 6                  <- signal strength, higher is stronger
// so a name is a quoted line, or any line just above a "Mac:" line. One name
// often has several access points; each name is listed once, strongest first.
// "<unknown ssid>" (Android hiding the name: no location permission) is
// skipped, and | and , are removed because they separate list items.
function wifiNames() {
  var lines = g('WIFII').split('\n'), best = {}, order = [];
  for (var i = 0; i < lines.length; i++) {
    var t = lines[i].trim();
    var quoted = t.length > 2 && t.charAt(0) === '"' && t.charAt(t.length - 1) === '"';
    var aboveMac = i + 1 < lines.length && /^Mac:/i.test(lines[i + 1].trim());
    if (!quoted && !aboveMac) continue;
    if (quoted) t = t.slice(1, -1);
    t = t.replace(/[|,]/g, '').trim();
    if (!t || /^Mac:/i.test(t) || /unknown ssid/i.test(t)) continue;
    var sig = -1;
    for (var j = i + 1; j < lines.length && j < i + 6 && lines[j].trim(); j++) {
      var m = /^Sig:\s*(-?\d+)/i.exec(lines[j].trim());
      if (m) { sig = parseInt(m[1], 10); break; }
    }
    if (!(t in best)) { best[t] = sig; order.push(t); } else if (sig > best[t]) best[t] = sig;
  }
  // Strongest first; Array.sort may not be stable, so ties keep WIFII order.
  return order.map(function (n, k) { return { n: n, k: k }; })
    .sort(function (a, b) { return (best[b.n] - best[a.n]) || (a.k - b.k); })
    .map(function (e) { return e.n; });
}

// The first name in EsSenyapWifi that is connected or nearby, or ''.
// Names must match exactly ("Pejabat" does not match "Pejabat_Tetamu").
function quietWifiNear() {
  var seen = wifiNames(), list = quietList();
  for (var i = 0; i < list.length; i++) {
    if (seen.indexOf(list[i]) >= 0) return list[i];
  }
  return '';
}

// ---- Result dialog (Kemas Kini, Muat Semula) --------------------------------
// The task shows res_items as a list under the title res_title; any choice or
// the button goes back (to the Tetapan menu, or closes from a notification).
function showResult(title, lines) {
  putLocal('res_title', title);
  putLocal('res_items', lines.map(function (t) { return String(t).replace(/[|]/g, '/'); }).join('|'));
}

// ---- Settings shared by the main task and the Tetapan menu ----------------
var REMIND_DEFAULT = 10;   // the global EsPeringatan when it isn't a number
var REMIND_MIN = 5, REMIND_MAX = 60;

// Minutes of warning before each prayer (the global EsPeringatan), or 0 for none.
function remindMinutes() {
  var v = g('EsPeringatan').toLowerCase();
  if (v === 'off' || v === '0') return 0;
  var n = parseInt(v, 10);
  if (!(n > 0)) n = REMIND_DEFAULT;
  return Math.max(REMIND_MIN, Math.min(REMIND_MAX, n));
}

// On/off settings (EsDhuha, EsJumaat): on unless set to off.
function settingOn(name) { return g(name).toLowerCase() !== 'off'; }

// ---- Puasa sunat (EsPuasa) -----------------------------------------------------
// all = every sunnah fast; isnin = Monday and Thursday only; khas = the special
// days only (Ayyamul Bidh, Arafah, Tasua, Asyura, Syawal); off = none.
var PUASA_MODES = [['all', 'Semua'], ['isnin', 'Isnin & Khamis sahaja'],
  ['khas', 'Hari khas sahaja'], ['off', 'Mati']];
function puasaMode() {
  var v = g('EsPuasa').toLowerCase();
  for (var i = 0; i < PUASA_MODES.length; i++) if (PUASA_MODES[i][0] === v) return v;
  return 'all';
}
function puasaLabel(mode) {
  for (var i = 0; i < PUASA_MODES.length; i++) if (PUASA_MODES[i][0] === mode) return PUASA_MODES[i][1];
  return '';
}

// ---- Bunyi azan (EsBunyiAzan, EsBunyiSubuh, EsAzanVol) -----------------------
// The sounds are the project's audio/azan folder on GitHub; the build puts the
// list in AZAN_LIST as [name, file, Subuh file] ('' when a sound has no such
// version). EsBunyiAzan / EsBunyiSubuh hold the file name; the first sound in
// the list is the default. The phone keeps the file in eSolat/azan. Once a
// download of it has worked (HTTP 200, no error), its name goes in
// EsBunyiAzanOk / EsBunyiSubuhOk; until then it is downloaded again (by the
// main task, and by Tetapan right after the choice).
var AZAN_DIR = ES_DIR + '/azan';
function azanList() { return typeof AZAN_LIST === 'undefined' ? [] : AZAN_LIST; }
// The sounds that have a version for this kind of prayer: [[name, file], ...].
function azanChoices(fajr) {
  return azanList().filter(function (a) { return a[fajr ? 2 : 1]; })
    .map(function (a) { return [a[0], a[fajr ? 2 : 1]]; });
}
// The chosen file name if it is one of the choices, else the default (the first).
function chosenSound(fajr) {
  var f = g(fajr ? 'EsBunyiSubuh' : 'EsBunyiAzan').split('/').pop();
  var list = azanChoices(fajr);
  if (list.some(function (c) { return c[1] === f; })) return f;
  return list.length ? list[0][1] : '';
}
function soundOkKey(fajr) { return fajr ? 'EsBunyiSubuhOk' : 'EsBunyiAzanOk'; }
// Is the chosen sound downloaded? (Its name is in EsBunyiAzanOk / EsBunyiSubuhOk.)
function soundHere(fajr) {
  var f = chosenSound(fajr);
  return !!f && g(soundOkKey(fajr)) === f;
}
// The file to play; '' if it isn't downloaded yet.
function azanSound(fajr) { return soundHere(fajr) ? AZAN_DIR + '/' + chosenSound(fajr) : ''; }
// The chosen sound's name, e.g. "Alafasy Hejaz 2010".
function soundName(fajr) {
  var f = chosenSound(fajr);
  var c = azanChoices(fajr).filter(function (x) { return x[1] === f; })[0];
  return c ? c[0] : '-';
}
// Azan volume: a media volume level (Android's usual 0 to 15 scale), or ''
// to leave the phone's volume alone.
var AZAN_VOLS = [['', 'Ikut telefon'], ['5', 'Perlahan'], ['8', 'Sederhana'], ['11', 'Kuat'], ['15', 'Maksimum']];
function azanVol() {
  var v = g('EsAzanVol');
  for (var i = 0; i < AZAN_VOLS.length; i++) if (AZAN_VOLS[i][0] === v) return v;
  return '';
}
function azanVolLabel(v) {
  for (var i = 0; i < AZAN_VOLS.length; i++) if (AZAN_VOLS[i][0] === v) return AZAN_VOLS[i][1];
  return AZAN_VOLS[0][1];
}
// Put back the media volume the azan changed (EsVolAsal), if it did. The
// volume itself is set by the task's Accessibility Volume action after the script,
// from the local vol_set: Tasker's JS mediaVol() fails on the phone with
// "add wait task".
function restoreVolume() {
  var v = parseInt(g('EsVolAsal'), 10);
  setGlobal('EsVolAsal', '');
  if (v >= 0) putLocal('vol_set', String(v));
}

// ===== zones.js =====
// ---------------------------------------------------------------------------
// eSolat - the JAKIM zone list. This is the ONLY place zones are defined: the
// zone picker and the main script both use it.
// Codes were checked against the e-Solat API (period=year) in December 2026.
// ---------------------------------------------------------------------------

var STATES = [
  ['JHR', 'Johor'],
  ['KDH', 'Kedah'],
  ['KTN', 'Kelantan'],
  ['MLK', 'Melaka'],
  ['NGS', 'Negeri Sembilan'],
  ['PHG', 'Pahang'],
  ['PLS', 'Perlis'],
  ['PNG', 'Pulau Pinang'],
  ['PRK', 'Perak'],
  ['SBH', 'Sabah'],
  ['SGR', 'Selangor'],
  ['SWK', 'Sarawak'],
  ['TRG', 'Terengganu'],
  ['WLY', 'Wilayah Persekutuan']
];

var ZONES = {
  JHR01: 'Pulau Aur dan Pulau Pemanggil',
  JHR02: 'Johor Bahru, Kota Tinggi, Mersing, Kulai',
  JHR03: 'Kluang, Pontian',
  JHR04: 'Batu Pahat, Muar, Segamat, Gemas Johor, Tangkak',
  KDH01: 'Kota Setar, Kubang Pasu, Pokok Sena (Daerah Kecil)',
  KDH02: 'Kuala Muda, Yan, Pendang',
  KDH03: 'Padang Terap, Sik',
  KDH04: 'Baling',
  KDH05: 'Bandar Baharu, Kulim',
  KDH06: 'Langkawi',
  KDH07: 'Puncak Gunung Jerai',
  KTN01: 'Bachok, Kota Bharu, Machang, Pasir Mas, Pasir Puteh, Tanah Merah, Tumpat, Kuala Krai, Mukim Chiku',
  KTN02: 'Gua Musang (Daerah Galas Dan Bertam), Jeli, Jajahan Kecil Lojing',
  MLK01: 'Seluruh Negeri Melaka',
  NGS01: 'Tampin, Jempol',
  NGS02: 'Jelebu, Kuala Pilah, Rembau',
  NGS03: 'Port Dickson, Seremban',
  PHG01: 'Pulau Tioman',
  PHG02: 'Kuantan, Pekan, Muadzam Shah',
  PHG03: 'Jerantut, Temerloh, Maran, Bera, Chenor, Jengka',
  PHG04: 'Bentong, Lipis, Raub',
  PHG05: 'Genting Sempah, Janda Baik, Bukit Tinggi',
  PHG06: 'Cameron Highlands, Genting Highlands, Bukit Fraser',
  PHG07: 'Zon Khas Daerah Rompin (Mukim Rompin, Mukim Endau, Mukim Pontian)',
  PLS01: 'Kangar, Padang Besar, Arau',
  PNG01: 'Seluruh Negeri Pulau Pinang',
  PRK01: 'Tapah, Slim River, Tanjung Malim',
  PRK02: 'Kuala Kangsar, Sg. Siput, Ipoh, Batu Gajah, Kampar',
  PRK03: 'Lenggong, Pengkalan Hulu, Grik',
  PRK04: 'Temengor, Belum',
  PRK05: 'Kg Gajah, Teluk Intan, Bagan Datuk, Seri Iskandar, Beruas, Parit, Lumut, Sitiawan, Pulau Pangkor',
  PRK06: 'Selama, Taiping, Bagan Serai, Parit Buntar',
  PRK07: 'Bukit Larut',
  SBH01: 'Bahagian Sandakan (Timur), Bukit Garam, Semawang, Temanggong, Tambisan, Bandar Sandakan, Sukau',
  SBH02: 'Beluran, Telupid, Pinangah, Terusan, Kuamut, Bahagian Sandakan (Barat)',
  SBH03: 'Lahad Datu, Silabukan, Kunak, Sahabat, Semporna, Tungku, Bahagian Tawau (Timur)',
  SBH04: 'Bandar Tawau, Balong, Merotai, Kalabakan, Bahagian Tawau (Barat)',
  SBH05: 'Kudat, Kota Marudu, Pitas, Pulau Banggi, Bahagian Kudat',
  SBH06: 'Gunung Kinabalu',
  SBH07: 'Kota Kinabalu, Ranau, Kota Belud, Tuaran, Penampang, Papar, Putatan, Bahagian Pantai Barat',
  SBH08: 'Pensiangan, Keningau, Tambunan, Nabawan, Bahagian Pendalaman (Atas)',
  SBH09: 'Beaufort, Kuala Penyu, Sipitang, Tenom, Long Pasia, Membakut, Weston, Bahagian Pendalaman (Bawah)',
  SGR01: 'Gombak, Petaling, Sepang, Hulu Langat, Hulu Selangor, Shah Alam',
  SGR02: 'Kuala Selangor, Sabak Bernam',
  SGR03: 'Klang, Kuala Langat',
  SWK01: 'Limbang, Lawas, Sundar, Trusan',
  SWK02: 'Miri, Niah, Bekenu, Sibuti, Marudi',
  SWK03: 'Pandan, Belaga, Suai, Tatau, Sebauh, Bintulu',
  SWK04: 'Sibu, Mukah, Dalat, Song, Igan, Oya, Balingian, Kanowit, Kapit',
  SWK05: 'Sarikei, Matu, Julau, Rajang, Daro, Bintangor, Belawai',
  SWK06: 'Lubok Antu, Sri Aman, Roban, Debak, Kabong, Lingga, Engkelili, Betong, Spaoh, Pusa, Saratok',
  SWK07: 'Serian, Simunjan, Samarahan, Sebuyau, Meludam',
  SWK08: 'Kuching, Bau, Lundu, Sematan',
  SWK09: 'Zon Khas (Kampung Patarikan)',
  TRG01: 'Kuala Terengganu, Marang, Kuala Nerus',
  TRG02: 'Besut, Setiu',
  TRG03: 'Hulu Terengganu',
  TRG04: 'Dungun, Kemaman',
  WLY01: 'Kuala Lumpur, Putrajaya',
  WLY02: 'Labuan'
};

// ===== housekeep.js =====
// ---------------------------------------------------------------------------
// eSolat - last step of the main task, after the notification is up to date.
//  1. Keeps next year's data if the December fetch brought a valid full year.
//  2. From 28 December, if next year's data still isn't here, says so once a
//     day (after 8 am), so 1 January without internet is no surprise.
//  3. Once a day, deletes data files that are no longer needed: other zones,
//     past years, and the old project's leftovers (data.json, controller.js,
//     <ZONE>.json).
// ---------------------------------------------------------------------------

var KEEP_PATTERN = /^[A-Z]{3}\d{2}_\d{4}\.json$/;     // our own <ZONE>_<YEAR>.json
var OLD_PATTERN = /^([A-Z]{3}\d{2}\.json|data\.json|controller\.js|azan\.mp3|azanFajr\.mp3)$/;   // old files

function saveNextYear(zone, ny) {
  if (l('need_next') !== '1') return;
  var raw = readJson(ES_NEXT_TMP);
  if (indexYear(raw, zone, ny)) writeFile(dataPath(zone, ny), JSON.stringify(raw), false);
}

var WARN_FROM_DAY = 28, WARN_FROM_HOUR = 8;

function warnNoNextYear(zone, ny) {
  var now = esNow();
  if (now.getMonth() !== 11 || now.getDate() < WARN_FROM_DAY || now.getHours() < WARN_FROM_HOUR) return;
  if (indexYear(readJson(dataPath(zone, ny)), zone, ny)) return;
  var today = ymd(now);
  if (g('EsAmaranTahun') === today) return;
  setGlobal('EsAmaranTahun', today);
  setGlobal('EsWarnTitle', 'Waktu solat ' + ny + ' belum ada');
  setGlobal('EsWarnText', 'JAKIM belum menerbitkan waktu solat ' + ny + ' bagi zon <b>' + zone + ' - ' +
    (ZONES[zone] || '') + '</b>. eSolat akan cuba lagi setiap hari. Jika masih tiada, ia dimuat turun ' +
    'pada 1 Januari: pastikan telefon ada sambungan internet pada hari itu.');
  performTask('eSolat Amaran', 50);
}

function tidy(zone, year) {
  var today = ymd(esNow());
  if (g('EsTidyDay') === today) return;
  setGlobal('EsTidyDay', today);

  var keep = {};
  keep[zone + '_' + year + '.json'] = true;
  keep[zone + '_' + (year + 1) + '.json'] = true;

  var list = '';
  try { list = listFiles(ES_DIR, false) || ''; } catch (e) { return; }
  var names = String(list).split('\n');
  for (var i = 0; i < names.length; i++) {
    var name = names[i].trim().split('/').pop();      // listFiles may give full paths
    if (!name || keep[name]) continue;
    if (KEEP_PATTERN.test(name) || OLD_PATTERN.test(name)) {
      try { deleteFile(ES_DIR + '/' + name, 0, false); } catch (e) { /* try again tomorrow */ }
    }
  }
}

(function () {
  var zone = g('EsZone');
  if (!zone) return;
  var year = esNow().getFullYear();
  saveNextYear(zone, year + 1);
  warnNoNextYear(zone, year + 1);
  // Only tidy when this year's file is really here, so a bad day never
  // leaves the phone with no data at all.
  if (indexYear(readJson(dataPath(zone, year)), zone, year)) tidy(zone, year);
})();
})();
