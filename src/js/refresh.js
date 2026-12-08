// ---------------------------------------------------------------------------
// eSolat Muat Semula - after the task has downloaded this year's data again:
// save it if it is a valid full year for the zone, and say what happened in
// the result dialog (res_title, res_items). The main task runs afterwards to
// redraw the notification from the saved file.
// ---------------------------------------------------------------------------

function refreshResult() {
  var zone = g('EsZone');
  var year = esNow().getFullYear();
  var where = 'Zon ' + zone + (ZONES[zone] ? ' - ' + ZONES[zone] : '');
  var raw = readJson(ES_TMP);
  if (zone && indexYear(raw, zone, year)) {
    writeFile(dataPath(zone, year), JSON.stringify(raw), false);
    setGlobal('EsForce', '');
    return showResult('Muat Semula berjaya', ['Data waktu solat ' + year + ' dimuat turun semula', where]);
  }
  if (zone && indexYear(readJson(dataPath(zone, year)), zone, year)) {
    return showResult('Muat Semula gagal', ['Semak sambungan internet', 'Data sedia ada masih digunakan', where]);
  }
  showResult('Muat Semula gagal', ['Data waktu solat ' + year + ' tidak dapat dimuat turun',
    'Semak sambungan internet', where]);
}

refreshResult();
