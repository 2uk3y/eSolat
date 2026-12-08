// ---------------------------------------------------------------------------
// eSolat Tetapan (settings menu), shared by its three steps. Opened by tapping
// the timetable notification. After each change the task goes back to the
// main menu, which shows the new value; it ends on Tutup (or the dialog's
// timeout). Zon is two lists in a row: state, then zone. Muat Semula and
// Kemas Kini (set_kind refresh / update) run in this task and show their
// result in a list dialog (res_title, res_items) before the menu comes back.
// Bunyi azan is three lists deep: what to change (azan, azan Subuh, volume),
// then the choices for it. It edits the same globals people can set by hand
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
var NO_FILES = 'Tiada fail lain: salin MP3 ke folder ' + AZAN_DIR;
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

// Bunyi azan: the sounds to choose from (the default, then the user's MP3s
// in eSolat/azan), the current one ticked.
function soundItems(fajr) {
  var cur = soundName(fajr), files = azanFiles();
  var items = [SOUND_DEFAULT + (cur === SOUND_DEFAULT ? TICK : '')];
  for (var i = 0; i < files.length; i++) {
    var n = files[i].replace(/\.mp3$/i, '');
    items.push(n + (n === cur ? TICK : ''));
  }
  if (!files.length) items.push(NO_FILES);
  return items;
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
