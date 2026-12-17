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

// ===== settings.js =====
// ---------------------------------------------------------------------------
// eSolat Tetapan (settings menu), shared by its three steps. Opened by tapping
// the timetable notification. After each change the task goes back to the
// main menu, which shows the new value; it ends on Tutup (or the dialog's
// timeout). Zon is two lists in a row: state, then zone. Muat Semula and
// Kemas Kini (set_kind refresh / update) run in this task and show their
// result in a list dialog (res_title, res_items) before the menu comes back.
// Bunyi azan is three lists deep: what to change (azan, azan Subuh, volume),
// then the choices for it. A sound not yet on the phone is downloaded right
// after (set_kind sound_dl, dl_file), with the result in a list dialog. It edits the same globals people can set by hand
// in Tasker: EsAzan, EsBunyiAzan, EsBunyiSubuh, EsAzanVol, EsPeringatan,
// EsDhuha, EsPuasa, EsJumaat and EsSenyapWifi.
//
// Locals handed back to the Tasker task:
//   set_items   main menu, items split by "|"
//   set_done    1 = finished after the main menu (no second list)
//   sub_title / sub_items / set_kind   the second list, when there is one
//   set_show    1 = flash set_msg
//   set_refresh 1 = run the main task (the reminder time changes when it wakes)
//   set_close   1 = end the task instead of showing the main menu again
//   set_more    1 = show another second list (sub_*) instead of the main menu
// ---------------------------------------------------------------------------

var MENU_AZAN = 'Azan: ', MENU_REMIND = 'Peringatan: ', MENU_WIFI = 'WiFi senyap: ', MENU_ZONE = 'Zon: ';
var MENU_SOUND = 'Bunyi azan: ', MENU_DHUHA = 'Dhuha: ', MENU_PUASA = 'Puasa sunat: ', MENU_JUMAAT = 'Jumaat: ';
// Bunyi azan, second list
var SOUND_AZAN = 'Azan: ', SOUND_FAJR = 'Azan Subuh: ', SOUND_VOL = 'Kelantangan: ';
var MENU_REFRESH = 'Muat Semula', MENU_UPDATE = 'Kemas Kini';
var REMIND_CHOICES = [0, 5, 10, 15, 20, 30];
var TICK = ' ✓';
var ADD = 'Tambah: ', REMOVE = 'Buang: ', REMOVE_ALL = 'Buang semua';
var AZAN_ON = 'Hidup', AZAN_OFF = 'Mati (notifikasi sahaja)';
var ON = 'Hidup', OFF = 'Mati';

function azanOn() { return g('EsAzan').toLowerCase() !== 'off'; }

// Second lists: kind, title and items, with set_done = 0 so Tasker shows it.
function sub(kind, title, items) {
  putLocal('set_done', '0');
  putLocal('set_kind', kind);
  putLocal('sub_title', title);
  putLocal('sub_items', items.join('|'));
}

// Zon, first list: the states, the current zone's state ticked.
function stateItems() {
  var cur = g('EsZone');
  return STATES.map(function (s) { return s[1] + (cur.indexOf(s[0]) === 0 ? TICK : ''); });
}
// Zon, second list: the zones of the state named, the current zone ticked.
function zoneItems(stateName) {
  var state = STATES.filter(function (s) { return s[1] === stateName; })[0];
  if (!state) return [];
  var cur = g('EsZone');
  return Object.keys(ZONES)
    .filter(function (code) { return code.indexOf(state[0]) === 0; })
    .map(function (code) { return code + ' - ' + ZONES[code] + (code === cur ? TICK : ''); });
}

// Hidup / Mati, the current one ticked.
function onOffItems(on) { return [ON + (on ? TICK : ''), OFF + (on ? '' : TICK)]; }

// Bunyi azan: the sounds in the project's audio/azan with a version for this
// prayer, the current one ticked.
function soundItems(fajr) {
  var cur = soundName(fajr);
  return azanChoices(fajr).map(function (c) { return c[0] + (c[0] === cur ? TICK : ''); });
}

function remindLabel(n) { return n ? n + ' minit sebelum' : 'Mati'; }

function finish(msg, refresh, close) {
  putLocal('set_more', '0');
  putLocal('set_done', '1');
  putLocal('set_close', close ? '1' : '0');
  putLocal('set_msg', msg || '-');
  putLocal('set_show', msg ? '1' : '0');
  putLocal('set_refresh', refresh ? '1' : '0');
}

// ===== settings_apply.js =====
// eSolat Tetapan, step 3: save the choice from the second list.
var kind = l('set_kind');
var sel = l('ld_selected');
if (sel.slice(-TICK.length) === TICK) sel = sel.slice(0, -TICK.length);
putLocal('set_more', '0');

