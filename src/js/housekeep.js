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
