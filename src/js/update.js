// ---------------------------------------------------------------------------
// eSolat Kemas Kini - after the task has downloaded the latest project file
// from GitHub, check it and say what to do next (in the local update_msg).
// Tasker can't replace its own running project, so the user imports it.
// ---------------------------------------------------------------------------

var UPDATE_FILE = 'Download/eSolat.prj.xml';

function updateMessage() {
  var text = '';
  try { text = readFile(UPDATE_FILE) || ''; } catch (e) { text = ''; }
  var m = /ES_BUILD = '([^']+)'/.exec(text);
  if (text.indexOf('<TaskerData') < 0 || !m) {
    return 'eSolat: kemas kini gagal dimuat turun. Semak sambungan internet.';
  }
  var latest = m[1];
  var current = g('EsVersion');
  if (latest === current) {
    return 'eSolat sudah versi terkini (' + latest + ').';
  }
  return 'eSolat versi ' + latest + (current ? ' (kini ' + current + ')' : '') +
    ' disimpan di ' + UPDATE_FILE + '. Import dalam Tasker untuk kemas kini.';
}

putLocal('update_msg', updateMessage());
