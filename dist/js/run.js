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

// ===== run.js =====
// ---------------------------------------------------------------------------
// eSolat - step 2 of the main task, after any download.
//  1. Saves a freshly downloaded file if it is valid.
//  2. Finds today's times by DATE (not by day number, so leap years work).
//  3. Raises the azan alert if a prayer time has just started, the reminder
//     if one is a few minutes away, (in Ramadan) the Imsak alert, Dhuha, the
//     Friday morning reminder and, at Isyak, tomorrow's sunnah fast.
//  4. Works out the next prayer, and arms the "Waktu Solat" profile for the
//     next of those events.
//  5. Refreshes the timetable notification.
// ---------------------------------------------------------------------------

var PRAYERS = [
  ['fajr', 'Subuh'],
  ['syuruk', 'Syuruk'],
  ['dhuha', 'Dhuha'],
  ['dhuhr', 'Zohor'],
  ['asr', 'Asar'],
  ['maghrib', 'Maghrib'],
  ['isha', 'Isyak']
];
var ALERT_WINDOW_MIN = 2;   // still alert if Tasker runs us up to 2 min late
var RETRY_MIN = 30;         // retry after this long when there is no data

function showError(now, msg) {
  setGlobal('EsRalat', '1');                           // shows the Muat Semula button
  setGlobal('EsTitle', 'eSolat: tiada data');
  setGlobal('EsText', msg);
  setGlobal('EsJadualHtml', msg + '<br>' + BLANK + '<br>Tekan Muat Semula untuk cuba lagi.');
  setGlobal('EsNextName', 'eSolat');
  setGlobal('EsNextDisplay', 'Tiada data');
  // Re-run the main task later via the "Waktu Solat" time profile.
  var retry = new Date(now.getTime() + RETRY_MIN * 60000);
  setGlobal('EsNextTime', pad2(retry.getHours()) + '.' + pad2(retry.getMinutes()));
  setGlobal('EsNextMs', String(retry.getTime()));      // countdown to the retry
  performTask('eSolat Jadual', 50);
}

// Why azan audio is skipped, shown on the azan notification; '' = play it.
function azanSkipReason(isJumaat) {
  if (g('EsAzan').toLowerCase() === 'off') return 'azan dimatikan dalam Tetapan';
  if (isJumaat) return 'solat Jumaat';
  var silent = g('SILENT');
  if (silent && silent !== 'off') return 'mod senyap';        // phone on vibrate/silent
  // Do Not Disturb: Tasker's interrupt mode is "all" when it is off, and
  // "priority", "alarms" or "none" when it is on.
  var dnd = g('INTERRUPT').toLowerCase();
  if (dnd && dnd !== 'all') return 'mod Jangan Ganggu';
  var quiet = quietWifiNear();                                // connected or nearby
  if (quiet) return 'WiFi senyap ' + quiet;
  return '';
}

// Dhuha comes with the API data; if it is ever missing, 25 minutes after
// Syuruk (what the API gives).
function timeOf(entry, key) {
  if (key !== 'dhuha' || entry.dhuha) return entry[key];
  var m = minutesOf(entry.syuruk) + 25;
  return pad2(Math.floor(m / 60)) + ':' + pad2(m - 60 * Math.floor(m / 60)) + ':00';
}

// The sunnah fasts of a day (its entry and date), for the EsPuasa mode:
// the special days first, then Monday / Thursday. None in Ramadan (the fast
// is wajib) or on the days fasting is forbidden: 1 Syawal (Hari Raya
// Aidilfitri), 10 Zulhijjah (Aidiladha) and 11 to 13 Zulhijjah (Tasyrik).
// The six days of Syawal are announced once, for 2 Syawal, when they can start.
function fastDays(entry, date, mode) {
  if (mode === 'off' || !entry) return [];
  var h = String(entry.hijri || '').split('-');
  var m = parseInt(h[1], 10), d = parseInt(h[2], 10);
  if (!m || !d || m === 9) return [];
  if ((m === 10 && d === 1) || (m === 12 && d >= 10 && d <= 13)) return [];
  var special = [], weekly = [];
  if (m === 12 && d === 9) special.push('Hari Arafah');
  if (m === 1 && d === 9) special.push('Tasua');
  if (m === 1 && d === 10) special.push('Asyura');
  if (m === 10 && d === 2) special.push('enam hari bulan Syawal');
  if (d >= 13 && d <= 15) special.push('Ayyamul Bidh');
  if (date.getDay() === 1) weekly.push('hari Isnin');
  if (date.getDay() === 4) weekly.push('hari Khamis');
  if (mode === 'isnin') return weekly;
  if (mode === 'khas') return special;
  return special.concat(weekly);
}
function joinMs(list) {
  return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' dan ' + list[list.length - 1];
}