if (kind === 'state') {
  // Then the zones of that state, in the same dialog step (set_more).
  var zones = zoneItems(sel);
  if (zones.length) {
    sub('zone', 'Pilih zon: ' + sel, zones);
    putLocal('set_more', '1');
  } else {
    finish('', false);
  }
} else if (kind === 'zone') {
  var code = sel.split(' - ')[0].trim();
  if (ZONES[code] && code !== g('EsZone')) {
    setGlobal('EsZone', code);
    setGlobal('EsZoneName', ZONES[code]);
    setGlobal('EsLastAlert', '');
    finish('Zon solat: ' + code + ' - ' + ZONES[code], true);   // the main task loads its data
  } else {
    finish('', false);
  }
} else if (kind === 'azan') {
  var on = sel === AZAN_ON;
  if (on !== azanOn()) {
    setGlobal('EsAzan', on ? 'on' : 'off');
    finish(on ? 'Azan dihidupkan' : 'Azan dimatikan: notifikasi sahaja', false);
  } else {
    finish('', false);
  }
} else if (kind === 'sound') {
  // Then the choices for what was picked, in the same dialog step (set_more).
  putLocal('set_more', '1');
  if (sel.indexOf(SOUND_FAJR) === 0) sub('file_fajr', 'Bunyi azan Subuh', soundItems(true));
  else if (sel.indexOf(SOUND_AZAN) === 0) sub('file_azan', 'Bunyi azan (Zohor hingga Isyak)', soundItems(false));
  else if (sel.indexOf(SOUND_VOL) === 0) {
    var cv = azanVol();
    sub('vol', 'Kelantangan azan', AZAN_VOLS.map(function (v) { return v[1] + (v[0] === cv ? TICK : ''); }));
  } else {
    putLocal('set_more', '0');
    finish('', false);
  }
} else if (kind === 'file_azan' || kind === 'file_fajr') {
  var fajr = kind === 'file_fajr', key = fajr ? 'EsBunyiSubuh' : 'EsBunyiAzan';
  var pick = azanChoices(fajr).filter(function (c) { return c[0] === sel; })[0];
  if (pick) {
    setGlobal(key, pick[1]);
    finish('Bunyi azan' + (fajr ? ' Subuh' : '') + ': ' + sel, false);
    putLocal('set_kind', 'sound_dl');              // the task downloads it if it isn't here yet
    putLocal('dl_file', pick[1]);
    putLocal('dl_name', sel);
    putLocal('dl_key', soundOkKey(fajr));
    putLocal('dl_need', soundHere(fajr) ? '0' : '1');
  } else {
    finish('', false);
  }
} else if (kind === 'vol') {
  var lv = AZAN_VOLS.filter(function (v) { return v[1] === sel; })[0];
  if (lv) {
    setGlobal('EsAzanVol', lv[0]);
    finish('Kelantangan azan: ' + lv[1], false);
  } else {
    finish('', false);
  }
} else if (kind === 'dhuha' || kind === 'jumaat') {
  var gname = kind === 'dhuha' ? 'EsDhuha' : 'EsJumaat';
  if ((sel === ON || sel === OFF) && (sel === ON) !== settingOn(gname)) {
    setGlobal(gname, sel === ON ? 'on' : 'off');
    finish((kind === 'dhuha' ? 'Notifikasi Dhuha ' : 'Peringatan Jumaat ') + (sel === ON ? 'dihidupkan' : 'dimatikan'),
      kind === 'dhuha');                           // Dhuha changes when the main task wakes
  } else {
    finish('', false);
  }
} else if (kind === 'puasa') {
  var pmode = PUASA_MODES.filter(function (m) { return m[1] === sel; })[0];
  if (pmode && pmode[0] !== puasaMode()) {
    setGlobal('EsPuasa', pmode[0]);
    finish('Puasa sunat: ' + pmode[1], true);   // the timetable tag may change
  } else {
    finish('', false);
  }
} else if (kind === 'remind') {
  var n = parseInt(sel, 10);
  setGlobal('EsPeringatan', n > 0 ? String(n) : 'off');
  finish('Peringatan: ' + remindLabel(remindMinutes()), true);
} else if (kind === 'wifi') {
  var list = quietList();
  if (sel.indexOf(ADD) === 0) {
    list.push(sel.slice(ADD.length));
    finish('Azan tidak dimainkan apabila WiFi ' + sel.slice(ADD.length) + ' berdekatan', false);
  } else if (sel.indexOf(REMOVE) === 0) {
    var name = sel.slice(REMOVE.length);
    list = list.filter(function (s) { return s !== name; });
    finish('Dibuang dari senarai: ' + name, false);
  } else if (sel === REMOVE_ALL) {
    list = [];
    finish('Senarai WiFi senyap dikosongkan', false);
  } else {
    finish('', false);
  }
  setGlobal('EsSenyapWifi', list.join(','));
} else {
  finish('', false);
}
})();
