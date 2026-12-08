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