function isRamadan(entry) {
  return String(entry.hijri || '').split('-')[1] === '09';
}

// Everything that should wake the main task on a given day, sorted by time:
//   azan    a prayer starts (alert, maybe audio)
//   remind  a prayer starts in a few minutes
//   imsak   Ramadan only: stop eating sahur
//   dhuha   Dhuha starts (a quiet notification, unless EsDhuha is off)
//   tick    Syuruk (and Dhuha when off): no alert, but the next one moves on
//   jumaat  Friday, at Syuruk: the al-Kahfi / solat Jumaat reminder
//   puasa   at Isyak, when tomorrow is a sunnah fast (extra.puasa)
// In Ramadan the Subuh reminder is left out: Imsak is 10 minutes before
// Subuh and takes its place.
function dayEvents(entry, remind, extra) {
  var ev = [];
  var ramadan = isRamadan(entry);
  extra = extra || {};
  for (var i = 0; i < PRAYERS.length; i++) {
    var key = PRAYERS[i][0], name = PRAYERS[i][1], time = timeOf(entry, key), pm = minutesOf(time);
    if (key === 'syuruk' || key === 'dhuha') {
      var kind = key === 'dhuha' && settingOn('EsDhuha') ? 'dhuha' : 'tick';
      ev.push({ min: pm, kind: kind, key: key, name: name, time: time });
      if (key === 'syuruk' && extra.jumaat) ev.push({ min: pm, kind: 'jumaat', key: 'jumaat', name: name, time: time });
      continue;
    }
    ev.push({ min: pm, kind: 'azan', key: key, name: name, time: entry[key] });
    if (remind && !(ramadan && key === 'fajr')) {
      ev.push({ min: pm - remind, kind: 'remind', key: key, name: name, time: entry[key], at: pm });
    }
  }
  if (ramadan && entry.imsak) {
    ev.push({ min: minutesOf(entry.imsak), kind: 'imsak', key: 'imsak', name: 'Imsak', time: entry.imsak });
  }
  if (extra.puasa && extra.puasa.length) {
    ev.push({ min: minutesOf(entry.isha), kind: 'puasa', key: 'puasa', name: 'Puasa', time: entry.isha });
  }
  ev.sort(function (a, b) { return a.min - b.min; });
  return ev;
}

function minToDot(m) { return pad2(Math.floor(m / 60)) + '.' + pad2(m - 60 * Math.floor(m / 60)); }

// ---- Timetable columns ----------------------------------------------------
// The notification font is not monospaced, and the phone (HyperOS) squeezes
// every run of space characters (even &nbsp;, figure and ideographic spaces)
// to one, and drops lines that hold only spaces. What survives:
//   - BRAILLE PATTERN BLANK (U+2800): looks empty, but is not a space
//   - a single ordinary space between two non-space characters
// So padding is a mix of blanks and single spaces, e.g. " ⠀ ⠀".
// Widths are pixels measured from screenshots of the user's phone (checked
// 2026-12-07: columns land within 3 px); only the ratios matter.
// The expanded notification fits about 700 px per line (a row with "05:54"
// style times did not fit), and shows at most 8 lines, so a row that wraps
// pushes the last line (Kiblat) off.
var BLANK = '⠀';
var W_BLANK = 24, W_SPACE = 9;
var W_DIGIT = 21, W_ONE = 16.5, W_COLON = 6.5;
var NAME_W = { Subuh: 102, Syuruk: 107, Zohor: 97, Asar: 72, Maghrib: 132, Isyak: 77 };
// The next prayer's column gets this marker in front of BOTH its name and its
// time, so the two rows shift by the same amount and stay lined up even if
// the real width differs from the estimate (only the row length changes).
var MARK = '▸';
var W_MARK = 20;   // estimate, not measured
// Syuruk and Dhuha are left out of the table (they aren't fardhu, and the row is too
// narrow for six evenly spaced columns); they can still be the next one.
var TABLE = [['fajr', 'Subuh'], ['dhuhr', 'Zohor'], ['asr', 'Asar'],
  ['maghrib', 'Maghrib'], ['isha', 'Isyak']];

