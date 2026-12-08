// eSolat Tetapan, step 3: save the choice from the second list.
var kind = l('set_kind');
var sel = l('ld_selected');
if (sel.slice(-TICK.length) === TICK) sel = sel.slice(0, -TICK.length);
putLocal('set_more', '0');

if (kind === 'state') {
  // Then the zones of that state, in the same dialog step (set_more).
  var zones = zoneItems(sel);
  if (zones.length) {
    sub('zone', 'Pilih zon: ' + sel, zones);
    putLocal('set_more', '1');
  } else {
    finish('', false);
  }
} else if (kind === 'zone') {
  var code = sel.split(' - ')[0].trim();
  if (ZONES[code] && code !== g('EsZone')) {
    setGlobal('EsZone', code);
    setGlobal('EsZoneName', ZONES[code]);
    setGlobal('EsLastAlert', '');
    finish('Zon solat: ' + code + ' - ' + ZONES[code], true);   // the main task loads its data
  } else {
    finish('', false);
  }
} else if (kind === 'azan') {
  var on = sel === AZAN_ON;
  if (on !== azanOn()) {
    setGlobal('EsAzan', on ? 'on' : 'off');
    finish(on ? 'Azan dihidupkan' : 'Azan dimatikan: notifikasi sahaja', false);
  } else {
    finish('', false);
  }
} else if (kind === 'remind') {
  var n = parseInt(sel, 10);
  setGlobal('EsPeringatan', n > 0 ? String(n) : 'off');
  finish('Peringatan: ' + remindLabel(remindMinutes()), true);
} else if (kind === 'wifi') {
  var list = quietList();
  if (sel.indexOf(ADD) === 0) {
    list.push(sel.slice(ADD.length));
    finish('Azan tidak dimainkan apabila WiFi ' + sel.slice(ADD.length) + ' berdekatan', false);
  } else if (sel.indexOf(REMOVE) === 0) {
    var name = sel.slice(REMOVE.length);
    list = list.filter(function (s) { return s !== name; });
    finish('Dibuang dari senarai: ' + name, false);
  } else if (sel === REMOVE_ALL) {
    list = [];
    finish('Senarai WiFi senyap dikosongkan', false);
  } else {
    finish('', false);
  }
  setGlobal('EsSenyapWifi', list.join(','));
} else {
  finish('', false);
}
