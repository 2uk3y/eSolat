// ---------------------------------------------------------------------------
// eSolat Kemas Kini - after the task has downloaded the latest project file
// from GitHub, check it and say what to do next in the result dialog
// (res_title, res_items). Tasker can't replace its own running project, so
// the user imports it.
// ---------------------------------------------------------------------------

var UPDATE_FILE = 'Tasker/projects/eSolat.prj.xml';

function updateResult() {
  var text = '';
  try { text = readFile(UPDATE_FILE) || ''; } catch (e) { text = ''; }
  var m = /ES_BUILD = '([^']+)'/.exec(text);
  var current = g('EsVersion');
  if (text.indexOf('<TaskerData') < 0 || !m) {
    return showResult('Kemas Kini gagal', ['Fail projek tidak dapat dimuat turun', 'Semak sambungan internet']);
  }
  var latest = m[1];
  if (latest === current) {
    return showResult('Sudah versi terkini', ['Versi ' + latest]);
  }
  showResult('Versi baru dimuat turun', [
    'Versi baru: ' + latest,
    'Versi kini: ' + (current || 'tidak diketahui'),
    'Disimpan di ' + UPDATE_FILE,
    'Import fail itu dalam Tasker untuk kemas kini'
  ]);
}

updateResult();
