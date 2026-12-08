// eSolat Tetapan, step 2: act on the main menu choice, or set up a second list.
var sel = l('ld_selected');
putLocal('set_done', '0');
putLocal('set_show', '0');
putLocal('set_refresh', '0');
putLocal('set_close', '0');

function sub(kind, title, items) {
  putLocal('set_kind', kind);
  putLocal('sub_title', title);
  putLocal('sub_items', items.join('|'));
}

if (sel.indexOf(MENU_AZAN) === 0) {
  var on = azanOn();
  sub('azan', 'Azan apabila masuk waktu', [AZAN_ON + (on ? TICK : ''), AZAN_OFF + (on ? '' : TICK)]);
} else if (sel.indexOf(MENU_REMIND) === 0) {
  var cur = remindMinutes();
  sub('remind', 'Peringatan sebelum waktu solat', REMIND_CHOICES.map(function (n) {
    return remindLabel(n) + (n === cur ? TICK : '');
  }));
} else if (sel.indexOf(MENU_WIFI) === 0) {
  // Offer every WiFi the phone can see (connected, or nearby from the last scan).
  var list = quietList(), seen = wifiNames(), items = [];
  for (var k = 0; k < seen.length; k++) if (list.indexOf(seen[k]) < 0) items.push(ADD + seen[k]);
  for (var i = 0; i < list.length; i++) items.push(REMOVE + list[i]);
  if (list.length > 1) items.push(REMOVE_ALL);
  if (items.length) sub('wifi', 'WiFi tanpa azan (bila berdekatan)', items);
  else finish('Tiada WiFi dikesan. Hidupkan WiFi dan lokasi berhampiran WiFi itu, kemudian buka Tetapan semula', false);
} else if (sel.indexOf(MENU_ZONE) === 0) {
  finish('', false, true);                    // the zone picker's dialogs take over,
  performTask('eSolat Pilih Zon', 50, 'tetapan'); // then it opens this menu again
} else if (sel.indexOf(MENU_REFRESH) === 0) {
  finish('', false, true);                    // the main task shows the result in a popup
  performTask('eSolat Muat Semula', 50);
} else if (sel.indexOf(MENU_UPDATE) === 0) {
  finish('', false, true);                    // Kemas Kini shows the result in a popup
  performTask('eSolat Kemas Kini', 50);
} else {
  finish('', false);
}