function timeWidth(s) {
  var w = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    w += c === ':' ? W_COLON : (c === '1' ? W_ONE : W_DIGIT);
  }
  return w;
}
// Every padding we can make: k blanks and s single spaces, never two spaces
// side by side (s <= k + 1), at least one character.
var PADS = (function () {
  var list = [];
  for (var k = 0; k <= 5; k++) {
    for (var s = 0; s <= k + 1; s++) {
      if (k + s === 0) continue;
      var t = '', s2 = s;
      if (s2 > k) { t += ' '; s2--; }                 // s == k + 1: start with a space
      for (var i = 0; i < k; i++) t += BLANK + (i < s2 ? ' ' : '');
      list.push({ text: t, width: k * W_BLANK + s * W_SPACE });
    }
  }
  return list;
})();

// Even columns: every time is centred under its name (centres within
// MAX_SKEW px), and the step from one column's centre to the next is as close
// as it can get to one value S for the whole row (pads only come in 24 and
// 9 px steps, so not exactly). The times are all about the same width, so
// equal steps make the gaps between them equal too. S is tried from the
// widest that fits MAX_ROW downwards; the smallest total error wins, with a
// slight preference for wide. The first column may need a leading pad; it
// must not start with a space (the phone trims it), so only pads that start
// with a blank qualify there.
var MAX_SKEW = 5;
var MAX_ROW = 680;
var STEP_TOL = 15;   // a step further than this from S is not considered
var LEAD_PADS = [{ text: '', width: 0 }].concat(PADS.filter(function (p) { return p.text.charAt(0) === BLANK; }));

// The pads that put an item of width w, pen at x, with its centre within
// [lo, hi]. c0: the first column (leading pads, no lower limit).
function padsFor(c0, x, w, lo, hi) {
  var pads = c0 ? LEAD_PADS : PADS, out = [];
  for (var a = 0; a < pads.length; a++) {
    var centre = x + pads[a].width + w / 2;
    if (centre >= lo && centre <= hi) out.push({ pad: pads[a], centre: centre });
  }
  return out;
}

// Both rows for one step S. Returns { text, cost } or null.
function fitRows(top, bottom, S) {
  var states = [{ xt: 0, xb: 0, pc: 0, cost: 0, top: '', bottom: '' }];
  for (var c = 0; c < top.length; c++) {
    var next = {};
    for (var n = 0; n < states.length; n++) {
      var st = states[n];
      var lo = c === 0 ? 0 : st.pc + S - STEP_TOL, hi = c === 0 ? 3 * W_BLANK + top[0].w : st.pc + S + STEP_TOL;
      var ta = padsFor(c === 0, st.xt, top[c].w, lo, hi), tb = padsFor(c === 0, st.xb, bottom[c].w, lo, hi);
      for (var i = 0; i < ta.length; i++) {
        for (var j = 0; j < tb.length; j++) {
          var skew = Math.abs(ta[i].centre - tb[j].centre);
          if (skew > MAX_SKEW) continue;
          var xt = st.xt + ta[i].pad.width + top[c].w, xb = st.xb + tb[j].pad.width + bottom[c].w;
          if (Math.max(xt, xb) > MAX_ROW) continue;
          var pc = (ta[i].centre + tb[j].centre) / 2;
          var cost = st.cost + 2 * skew + (c === 0 ? pc / 8 : 6 * Math.abs(pc - st.pc - S));
          var key = Math.round(xt * 2) + ',' + Math.round(xb * 2);
          if (!next[key] || cost < next[key].cost) {
            next[key] = { xt: xt, xb: xb, pc: pc, cost: cost,
              top: st.top + ta[i].pad.text + top[c].text, bottom: st.bottom + tb[j].pad.text + bottom[c].text };
          }
        }
      }
    }
    states = [];
    for (var k in next) states.push(next[k]);
    if (!states.length) return null;
  }
  states.sort(function (p, q) { return p.cost - q.cost; });
  return { text: states[0].top + '<br>\n' + states[0].bottom, cost: states[0].cost };
}

