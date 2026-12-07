// ---------------------------------------------------------------------------
// eSolat - step 1 of the main task.
// Works out what the Tasker actions after it need to do:
//   need_zone = 1  -> no zone yet, open the zone picker and stop
//   need_dl   = 1  -> this year's data is missing or invalid (or a refresh
//                      was asked for), so download it
// ---------------------------------------------------------------------------

var zone = g('EsZone');

// One-time migration from the old project, which used zoneSolat.
var legacy = g('zoneSolat');
if (!zone && legacy && ZONES[legacy]) {
  zone = legacy;
  setGlobal('EsZone', zone);
}

if (zone && !ZONES[zone]) {
  // Unknown code (old or mistyped): ask again.
  zone = '';
  setGlobal('EsZone', '');
}

if (!zone) {
  setLocal('need_zone', '1');
  setLocal('need_dl', '0');
} else {
  if (g('EsZoneName') !== ZONES[zone]) setGlobal('EsZoneName', ZONES[zone]);
  if (!g('EsAzan')) setGlobal('EsAzan', 'on');

  var year = esNow().getFullYear();
  var have = indexYear(readJson(dataPath(zone, year)), zone, year);
  var force = g('EsForce') === '1';

  setLocal('need_zone', '0');
  setLocal('need_dl', (!have || force) ? '1' : '0');
}
