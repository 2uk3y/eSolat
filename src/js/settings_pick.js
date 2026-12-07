// eSolat Tetapan, step 2: act on the main menu choice, or set up a second list.
var sel = l('ld_selected');
setLocal('set_done', '0');
setLocal('set_show', '0');
setLocal('set_refresh', '0');

function sub(kind, title, items) {
  setLocal('set_kind', kind);
  setLocal('sub_title', title);
  setLocal('sub_items', items.join('|'));
}

if (sel.indexOf(MENU_AZAN) === 0) {
  var on = azanOn();
  setGlobal('EsAzan', on ? 'off' : 'on');
  finish(on ? 'Azan dimatikan: notifikasi sahaja' : 'Azan dihidupkan', false);
} else if (sel.indexOf(MENU_REMIND) === 0) {
  var cur = remindMinutes();
  sub('remind', 'Peringatan sebelum waktu solat', REMIND_CHOICES.map(function (n) {
    return remindLabel(n) + (n === cur ? TICK : '');
  }));
} else if (sel.indexOf(MENU_WIFI) === 0) {
  var list = quietList(), ssid = currentSsid(), items = [];
  if (ssid && list.indexOf(ssid) < 0) items.push(ADD + ssid);
  for (var i = 0; i < list.length; i++) items.push(REMOVE + list[i]);
  if (list.length > 1) items.push(REMOVE_ALL);
  if (items.length) sub('wifi', 'WiFi tanpa azan', items);
  else finish('Sambung ke WiFi itu dahulu, kemudian buka Tetapan untuk menambahnya', false);
} else if (sel.indexOf(MENU_ZONE) === 0) {
  finish('', false);
  performTask('eSolat Pilih Zon', 50);
} else {
  finish('', false);
}