// markKey: the TABLE key to mark as next (none for Syuruk or Dhuha, not shown).
function timetableRows(day, markKey) {
  var top = [], bottom = [];
  for (var i = 0; i < TABLE.length; i++) {
    var time = fmtShort(day[TABLE[i][0]]);           // "5:54": a leading zero makes the row wrap
    var mark = TABLE[i][0] === markKey, mw = mark ? W_MARK : 0, m = mark ? MARK : '';
    top.push({ text: m + TABLE[i][1], w: NAME_W[TABLE[i][1]] + mw });
    bottom.push({ text: m + time, w: timeWidth(time) + mw });
  }
  var last = top.length - 1;
  var half0 = Math.max(top[0].w, bottom[0].w) / 2;
  var halfN = Math.max(top[last].w, bottom[last].w) / 2;
  var maxS = Math.floor((MAX_ROW - half0 - halfN) / last);
  var best = null;
  for (var S = maxS; S > maxS - 20; S -= 2) {
    var r = fitRows(top, bottom, S);
    if (!r) continue;
    var cost = r.cost + (maxS - S);                    // a little for a narrow grid
    if (!best || cost < best.cost) best = { cost: cost, text: r.text };
  }
  if (best) return best.text;
  // Should not happen; fall back to plain single spaces.
  var t2 = [], b2 = [];
  for (var j = 0; j <= last; j++) { t2.push(top[j].text); b2.push(bottom[j].text); }
  return t2.join(' ') + '<br>\n' + b2.join(' ');
}

