(function () {
var ES_BUILD = '2026-12-07 23:31';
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

// ===== housekeep.js =====
// ---------------------------------------------------------------------------
// eSolat - last step of the main task, after the notification is up to date.
//  1. Keeps next year's data if the December fetch brought a valid full year.
//  2. Once a day, deletes data files that are no longer needed: other zones,
//     past years, and the old project's leftovers (data.json, controller.js,
//     <ZONE>.json).
// ---------------------------------------------------------------------------

var KEEP_PATTERN = /^[A-Z]{3}\d{2}_\d{4}\.json$/;     // our own <ZONE>_<YEAR>.json
var OLD_PATTERN = /^([A-Z]{3}\d{2}\.json|data\.json|controller\.js)$/;   // old project

function saveNextYear(zone, ny) {
  if (l('need_next') !== '1') return;
  var raw = readJson(ES_NEXT_TMP);
  if (indexYear(raw, zone, ny)) writeFile(dataPath(zone, ny), JSON.stringify(raw), false);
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
  // Only tidy when this year's file is really here, so a bad day never
  // leaves the phone with no data at all.
  if (indexYear(readJson(dataPath(zone, year)), zone, year)) tidy(zone, year);
})();
})();
