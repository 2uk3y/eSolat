// ---------------------------------------------------------------------------
// eSolat Tetapan (settings menu), shared by its three steps. Opened by tapping
// the timetable notification. After each change the task goes back to the
// main menu, which shows the new value; it ends on Tutup (or the dialog's
// timeout), or when another task takes over: Zon opens the zone picker, which
// opens this menu again when it is done or cancelled; Muat Semula and Kemas Kini
// run their own tasks, which show their results in a popup.
// It edits the same globals people used to set by hand in Tasker: EsAzan,
// EsPeringatan and EsSenyapWifi.
//
// Locals handed back to the Tasker task:
//   set_items   main menu, items split by "|"
//   set_done    1 = finished after the main menu (no second list)
//   sub_title / sub_items / set_kind   the second list, when there is one
//   set_show    1 = flash set_msg
//   set_refresh 1 = run the main task (the reminder time changes when it wakes)
//   set_close   1 = end the task instead of showing the main menu again
// ---------------------------------------------------------------------------

var MENU_AZAN = 'Azan: ', MENU_REMIND = 'Peringatan: ', MENU_WIFI = 'WiFi senyap: ', MENU_ZONE = 'Zon: ';
var MENU_REFRESH = 'Muat Semula', MENU_UPDATE = 'Kemas Kini';
var REMIND_CHOICES = [0, 5, 10, 15, 20, 30];
var TICK = ' ✓';
var ADD = 'Tambah: ', REMOVE = 'Buang: ', REMOVE_ALL = 'Buang semua';
var AZAN_ON = 'Hidup', AZAN_OFF = 'Mati (notifikasi sahaja)';

function azanOn() { return g('EsAzan').toLowerCase() !== 'off'; }

function remindLabel(n) { return n ? n + ' minit sebelum' : 'Mati'; }

function finish(msg, refresh, close) {
  putLocal('set_done', '1');
  putLocal('set_close', close ? '1' : '0');
  putLocal('set_msg', msg || '-');
  putLocal('set_show', msg ? '1' : '0');
  putLocal('set_refresh', refresh ? '1' : '0');
}