function main() {
  var now = esNow();
  if (typeof ES_BUILD !== 'undefined') setGlobal('EsVersion', ES_BUILD);
  // An azan played at its own volume more than 15 minutes ago has ended (the
  // longest is under 10): put the phone's volume back if Henti Azan didn't.
  if (g('EsVolAsal') !== '' && now.getTime() - (parseInt(g('EsVolMs'), 10) || 0) > 15 * 60000) restoreVolume();
  var zone = g('EsZone');
  if (!zone) return;                                    // the main task handles this

  var year = now.getFullYear();
  var path = dataPath(zone, year);
  var raw = null;
  var days = null;

  // 1. Use the fresh download if it is a valid full year for this zone.
  if (l('need_dl') === '1') {
    raw = readJson(ES_TMP);
    days = indexYear(raw, zone, year);
    if (days) {
      writeFile(path, JSON.stringify(raw), false);
      setGlobal('EsForce', '');
    }
  }
  if (!days) {
    raw = readJson(path);
    days = indexYear(raw, zone, year);
  }
  if (!days) {
    showError(now, 'Data waktu solat ' + year + ' bagi zon ' + zone + ' tidak dapat dimuat turun. Semak sambungan internet.');
    return;
  }

  // 2. Today's entry, looked up by date.
  var today = days[ymd(now)];
  if (!today) {
    showError(now, 'Tiada data waktu solat untuk ' + ymd(now) + ' (zon ' + zone + ').');
    return;
  }

  var isFriday = now.getDay() === 5;

  // Tomorrow, for the sunnah fast reminder and for after Isyak. If next
  // year's file isn't here yet, today's times are close enough for the
  // times: the midnight run downloads the new year and corrects them.
  var tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  var tDays = tmr.getFullYear() === year ? days
    : indexYear(readJson(dataPath(zone, tmr.getFullYear())), zone, tmr.getFullYear());
  var tReal = tDays && tDays[ymd(tmr)];
  var tEntry = tReal || today;
  var mode = puasaMode();
  var fastTmr = fastDays(tReal, tmr, mode);

  // 3. Alerts, each at most once per day.
  var nowMin = now.getHours() * 60 + now.getMinutes();
  var remind = remindMinutes();
  var events = dayEvents(today, remind, { jumaat: isFriday && settingOn('EsJumaat'), puasa: fastTmr });
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    if (ev.kind === 'tick') continue;
    if (nowMin < ev.min || nowMin > ev.min + ALERT_WINDOW_MIN) continue;
    if (ev.kind === 'remind' && nowMin >= ev.at) continue;    // the prayer itself has started

    // Friday and fast reminders share a minute with Syuruk / Isyak, so they
    // keep their own "done" mark (EsLastInfo), apart from EsLastAlert.
    if (ev.kind === 'jumaat' || ev.kind === 'puasa') {
      var itag = ymd(now) + '|' + ev.kind;
      if (g('EsLastInfo') === itag) continue;
      setGlobal('EsLastInfo', itag);
      if (ev.kind === 'jumaat') {
        setGlobal('EsInfoTitle', 'Hari Jumaat');
        setGlobal('EsInfoText', 'Sunat membaca <b>Surah al-Kahfi</b> dan memperbanyakkan selawat. ' +
          'Solat Jumaat: <b>' + fmt12(today.dhuhr) + '</b> bagi kawasan ' + ZONES[zone] + '.');
      } else {
        setGlobal('EsInfoTitle', 'Esok: Puasa sunat ' + fastTmr[0] + (fastTmr.length > 1 ? ' & ' + fastTmr[1] : ''));
        setGlobal('EsInfoText', 'Esok <b>' + fmtMiladi(tmr) + '</b> (' + fmtHijri(tReal.hijri) + '): sunat berpuasa ' +
          joinMs(fastTmr.map(function (n) { return '<b>' + n + '</b>'; })) + '.' +
          (tReal.imsak ? ' Imsak ' + fmt12(tReal.imsak) + ',' : '') + ' Subuh ' + fmt12(tReal.fajr) + '.');
      }
      performTask('eSolat Info', 50);
      continue;
    }

    var tag = ymd(now) + '|' + (ev.kind === 'azan' ? '' : ev.kind + '|') + ev.key;
    if (g('EsLastAlert') === tag) continue;
    setGlobal('EsLastAlert', tag);

    if (ev.kind === 'remind') {
      var left = ev.at - nowMin;
      setGlobal('EsRemindTitle', ev.name + ' dalam ' + left + ' minit');
      setGlobal('EsRemindText', 'Waktu solat <b>' + ev.name + '</b> (' + fmt12(ev.time) + ') akan masuk dalam ' +
        left + ' minit bagi kawasan <b>' + ZONES[zone] + '</b>.');
      performTask('eSolat Peringatan', 50);
      continue;
    }
    if (ev.kind === 'dhuha') {
      setGlobal('EsRemindTitle', 'Waktu Dhuha - ' + fmt12(ev.time));
      setGlobal('EsRemindText', 'Telah masuk waktu <b>Dhuha</b> bagi kawasan <b>' + ZONES[zone] + '</b>. ' +
        'Waktu Dhuha berakhir sebelum Zohor (' + fmt12(today.dhuhr) + ').');
      performTask('eSolat Peringatan', 50);
      continue;
    }
    if (ev.kind === 'imsak') {
      setGlobal('EsRemindTitle', 'Imsak - ' + fmt12(ev.time));
      setGlobal('EsRemindText', 'Telah masuk waktu <b>imsak</b> bagi kawasan <b>' + ZONES[zone] + '</b>. ' +
        'Subuh pada ' + fmt12(today.fajr) + '.');
      performTask('eSolat Peringatan', 50);
      continue;
    }

    // Friday Zohor gets the notification but no azan audio (Jumaat prayer).
    var skip = azanSkipReason(ev.key === 'dhuhr' && isFriday) ||
      (azanSound(ev.key === 'fajr') ? '' : 'fail azan belum dimuat turun');
    setGlobal('EsAlertName', ev.name);
    setGlobal('EsAlertTime', fmt12(ev.time));
    setGlobal('EsAlertText', 'Telah masuk waktu solat fardhu ' + ev.name + ' bagi kawasan ' + ZONES[zone] +
      ' dan kawasan-kawasan yang sewaktu dengannya. Marilah menunaikan solat.' +
      (skip ? ' (Azan tidak dimainkan: ' + skip + ')' : ''));
    performTask('eSolat Notifikasi Azan', 50);
    if (!skip) {
      // The file goes in EsAzanPlay as well as par1: on the phone the task got
      // no par1 at Isyak on 2026-12-08 (Music Play reported par1 as a file not found).
      setGlobal('EsAzanPlay', azanSound(ev.key === 'fajr'));
      performTask('eSolat Main Azan', 50, azanSound(ev.key === 'fajr'));
    }
  }

  // 4. The next prayer, which may be tomorrow's Subuh.
  var next = null;
  for (var j = 0; j < PRAYERS.length; j++) {
    var jt = timeOf(today, PRAYERS[j][0]);
    if (minutesOf(jt) > nowMin) {
      next = { key: PRAYERS[j][0], name: PRAYERS[j][1], time: jt, tomorrow: false };
      break;
    }
  }
  if (!next) next = { key: 'fajr', name: 'Subuh', time: tEntry.fajr, tomorrow: true };

  // The "Waktu Solat" profile fires at the next event (reminder, Imsak or
  // prayer), today's or else tomorrow's first.
  var wake = null;
  for (var w = 0; w < events.length; w++) {
    if (events[w].min > nowMin) { wake = events[w].min; break; }
  }
  if (wake === null) wake = dayEvents(tEntry, remind)[0].min;

  setGlobal('EsNextName', next.name);
  setGlobal('EsNextTime', minToDot(wake));
  setGlobal('EsNextDisplay', fmt12(next.time) + (next.tomorrow ? ' (esok)' : ''));
  // The timetable notification counts down to this (AutoNotification
  // chronometer, milliseconds since 1970), so it stays live between runs.
  var nm = minutesOf(next.time);
  var nextAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (next.tomorrow ? 1 : 0),
    Math.floor(nm / 60), nm - 60 * Math.floor(nm / 60));
  setGlobal('EsNextMs', String(nextAt.getTime()));

  // 5. Timetable notification, same layout as the old project's waktuSolat:
  //   After Isyak it shows TOMORROW (times, dates, Imsak), so the table
  //   matches "Subuh ... (esok)" and its marker. If tomorrow's data isn't
  //   here (31 Dec without next year's file), it stays on today.
  //   collapsed: "Menuju Asar - 4:30 PM" / (countdown, which HyperOS puts on
  //              its own line under the title) / zone name
  //   expanded:  "WAKTU SOLAT", a row of names, a row of 12-hour times lined
  //              up under the names, a blank line, then the date, Hijri date,
  //              zone name and Kiblat.
  var showTmr = next.tomorrow && !!tReal;
  var shown = showTmr ? tReal : today;
  var hijri = fmtHijri(shown.hijri);
  // Ramadan: Imsak goes on the Hijri line (the timetable has no room for a
  // sixth column, and one more line would push Kiblat out of view).
  // A sunnah fast day gets a short tag there too (the details come in the
  // reminder the evening before).
  var hijriLine = hijri + (isRamadan(shown) && shown.imsak ? ' · Imsak ' + fmt12(shown.imsak) : '') +
    (fastDays(shown, showTmr ? tmr : now, mode).length ? ' · Puasa sunat' : '');
  var miladi = fmtMiladi(showTmr ? tmr : now);
  var kiblat = decodeEntities(raw.bearing);

  var html = timetableRows(shown, next.key) + '<br>\n' + BLANK + '<br>\n' +
    miladi + '<br>\n' + hijriLine + '<br>\n' + ZONES[zone] +
    (kiblat ? '<br>\nKiblat: ' + kiblat : '');

  setGlobal('EsHijri', hijri);
  setGlobal('EsMiladi', miladi);
  setGlobal('EsKiblat', kiblat);
  setGlobal('EsTitle', 'Menuju ' + next.name + ' - ' + fmt12(next.time) + (next.tomorrow ? ' (esok)' : ''));
  setGlobal('EsText', ZONES[zone]);
  setGlobal('EsJadualHtml', html);
  setGlobal('EsRalat', '');                            // hides the Muat Semula button
  performTask('eSolat Jadual', 50);
}

main();
})();
