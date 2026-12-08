// eSolat Tetapan, step 2: act on the main menu choice, or set up a second list.
var sel = l('ld_selected');
putLocal('set_done', '0');
putLocal('set_show', '0');
putLocal('set_refresh', '0');
putLocal('set_close', '0');
putLocal('set_more', '0');

if (sel.indexOf(MENU_AZAN) === 0) {
  var on = azanOn();
  sub('azan', 'Azan apabila masuk waktu', [AZAN_ON + (on ? TICK : ''), AZAN_OFF + (on ? '' : TICK)]);
} else if (sel.indexOf(MENU_SOUND) === 0) {
  sub('sound', 'Bunyi azan', [SOUND_AZAN + soundName(false), SOUND_FAJR + soundName(true),
    SOUND_VOL + azanVolLabel(azanVol())]);
} else if (sel.indexOf(MENU_DHUHA) === 0) {
  sub('dhuha', 'Notifikasi waktu Dhuha', onOffItems(settingOn('EsDhuha')));
} else if (sel.indexOf(MENU_PUASA) === 0) {
  var pm = puasaMode();
  sub('puasa', 'Peringatan puasa sunat (malam sebelumnya)', PUASA_MODES.map(function (m) {
    return m[1] + (m[0] === pm ? TICK : '');
  }));
} else if (sel.indexOf(MENU_JUMAAT) === 0) {
  sub('jumaat', 'Peringatan pagi Jumaat (al-Kahfi)', onOffItems(settingOn('EsJumaat')));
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
  sub('state', 'Pilih negeri', stateItems());
} else if (sel.indexOf(MENU_REFRESH) === 0) {
  finish('', false);
  putLocal('set_kind', 'refresh');            // the task downloads, then shows the result
} else if (sel.indexOf(MENU_UPDATE) === 0) {
  finish('', false);
  putLocal('set_kind', 'update');
} else {
  finish('', false);
}
