// ---------------------------------------------------------------------------
// eSolat Tetapan (settings menu), shared by its three steps. Opened by tapping
// the timetable notification. It edits the same globals people used to set by
// hand in Tasker: EsAzan, EsPeringatan and EsSenyapWifi.
//
// Locals handed back to the Tasker task:
//   set_items   main menu, items split by "|"
//   set_done    1 = finished after the main menu (no second list)
//   sub_title / sub_items / set_kind   the second list, when there is one
//   set_show    1 = flash set_msg
//   set_refresh 1 = run the main task (the reminder time changes when it wakes)
// ---------------------------------------------------------------------------

var MENU_AZAN = 'Azan: ', MENU_REMIND = 'Peringatan: ', MENU_WIFI = 'WiFi senyap: ', MENU_ZONE = 'Zon: ';
var REMIND_CHOICES = [0, 5, 10, 15, 20, 30];
var TICK = ' ✓';
var ADD = 'Tambah: ', REMOVE = 'Buang: ', REMOVE_ALL = 'Buang semua';

function azanOn() { return g('EsAzan').toLowerCase() !== 'off'; }

function remindLabel(n) { return n ? n + ' minit sebelum' : 'Mati'; }

// WiFi names in EsSenyapWifi, comma-separated.
function quietList() {
  return g('EsSenyapWifi').split(',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s; });
}

// The connected WiFi's name from Tasker's WIFII, or '' when not connected or
// when Android hides it ("<unknown ssid>", no location permission). WIFII
// starts ">>> CONNECTION <<<" when connected; the name is the quoted line.
function currentSsid() {
  var w = g('WIFII');
  if (w.indexOf('CONNECTION') < 0) return '';
  var lines = w.split('\n');
  for (var i = 1; i < lines.length; i++) {
    var t = lines[i].trim();
    if (t.length > 2 && t.charAt(0) === '"' && t.charAt(t.length - 1) === '"') {
      t = t.slice(1, -1);
      return /unknown ssid/i.test(t) ? '' : t.replace(/[|,]/g, '');
    }
  }
  return '';
}

function finish(msg, refresh) {
  setLocal('set_done', '1');
  setLocal('set_msg', msg || '-');
  setLocal('set_show', msg ? '1' : '0');
  setLocal('set_refresh', refresh ? '1' : '0');
}
