// ---------------------------------------------------------------------------
// eSolat - step 1 of the main task.
// Works out what the Tasker actions after it need to do:
//   need_zone = 1  -> no zone yet, open the zone picker and stop
//   need_dl   = 1  -> this year's data is missing or invalid (or a refresh
//                      was asked for), so download it
//   need_next = 1  -> it is December and next year's data isn't here yet, so
//                      try to fetch it (after the notification is updated);
//                      next_body is the POST body for that request
// It also sets the azan sounds: EsBunyiAzan / EsBunyiSubuh must be file names
// from the list (empty or anything else becomes the default, the first).
//   dl_azan / dl_subuh = 1 -> that sound isn't downloaded yet, so the actions
//                            after this download eSolat/azan/<file>
// ---------------------------------------------------------------------------

if (g('EsBunyiAzan') !== chosenSound(false)) setGlobal('EsBunyiAzan', chosenSound(false));
if (g('EsBunyiSubuh') !== chosenSound(true)) setGlobal('EsBunyiSubuh', chosenSound(true));
putLocal('dl_azan', chosenSound(false) && !soundHere(false) ? '1' : '0');
putLocal('dl_subuh', chosenSound(true) && !soundHere(true) ? '1' : '0');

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
  putLocal('need_zone', '1');
  putLocal('need_dl', '0');
  putLocal('need_next', '0');
} else {
  if (g('EsZoneName') !== ZONES[zone]) setGlobal('EsZoneName', ZONES[zone]);
  if (!g('EsAzan')) setGlobal('EsAzan', 'on');
  if (!g('EsPeringatan')) setGlobal('EsPeringatan', '10');

  var year = esNow().getFullYear();
  var have = indexYear(readJson(dataPath(zone, year)), zone, year);
  var force = g('EsForce') === '1';

  putLocal('need_zone', '0');
  putLocal('need_dl', (!have || force) ? '1' : '0');

  // JAKIM publishes next year's times some time in December. Fetching them
  // early means 1 January needs no internet. Until they're out the API
  // answers NO_RECORD (a few hundred bytes), so trying on every run is cheap.
  var ny = year + 1;
  var haveNext = esNow().getMonth() !== 11 || indexYear(readJson(dataPath(zone, ny)), zone, ny);
  putLocal('need_next', haveNext ? '0' : '1');
  putLocal('next_body', 'datestart=' + ny + '-01-01&dateend=' + ny + '-12-31');
}
